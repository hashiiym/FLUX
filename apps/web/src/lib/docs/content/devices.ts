import type { DocsArticle } from "../types";

export const DEVICES_ARTICLES: DocsArticle[] = [
  {
    category: "devices",
    slug: "device-registration",
    title: "Device registration",
    description: "How device UUIDs, immutable MQTT usernames, and beta capacity caps are enforced.",
    status: "production",
    keywords: ["device", "uuid", "mqtt_username", "capacity"],
    blocks: [
      {
        type: "paragraph",
        text: "Registering a device creates a row in `public.devices` with a server-generated UUID, an immutable `flux_dev_<hex>` MQTT username, and a one-time 28-character secret password. New devices always start in `pending` state.",
      },
      {
        type: "table",
        headers: ["Field", "Constraints", "Editable Later?"],
        rows: [
          ["Device Name", "2–80 characters", "Yes"],
          ["Hardware Type", "`esp32`, `esp32_s3`, `esp32_c3`, `virtual_simulator`", "Yes"],
          ["MQTT Username", "Generated `flux_dev_*` identifier", "No (immutable at DB layer)"],
          ["Telemetry Interval", "10 to 86,400 seconds (default 60s)", "Yes"],
          ["Heartbeat Timeout", "30 to 86,400 seconds (default 180s)", "Yes"],
        ],
      },
    ],
  },
  {
    category: "devices",
    slug: "device-provisioning",
    title: "Device provisioning",
    description: "Promoting a pending device to provisioned by testing live MQTTS TLS credentials and ACLs.",
    status: "production",
    keywords: ["provision", "verify", "acl", "pending"],
    blocks: [
      {
        type: "paragraph",
        text: "FLUX refuses to mark a device `provisioned` until `POST /api/v1/projects/[id]/devices/[deviceId]/verify` connects as the device over port `8883`, verifies TLS, publishes telemetry, subscribes to its own command topic, and proves wildcard `#` subscriptions are denied (MQTT reason code `135`).",
      },
      {
        type: "callout",
        variant: "warning",
        title: "One-Time Password Security",
        body: "The verification step asks you to paste the one-time MQTT password once so FLUX can test MQTTS directly without ever storing your device password in PostgreSQL.",
      },
    ],
  },
  {
    category: "devices",
    slug: "mqtt-credentials",
    title: "MQTT credentials",
    description: "How per-device authentication isolates devices and why passwords are masked after creation.",
    status: "production",
    keywords: ["mqtt", "password", "hint", "isolation"],
    blocks: [
      {
        type: "paragraph",
        text: "Every device owns an independent `mqtt_username` and password. Devices cannot share credentials or publish under another node's `device_id` because FLUX Edge Functions cross-check the broker-authenticated `trustedUsername` against `devices.mqtt_username` on every webhook.",
      },
      {
        type: "paragraph",
        text: "After creation or rotation, FLUX retains only `credential_version` and a masked `credential_hint` (last 4 characters). Store your full password safely in a local password manager or flash it directly to ESP32 NVS over USB.",
      },
    ],
  },
  {
    category: "devices",
    slug: "administrator-assisted-authorization",
    title: "Administrator-assisted authorization",
    description: "Division of responsibilities between users and platform administrators during beta.",
    status: "production",
    keywords: ["emqx", "admin", "acl", "serverless"],
    blocks: [
      {
        type: "callout",
        variant: "info",
        title: "Why EMQX setup is administrator-assisted",
        body: "EMQX Cloud Serverless deployment API keys return HTTP 403 on authentication and authorization management endpoints. While using the $0/month Serverless tier, broker accounts and 5-rule ACLs are added in the EMQX Console before verification.",
      },
      {
        type: "table",
        headers: ["Action", "Who Performs It"],
        rows: [
          ["Register device, copy generated username, password, and 5 ACL rules", "Project Owner (you)"],
          ["Add the client user and deny-by-default topic ACLs in EMQX Cloud Console", "Platform Administrator (or self-hoster)"],
          ["Click **Verify Broker Credentials** in FLUX", "Project Owner (you)"],
          ["Flash firmware and provision credentials locally over USB", "Project Owner (you)"],
        ],
      },
    ],
  },
  {
    category: "devices",
    slug: "connectivity-states",
    title: "Connectivity states",
    description: "How online, stale, offline, unknown, and revoked states are computed.",
    status: "production",
    keywords: ["online", "stale", "offline", "lwt", "heartbeat"],
    blocks: [
      {
        type: "table",
        headers: ["State", "Trigger Condition"],
        rows: [
          ["Pending / Unverified", "`provisioning_status === 'pending'` (waiting for broker verification)."],
          ["Online", "`last_status === 'online'` and `last_seen_at` is within `heartbeat_timeout_seconds` (default 180s)."],
          ["Stale", "`last_seen_at` exceeded `heartbeat_timeout_seconds`, before an explicit LWT offline message."],
          ["Offline", "MQTT Last Will & Testament (`status: \"offline\"`) received, or extended silence > 2x timeout."],
          ["Revoked", "`provisioning_status === 'revoked'`. Ingestion rejects all packets; UI controls lock."],
        ],
      },
    ],
  },
  {
    category: "devices",
    slug: "credential-rotation",
    title: "Credential rotation",
    description: "Rotating compromised or lost device passwords without changing your device UUID.",
    status: "production",
    keywords: ["rotate", "password", "version"],
    blocks: [
      {
        type: "paragraph",
        text: "Open **Device Details -> Danger Zone / Rotate Credentials** to generate a new one-time MQTT password. Rotation atomically increments `credential_version` and resets `provisioning_status` back to `pending` until the updated credential is installed in EMQX and re-verified.",
      },
    ],
  },
  {
    category: "devices",
    slug: "revocation-and-device-archival",
    title: "Revocation and device archival",
    description: "Permanent credential revocation, active session kicks, and freeing beta device slots.",
    status: "production",
    keywords: ["revoke", "archive", "kick", "delete"],
    blocks: [
      {
        type: "list",
        items: [
          "**Archiving:** Marks `is_archived = true`, stops ingestion, frees one slot toward the 5-device global cap, and preserves historical charts.",
          "**Revocation:** Sets `provisioning_status = 'revoked'`. Delete or disable the user in EMQX Console too—remember that revoking in EMQX rejects **new** connects immediately, whereas an already-connected MQTT socket may stay open until keepalive unless administratively disconnected (kicked).",
        ],
      },
    ],
  },
];
