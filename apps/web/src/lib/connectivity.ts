import type { DeviceRow } from "@/types/database";

export type ConnectivityState =
  | "pending"
  | "revoked"
  | "archived"
  | "online"
  | "stale"
  | "offline";

export interface ConnectivityInfo {
  state: ConnectivityState;
  label: string;
  description: string;
  badgeVariant: "default" | "brand" | "success" | "warning" | "destructive";
  ageSeconds: number | null;
}

export function computeDeviceConnectivity(
  device: Pick<
    DeviceRow,
    | "provisioning_status"
    | "is_archived"
    | "last_status"
    | "last_seen_at"
    | "heartbeat_timeout_seconds"
  >,
  nowMs: number = Date.now()
): ConnectivityInfo {
  if (device.provisioning_status === "revoked") {
    return {
      state: "revoked",
      label: "Revoked",
      description: "Credentials revoked. Rotate credentials and re-verify to reconnect.",
      badgeVariant: "destructive",
      ageSeconds: null,
    };
  }

  if (device.is_archived) {
    return {
      state: "archived",
      label: "Archived",
      description: "Device is archived and rejects telemetry ingestion.",
      badgeVariant: "default",
      ageSeconds: null,
    };
  }

  if (device.provisioning_status === "pending") {
    return {
      state: "pending",
      label: "Pending",
      description: "Configure EMQX broker credentials & ACLs, then run broker verification.",
      badgeVariant: "brand",
      ageSeconds: null,
    };
  }

  const lastSeenMs = device.last_seen_at ? Date.parse(device.last_seen_at) : NaN;
  const ageSeconds = Number.isFinite(lastSeenMs)
    ? Math.max(0, Math.floor((nowMs - lastSeenMs) / 1000))
    : null;

  if (device.last_status === "offline") {
    return {
      state: "offline",
      label: "Offline",
      description: ageSeconds === null
        ? "Reported offline (LWT/status)."
        : `Reported offline. Last telemetry/heartbeat ${formatRelativeSeconds(ageSeconds)} ago.`,
      badgeVariant: "default",
      ageSeconds,
    };
  }

  if (ageSeconds === null) {
    return {
      state: "offline",
      label: "Offline",
      description: "Provisioned and awaiting first telemetry or online heartbeat.",
      badgeVariant: "default",
      ageSeconds: null,
    };
  }

  if (ageSeconds <= device.heartbeat_timeout_seconds) {
    return {
      state: "online",
      label: "Online",
      description: `Last seen ${formatRelativeSeconds(ageSeconds)} ago (timeout ${device.heartbeat_timeout_seconds}s).`,
      badgeVariant: "success",
      ageSeconds,
    };
  }

  return {
    state: "stale",
    label: "Stale",
    description: `No heartbeat for ${formatRelativeSeconds(ageSeconds)} (threshold ${device.heartbeat_timeout_seconds}s).`,
    badgeVariant: "warning",
    ageSeconds,
  };
}

export function formatRelativeSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

export function buildDeviceTopics(deviceId: string) {
  const base = `flux/v1/devices/${deviceId}`;
  return {
    telemetry: `${base}/telemetry`,
    status: `${base}/status`,
    commands: `${base}/commands`,
    ack: `${base}/ack`,
    logs: `${base}/logs`,
  };
}
