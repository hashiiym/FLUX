import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DatastreamRow, DeviceRow } from "@/types/database";
import { RANGE_DURATION_MS, type TelemetryRange } from "@/lib/phase03-validation";
import {
  formatTelemetryCsv,
  telemetryExplorerQuerySchema,
  type ExplorerExportRow,
} from "@/lib/phase04-validation";
import { getProjectByIdForUser, type ServiceResult } from "@/lib/projects-service";
import { uuidSchema } from "@/lib/validation";

export interface TelemetryExplorerRecord {
  id: number;
  deviceId: string;
  deviceName: string;
  messageId: string;
  recordedAt: string;
  receivedAt: string;
  values: Record<string, unknown>;
}

export interface ExplorerChannelStat {
  channelKey: string;
  name: string;
  unit: string;
  count: number;
  min: number | null;
  max: number | null;
  avg: number | null;
}

export interface ProjectTelemetryExplorerResult {
  projectId: string;
  range: TelemetryRange;
  fromIso: string;
  toIso: string;
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  devices: Pick<DeviceRow, "id" | "name" | "mqtt_username">[];
  channelKeys: string[];
  stats: ExplorerChannelStat[];
  rows: TelemetryExplorerRecord[];
  csvContent?: string;
}

const MAX_CSV_EXPORT_ROWS = 1000;

export async function queryProjectTelemetryExplorer(
  supabase: SupabaseClient<Database>,
  projectId: string,
  rawParams: Record<string, unknown>,
  nowMs: number = Date.now()
): Promise<ServiceResult<ProjectTelemetryExplorerResult>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  if (!pidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const parsed = telemetryExplorerQuerySchema.safeParse(rawParams);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid explorer query parameters.",
      },
    };
  }

  const proj = await getProjectByIdForUser(supabase, pidCheck.data);
  if (!proj.success) return proj;

  const { data: devRows, error: devErr } = await supabase
    .from("devices")
    .select("id, name, mqtt_username")
    .eq("project_id", pidCheck.data)
    .order("name", { ascending: true });

  if (devErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load project devices." },
    };
  }

  const devices = devRows ?? [];
  const deviceMap = new Map(devices.map((d) => [d.id, d.name]));

  if (parsed.data.deviceId && !deviceMap.has(parsed.data.deviceId)) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Device does not belong to this project." },
    };
  }

  const targetDeviceIds = parsed.data.deviceId
    ? [parsed.data.deviceId]
    : devices.map((d) => d.id);

  const toIso = new Date(nowMs).toISOString();
  const fromIso = new Date(nowMs - RANGE_DURATION_MS[parsed.data.range]).toISOString();

  if (targetDeviceIds.length === 0) {
    return {
      success: true,
      data: {
        projectId: pidCheck.data,
        range: parsed.data.range,
        fromIso,
        toIso,
        page: 1,
        pageSize: parsed.data.limit,
        totalCount: 0,
        totalPages: 1,
        devices: [],
        channelKeys: [],
        stats: [],
        rows: [],
        ...(parsed.data.format === "csv" ? { csvContent: formatTelemetryCsv([], []) } : {}),
      },
    };
  }

  const { data: dsRows } = await supabase
    .from("datastreams")
    .select("channel_key, name, unit, data_type")
    .in("device_id", targetDeviceIds);

  const channelMeta = new Map<
    string,
    Pick<DatastreamRow, "channel_key" | "name" | "unit" | "data_type">
  >();
  for (const ds of dsRows ?? []) {
    if (!channelMeta.has(ds.channel_key)) {
      channelMeta.set(ds.channel_key, ds);
    }
  }
  const allChannelKeys = Array.from(channelMeta.keys()).sort();
  const activeChannelKeys = parsed.data.channelKey
    ? allChannelKeys.filter((k) => k === parsed.data.channelKey)
    : allChannelKeys;

  const isCsv = parsed.data.format === "csv";
  const offset = (parsed.data.page - 1) * parsed.data.limit;
  const rangeStart = isCsv ? 0 : offset;
  const rangeEnd = isCsv ? MAX_CSV_EXPORT_ROWS - 1 : offset + parsed.data.limit - 1;

  let query = supabase
    .from("telemetry")
    .select("id, device_id, message_id, recorded_at, received_at, values", {
      count: "exact",
    })
    .in("device_id", targetDeviceIds)
    .gte("recorded_at", fromIso)
    .lte("recorded_at", toIso)
    .order("recorded_at", { ascending: false })
    .range(rangeStart, rangeEnd);

  if (parsed.data.channelKey) {
    query = query.contains("values", {}); // keep index path
    query = query.not(`values->${parsed.data.channelKey}`, "is", null);
  }

  const { data: rawRows, count, error: telErr } = await query;

  if (telErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to query historical telemetry." },
    };
  }

  const mappedRows: TelemetryExplorerRecord[] = (rawRows ?? []).map((r) => ({
    id: r.id,
    deviceId: r.device_id,
    deviceName: deviceMap.get(r.device_id) ?? "Device",
    messageId: r.message_id,
    recordedAt: r.recorded_at,
    receivedAt: r.received_at,
    values:
      r.values && typeof r.values === "object" && !Array.isArray(r.values)
        ? (r.values as Record<string, unknown>)
        : {},
  }));

  const stats: ExplorerChannelStat[] = activeChannelKeys
    .map((key) => {
      const meta = channelMeta.get(key);
      if (!meta || (meta.data_type !== "integer" && meta.data_type !== "float")) {
        return null;
      }
      let minVal: number | null = null;
      let maxVal: number | null = null;
      let sum = 0;
      let n = 0;
      for (const row of mappedRows) {
        const val = row.values[key];
        if (typeof val === "number" && Number.isFinite(val)) {
          minVal = minVal === null ? val : Math.min(minVal, val);
          maxVal = maxVal === null ? val : Math.max(maxVal, val);
          sum += val;
          n += 1;
        }
      }
      return {
        channelKey: key,
        name: meta.name,
        unit: meta.unit,
        count: n,
        min: minVal,
        max: maxVal,
        avg: n > 0 ? Number((sum / n).toFixed(2)) : null,
      };
    })
    .filter((s): s is ExplorerChannelStat => s !== null);

  const totalCount = count ?? mappedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / parsed.data.limit));

  const csvContent = isCsv
    ? formatTelemetryCsv(
        mappedRows.map(
          (r): ExplorerExportRow => ({
            device_name: r.deviceName,
            device_id: r.deviceId,
            message_id: r.messageId,
            recorded_at: r.recordedAt,
            received_at: r.receivedAt,
            values: r.values,
          })
        ),
        activeChannelKeys
      )
    : undefined;

  return {
    success: true,
    data: {
      projectId: pidCheck.data,
      range: parsed.data.range,
      fromIso,
      toIso,
      page: parsed.data.page,
      pageSize: parsed.data.limit,
      totalCount,
      totalPages,
      devices,
      channelKeys: allChannelKeys,
      stats,
      rows: mappedRows,
      ...(csvContent !== undefined ? { csvContent } : {}),
    },
  };
}
