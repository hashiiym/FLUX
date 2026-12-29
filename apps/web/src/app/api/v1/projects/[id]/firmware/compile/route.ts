import { NextResponse } from "next/server";
import { z } from "zod";
import {
  CLOUD_BUILD_LIMIT_REACHED_MESSAGE,
  getSandboxSnapshotId,
  isSandboxAuthConfigured,
  runCloudCompileInSandbox,
  scanSketchForEmbeddedCredentials,
} from "@/lib/cloud-compile";
import { sketchFileSchema } from "@/lib/firmware-studio";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const uuidCheck = z.string().uuid();

const compileRequestSchema = z.object({
  boardFqbn: z.literal("esp32:esp32:esp32").optional().default("esp32:esp32:esp32"),
  files: z
    .array(sketchFileSchema)
    .min(1)
    .max(12)
    .refine((arr) => arr.some((f) => f.name.toLowerCase().endsWith(".ino")), {
      message: "At least one .ino sketch file is required.",
    }),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidCheck.safeParse(id).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid project ID." } },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: { code: "UNCONFIGURED", message: "Authentication unavailable." } },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401 }
    );
  }

  if (!isSandboxAuthConfigured()) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "SANDBOX_UNCONFIGURED",
          message: "Cloud compiler credentials are missing. Use Quick Setup or configure Sandbox.",
        },
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON request body." } },
      { status: 400 }
    );
  }

  const parsed = compileRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid sketch payload.",
        },
      },
      { status: 400 }
    );
  }

  const secretCheck = scanSketchForEmbeddedCredentials(parsed.data.files);
  if (!secretCheck.ok) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "CREDENTIAL_GUARD",
          message: secretCheck.message,
          offenders: secretCheck.offenders,
        },
      },
      { status: 400 }
    );
  }

  const { data: reserveData, error: reserveErr } = await supabase.rpc("reserve_cloud_build_job", {
    p_project_id: id,
    p_board_fqbn: parsed.data.boardFqbn,
  });

  if (reserveErr) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: reserveErr.code === "42501" ? "FORBIDDEN" : "QUOTA_CHECK_FAILED",
          message:
            reserveErr.code === "42501"
              ? reserveErr.message
              : "Could not reserve a cloud build. Check the database and Phase 10 migration.",
        },
      },
      { status: reserveErr.code === "42501" ? 403 : 503 }
    );
  }

  const reservation = (reserveData ?? {}) as {
    ok?: boolean;
    jobId?: string;
    reason?: string;
    quota?: Record<string, unknown>;
  };

  if (!reservation.ok || !reservation.jobId) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "CLOUD_BUILD_LIMIT_REACHED",
          message: reservation.reason || CLOUD_BUILD_LIMIT_REACHED_MESSAGE,
          detail: reservation.reason ?? null,
        },
        quota: reservation.quota ?? null,
      },
      { status: 429 }
    );
  }

  const jobId = reservation.jobId;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch {
          // Stream closed by client
        }
      };

      sendEvent({ type: "started", jobId, status: "compiling" });

      let usage = { wallMs: 0, cpuMs: 0, memory: 0, egress: 0 };
      try {
        const result = await runCloudCompileInSandbox({
          boardFqbn: parsed.data.boardFqbn,
          files: parsed.data.files,
          signal: req.signal,
          onFailureUsage: metrics => { usage = metrics; },
          onLog: (line) => sendEvent({ type: "log", line }),
        });

        await supabase.rpc("complete_cloud_build_job", {
          p_job_id: jobId,
          p_status: "succeeded",
          p_sandbox_id: result.sandboxId,
          p_snapshot_id: result.snapshotId,
          p_wall_ms: Math.round(result.wallMs),
          p_active_cpu_ms: Math.round(result.activeCpuMs),
          p_memory_mb: Math.round(result.memoryMb),
          p_egress_bytes: Math.round(result.egressBytes),
          p_binary_bytes: Math.round(result.totalBinaryBytes),
          p_error_message: null,
        });

        sendEvent({
          type: "result",
          success: true,
          jobId,
          status: "succeeded",
          metrics: {
            wallMs: result.wallMs,
            activeCpuMs: result.activeCpuMs,
            memoryMb: result.memoryMb,
            egressBytes: result.egressBytes,
            totalBinaryBytes: result.totalBinaryBytes,
          },
          artifact: {
            boardFqbn: result.boardFqbn,
            snapshotId: result.snapshotId,
            segments: result.segments,
          },
        });
      } catch (err) {
        const cancelled = req.signal.aborted;
        const status = (err as {response?: {status?: number}} | null)?.response?.status;
        const message = cancelled
          ? "Cloud compilation cancelled by user."
          : status === 402 ? "Sandbox provider usage limit reached. Use Quick Setup or flash a saved build."
          : status === 429 ? "Sandbox provider is rate limiting builds. Retry later."
          : status === 401 || status === 403 ? "Sandbox authentication failed. Check the compiler credentials."
          : err instanceof Error
            ? err.message
            : "Cloud compilation failed.";

        await supabase.rpc("complete_cloud_build_job", {
          p_job_id: jobId,
          p_status: cancelled ? "cancelled" : "failed",
          p_sandbox_id: null,
          p_snapshot_id: getSandboxSnapshotId(),
          p_wall_ms: Math.round(usage.wallMs),
          p_active_cpu_ms: Math.round(usage.cpuMs),
          p_memory_mb: Math.round(usage.memory),
          p_egress_bytes: Math.round(usage.egress),
          p_binary_bytes: 0,
          p_error_message: message,
        });

        sendEvent({
          type: "result",
          success: false,
          jobId,
          status: cancelled ? "cancelled" : "failed",
          error: message,
        });
      } finally {
        try {
          controller.close();
        } catch {
          // Ignore double close
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
