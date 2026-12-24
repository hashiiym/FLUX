import crypto from "node:crypto";
import mqtt from "mqtt";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DeviceRow } from "@/types/database";
import { buildDeviceTopics } from "@/lib/connectivity";
import { simulatorBurstSchema } from "@/lib/phase05-validation";
import { getProjectByIdForUser, type ServiceResult } from "@/lib/projects-service";
import { getBrokerPublicConfigFromEnv } from "@/lib/provisioning-adapter";
import { uuidSchema } from "@/lib/validation";

export interface SimulatorBurstResult {
  deviceId: string;
  mqttUsername: string;
  messageId: string;
  publishedAt: string;
  topicsPublished: string[];
  simulated: true;
}

function publishQos1(client: mqtt.MqttClient, topic: string, payload: string): Promise<void> {
  return new Promise((resolve, reject) => {
    client.publish(topic, payload, { qos: 1 }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function connectMqttClient(options: {
  url: string;
  username: string;
  password: string;
  clientId: string;
}): Promise<mqtt.MqttClient> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const client = mqtt.connect(options.url, {
      username: options.username,
      password: options.password,
      clientId: options.clientId,
      protocolVersion: 5,
      rejectUnauthorized: true,
      clean: true,
      connectTimeout: 8000,
      reconnectPeriod: 0,
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      client.end(true);
      reject(new Error("Broker connection timed out."));
    }, 9000);

    client.once("connect", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(client);
    });

    client.once("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      client.end(true);
      const msg = err?.message || "Broker rejected connection.";
      if (/Not authorized|Bad user|5|134|135/i.test(msg)) {
        reject(new Error("Broker rejected device MQTT credentials or topic ACL."));
      } else {
        reject(new Error("Unable to connect to MQTT broker over TLS."));
      }
    });
  });
}

export async function runVirtualSimulatorBurst(
  supabase: SupabaseClient<Database>,
  projectId: string,
  rawBody: unknown
): Promise<ServiceResult<SimulatorBurstResult>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  if (!pidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const parsed = simulatorBurstSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid simulator payload.",
      },
    };
  }

  const projectRes = await getProjectByIdForUser(supabase, pidCheck.data);
  if (!projectRes.success) return projectRes;

  const { data: device, error: devErr } = await supabase
    .from("devices")
    .select("*")
    .eq("project_id", pidCheck.data)
    .eq("id", parsed.data.deviceId)
    .maybeSingle<DeviceRow>();

  if (devErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load device record." },
    };
  }

  if (!device) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Target device not found in this project." },
    };
  }

  if (device.hardware_type !== "virtual_simulator") {
    return {
      success: false,
      status: 403,
      error: {
        code: "FORBIDDEN",
        message:
          "Browser simulation is restricted to Virtual Simulator devices. Physical ESP32 nodes must publish from actual hardware.",
      },
    };
  }

  if (device.is_archived || device.provisioning_status !== "provisioned") {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: "Virtual device must be active and provisioned before running simulation.",
      },
    };
  }

  const broker = getBrokerPublicConfigFromEnv();
  const brokerUrl = `mqtts://${broker.host}:${broker.port}`;
  const topics = buildDeviceTopics(device.id);
  const nowIso = new Date().toISOString();
  const messageId = `sim-${crypto.randomBytes(4).toString("hex")}`;
  const clientId = `flux-sim-ui-${device.id.slice(0, 8)}-${crypto.randomBytes(2).toString("hex")}`;

  let client: mqtt.MqttClient | null = null;
  try {
    client = await connectMqttClient({
      url: brokerUrl,
      username: device.mqtt_username,
      password: parsed.data.mqttPassword,
      clientId,
    });

    const topicsPublished: string[] = [];

    const statusPayload = JSON.stringify({
      schema_version: 1,
      status: parsed.data.statusOverride,
      timestamp: nowIso,
      simulated: true,
    });
    await publishQos1(client, topics.status, statusPayload);
    topicsPublished.push(topics.status);

    const telemetryPayload = JSON.stringify({
      schema_version: 1,
      message_id: messageId,
      timestamp: nowIso,
      simulated: true,
      values: parsed.data.values,
    });
    await publishQos1(client, topics.telemetry, telemetryPayload);
    topicsPublished.push(topics.telemetry);

    if (parsed.data.ackCommandId) {
      const ackPayload = JSON.stringify({
        schema_version: 1,
        command_id: parsed.data.ackCommandId,
        status: parsed.data.ackStatus,
        timestamp: nowIso,
        message: parsed.data.ackMessage || "Simulated virtual device ACK",
      });
      await publishQos1(client, topics.ack, ackPayload);
      topicsPublished.push(topics.ack);
    }

    return {
      success: true,
      data: {
        deviceId: device.id,
        mqttUsername: device.mqtt_username,
        messageId,
        publishedAt: nowIso,
        topicsPublished,
        simulated: true,
      },
    };
  } catch (err) {
    const safeMsg =
      err instanceof Error ? err.message : "Virtual simulator failed to publish over MQTTS.";
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: safeMsg,
      },
    };
  } finally {
    if (client) {
      client.end(true);
    }
  }
}
