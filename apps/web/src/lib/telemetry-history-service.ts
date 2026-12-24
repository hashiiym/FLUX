import type { SupabaseClient } from "@supabase/supabase-js";
import type { DatastreamRow, Database } from "@/types/database";
import type { ServiceResult } from "@/lib/projects-service";
import { uuidSchema } from "@/lib/validation";
import {
  RANGE_DURATION_MS,
  telemetryRangeSchema,
  type TelemetryRange,
} from "@/lib/phase03-validation";

export interface TelemetryPoint {
  recordedAt: string;
  value: number;
}

export interface ChannelHistorySeries {
  datastreamId: string;
  channelKey: string;
  name: string;
  unit: string;
  dataType: DatastreamRow["data_type"];
  min: number | null;
  max: number | null;
  avg: number | null;
  latest: number | null;
  sampleCount: number;
  points: TelemetryPoint[];
}

export interface DeviceTelemetryHistory {
  deviceId: string;
  range: TelemetryRange;
  fromIso: string;
  toIso: string;
  totalBatches: number;
  series: ChannelHistorySeries[];
}

const MAX_RAW_ROWS = 1000;
const MAX_CHART_POINTS = 120;

export function downsampleNumericSeries(
  points: TelemetryPoint[],
  maxPoints: number = MAX_CHART_POINTS
): TelemetryPoint[] {
  if (points.length <= maxPoints || maxPoints < 2) {
    return points;
  }

  const sampled: TelemetryPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    const idx = Math.min(points.length - 1, Math.round(i * step));
    sampled.push(points[idx]!);
  }
  return sampled;
}

export async function getDeviceTelemetryHistory(
  supabase: SupabaseClient<Database>,
  deviceId: string,
  options?: { range?: unknown; channelKey?: string | null; nowMs?: number }
): Promise<ServiceResult<DeviceTelemetryHistory>> {
  const idCheck = uuidSchema.safeParse(deviceId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid device ID." },
    };
  }

  const rangeCheck = telemetryRangeSchema.safeParse(options?.range ?? "24h");
  if (!rangeCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Range must be 1h, 24h, or 7d." },
    };
  }
  const range = rangeCheck.data;
  const nowMs = options?.nowMs ?? Date.now();
  const toIso = new Date(nowMs).toISOString();
  const fromIso = new Date(nowMs - RANGE_DURATION_MS[range]).toISOString();

  // Verify tenant access via devices RLS
  const { data: device, error: devErr } = await supabase
    .from("devices")
    .select("id")
    .eq("id", idCheck.data)
    .maybeSingle();

  if (devErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to verify device access." },
    };
  }
  if (!device) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Device not found." },
    };
  }

  const [dsRes, telRes] = await Promise.all([
    supabase
      .from("datastreams")
      .select("*")
      .eq("device_id", idCheck.data)
      .in("data_type", ["integer", "float"])
      .order("channel_key", { ascending: true }),
    supabase
      .from("telemetry")
      .select("recorded_at, values")
      .eq("device_id", idCheck.data)
      .gte("recorded_at", fromIso)
      .lte("recorded_at", toIso)
      .order("recorded_at", { ascending: true })
      .limit(MAX_RAW_ROWS),
  ]);

  if (dsRes.error || telRes.error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to query telemetry history." },
    };
  }

  const channels = (dsRes.data ?? []).filter((ds) =>
    options?.channelKey ? ds.channel_key === options.channelKey : true
  );
  const rows = telRes.data ?? [];

  const series: ChannelHistorySeries[] = channels.map((ds) => {
    const rawPoints: TelemetryPoint[] = [];
    let minVal: number | null = null;
    let maxVal: number | null = null;
    let sum = 0;

    for (const row of rows) {
      const vals = row.values;
      if (!vals || typeof vals !== "object" || Array.isArray(vals)) continue;
      const v = (vals as Record<string, unknown>)[ds.channel_key];
      if (typeof v !== "number" || !Number.isFinite(v)) continue;

      rawPoints.push({ recordedAt: row.recorded_at, value: v });
      minVal = minVal === null ? v : Math.min(minVal, v);
      maxVal = maxVal === null ? v : Math.max(maxVal, v);
      sum += v;
    }

    const count = rawPoints.length;
    const avgVal = count > 0 ? Number((sum / count).toFixed(2)) : null;
    const latest = count > 0 ? rawPoints[count - 1]!.value : null;

    return {
      datastreamId: ds.id,
      channelKey: ds.channel_key,
      name: ds.name,
      unit: ds.unit,
      dataType: ds.data_type,
      min: minVal,
      max: maxVal,
      avg: avgVal,
      latest,
      sampleCount: count,
      points: downsampleNumericSeries(rawPoints),
    };
  });

  return {
    success: true,
    data: {
      deviceId: idCheck.data,
      range,
      fromIso,
      toIso,
      totalBatches: rows.length,
      series,
    },
  };
}
