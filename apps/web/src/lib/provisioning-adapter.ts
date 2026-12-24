import crypto from "node:crypto";
import mqtt from "mqtt";
import { buildDeviceTopics } from "@/lib/connectivity";

export interface BrokerPublicConfig {
  host: string;
  port: number;
  protocol: "mqtts";
  tlsRequired: true;
  provisioningMode: "manual_admin";
}

export interface ProvisioningBundle {
  deviceId: string;
  mqttUsername: string;
  credentialHint: string;
  broker: BrokerPublicConfig;
  topics: ReturnType<typeof buildDeviceTopics>;
  emqxRules: {
    publishAllow: string[];
    subscribeAllow: string[];
    fallbackAction: "deny_all";
  };
  generatedPassword?: string;
}

export interface BrokerVerificationResult {
  verified: boolean;
  checks: {
    tlsAuthPassed: boolean;
    telemetryPublishPassed: boolean;
    commandSubscribePassed: boolean;
    wildcardDeniedPassed: boolean;
  };
  error?: string;
}

export interface DeviceProvisioningAdapter {
  readonly mode: "manual_admin";
  getBrokerPublicConfig(): BrokerPublicConfig;
  generateCredentials(): {
    mqttUsername: string;
    password: string;
    credentialHint: string;
  };
  buildProvisioningBundle(
    deviceId: string,
    mqttUsername: string,
    credentialHint: string,
    generatedPassword?: string
  ): ProvisioningBundle;
  verifyBrokerCredentials(params: {
    deviceId: string;
    mqttUsername: string;
    mqttPassword: string;
  }): Promise<BrokerVerificationResult>;
}

const DEFAULT_EMQX_HOST = "zc6ec5a1.aka.eu-central-1.emqxsl.com";
const DEFAULT_EMQX_PORT = 8883;

export function getBrokerPublicConfigFromEnv(
  env: Record<string, string | undefined> = process.env
): BrokerPublicConfig {
  const host = (env.FLUX_MQTT_BROKER_HOST || env.EMQX_HOST || DEFAULT_EMQX_HOST).trim();
  const parsedPort = Number(env.FLUX_MQTT_BROKER_PORT || env.EMQX_PORT || DEFAULT_EMQX_PORT);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : DEFAULT_EMQX_PORT;

  return {
    host,
    port,
    protocol: "mqtts",
    tlsRequired: true,
    provisioningMode: "manual_admin",
  };
}

function generateStrongPassword(length = 28): string {
  const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += charset[bytes[i]! % charset.length];
  }
  return out;
}

function generateMqttUsername(): string {
  const suffix = crypto.randomBytes(5).toString("hex");
  return `flux_dev_${suffix}`;
}

function maskPasswordHint(password: string): string {
  return `••••${password.slice(-4)}`;
}

export class EmqxManualAdminProvisioningAdapter implements DeviceProvisioningAdapter {
  readonly mode = "manual_admin" as const;

  getBrokerPublicConfig(): BrokerPublicConfig {
    return getBrokerPublicConfigFromEnv();
  }

  generateCredentials() {
    const password = generateStrongPassword(28);
    return {
      mqttUsername: generateMqttUsername(),
      password,
      credentialHint: maskPasswordHint(password),
    };
  }

  generateRotatedPassword() {
    const password = generateStrongPassword(28);
    return {
      password,
      credentialHint: maskPasswordHint(password),
    };
  }

  buildProvisioningBundle(
    deviceId: string,
    mqttUsername: string,
    credentialHint: string,
    generatedPassword?: string
  ): ProvisioningBundle {
    const topics = buildDeviceTopics(deviceId);
    return {
      deviceId,
      mqttUsername,
      credentialHint,
      broker: this.getBrokerPublicConfig(),
      topics,
      emqxRules: {
        publishAllow: [topics.telemetry, topics.status, topics.ack, topics.logs],
        subscribeAllow: [topics.commands],
        fallbackAction: "deny_all",
      },
      ...(generatedPassword ? { generatedPassword } : {}),
    };
  }

  async verifyBrokerCredentials(params: {
    deviceId: string;
    mqttUsername: string;
    mqttPassword: string;
  }): Promise<BrokerVerificationResult> {
    if (typeof window !== "undefined") {
      return {
        verified: false,
        checks: {
          tlsAuthPassed: false,
          telemetryPublishPassed: false,
          commandSubscribePassed: false,
          wildcardDeniedPassed: false,
        },
        error: "Broker verification must execute on the server.",
      };
    }

    const broker = this.getBrokerPublicConfig();
    const topics = buildDeviceTopics(params.deviceId);
    const checks = {
      tlsAuthPassed: false,
      telemetryPublishPassed: false,
      commandSubscribePassed: false,
      wildcardDeniedPassed: false,
    };

    let client: mqtt.MqttClient | null = null;
    try {
      client = await new Promise<mqtt.MqttClient>((resolve, reject) => {
        const c = mqtt.connect(`mqtts://${broker.host}:${broker.port}`, {
          clientId: `${params.mqttUsername}-verify-${Date.now()}`,
          username: params.mqttUsername,
          password: params.mqttPassword,
          protocolVersion: 5,
          rejectUnauthorized: true,
          reconnectPeriod: 0,
          connectTimeout: 9000,
        });

        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          c.end(true);
          reject(new Error("Broker connection timed out."));
        }, 10000);

        c.once("connect", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(c);
        });

        c.once("error", (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          c.end(true);
          reject(err);
        });

        c.once("close", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error("Broker closed connection before CONNACK."));
        });
      });

      checks.tlsAuthPassed = true;

      // 1. Check command subscribe ACL
      await new Promise<void>((resolve, reject) => {
        client!.subscribe(topics.commands, { qos: 1 }, (err, granted) => {
          if (err) return reject(new Error(`Command subscribe rejected: ${err.message}`));
          if ((granted?.[0]?.qos ?? 128) >= 128) {
            return reject(new Error("Command subscribe was not granted by broker ACL."));
          }
          resolve();
        });
      });
      checks.commandSubscribePassed = true;

      // 2. Check wildcard '#' is denied (reason code 135 / >= 128)
      await new Promise<void>((resolve, reject) => {
        client!.subscribe("#", { qos: 1 }, (err, granted, packet) => {
          const packetRc = (packet as { granted?: number[] } | undefined)?.granted?.[0];
          const errCode = (err as { code?: number } | undefined)?.code;
          const grantedQos = granted?.[0]?.qos;

          const explicitDeny =
            (typeof packetRc === "number" && packetRc >= 128) ||
            (typeof errCode === "number" && errCode >= 128) ||
            (typeof grantedQos === "number" && grantedQos >= 128) ||
            Boolean(err && /Not authorized/i.test(err.message));

          if (!explicitDeny) {
            return reject(
              new Error("Security check failed: broker permitted wildcard '#' subscription.")
            );
          }
          resolve();
        });
      });
      checks.wildcardDeniedPassed = true;

      // 3. Check telemetry publish ACL (use status probe or telemetry probe? Wait: telemetry probe hits EMQX rule;
      // use status/logs or a dedicated non-persisted probe? Note: if EMQX forwards telemetry to ingest-telemetry,
      // ingest-telemetry only accepts provisioning_status='provisioned' and returns 403 cleanly, OR publish to logs/status!
      // Wait: check telemetry ACL directly using a minimal payload that won't pollute telemetry table while device is still 'pending'!)
      await new Promise<void>((resolve, reject) => {
        client!.publish(
          topics.telemetry,
          JSON.stringify({ schema_version: 1, probe: true }),
          { qos: 1, retain: false },
          (err, packet) => {
            if (err) return reject(new Error(`Telemetry publish rejected: ${err.message}`));
            const rc = (packet as { reasonCode?: number } | undefined)?.reasonCode;
            if (typeof rc === "number" && rc >= 128) {
              return reject(new Error(`Telemetry publish rejected (reasonCode=${rc}).`));
            }
            resolve();
          }
        );
      });
      checks.telemetryPublishPassed = true;

      return { verified: true, checks };
    } catch (err) {
      return {
        verified: false,
        checks,
        error: err instanceof Error ? err.message : "Broker verification failed.",
      };
    } finally {
      if (client) {
        client.end(true);
      }
    }
  }
}

export const provisioningAdapter = new EmqxManualAdminProvisioningAdapter();
