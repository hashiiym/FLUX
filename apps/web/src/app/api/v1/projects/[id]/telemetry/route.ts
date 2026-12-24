import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import { queryProjectTelemetryExplorer } from "@/lib/explorer-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const sp = request.nextUrl.searchParams;

  const rawParams = {
    range: sp.get("range") ?? "24h",
    deviceId: sp.get("deviceId") || undefined,
    channelKey: sp.get("channel") || undefined,
    page: sp.get("page") ?? "1",
    limit: sp.get("limit") ?? "50",
    format: sp.get("format") ?? "json",
  };

  const result = await queryProjectTelemetryExplorer(auth.supabase, id, rawParams);
  if (!result.success) {
    return serviceResultToResponse(result);
  }

  if (rawParams.format === "csv" && result.data.csvContent !== undefined) {
    const filename = `flux-telemetry-${id.slice(0, 8)}-${result.data.range}.csv`;
    return new NextResponse(result.data.csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return serviceResultToResponse(result);
}
