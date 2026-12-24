"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileCode2,
  RefreshCw,
  Terminal,
  Usb,
} from "lucide-react";
import {
  flashEsp32ViaWebSerial,
  isWebSerialSupported,
  provisionEsp32OverUsbSerial,
  validateFirmwareBinary,
  type FirmwareManifest,
} from "@/lib/webflash";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface WebFlashPanelProps {
  deviceId?: string;
  brokerHost?: string;
  brokerPort?: number;
  mqttUsername?: string;
  initialMqttPassword?: string;
  sensorMode?: "synthetic" | "dht11" | "dht22";
  publishIntervalSeconds?: number;
  onFallbackToArduinoIde?: () => void;
  onProvisionConnected?: () => void;
  mode?: "flash_only" | "full" | "configure_only";
}

export function WebFlashPanel({
  deviceId = "",
  brokerHost = "",
  brokerPort = 8883,
  mqttUsername = "",
  initialMqttPassword = "",
  sensorMode = "synthetic",
  publishIntervalSeconds = 30,
  onFallbackToArduinoIde,
  onProvisionConnected,
  mode = "full",
}: WebFlashPanelProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [manifest, setManifest] = useState<FirmwareManifest | null>(null);
  const [firmwareSource, setFirmwareSource] = useState<"verified" | "custom">("verified");
  const [customFile, setCustomFile] = useState<File | null>(null);
  const [customOffsetHex, setCustomOffsetHex] = useState<"0x10000" | "0x0">("0x10000");
  const [overwriteConfirmed, setOverwriteConfirmed] = useState(false);

  const [flashing, setFlashing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [detectedChip, setDetectedChip] = useState<string | null>(null);
  const [flashDone, setFlashDone] = useState(false);
  const [flashError, setFlashError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  // Local USB NVS Provisioning State (Wi-Fi/MQTT password held in browser memory only)
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");
  const [hostInput, setHostInput] = useState(brokerHost);
  const [deviceUuidInput, setDeviceUuidInput] = useState(deviceId);
  const [mqttUserInput, setMqttUserInput] = useState(mqttUsername);
  const [mqttPassInput, setMqttPassInput] = useState(initialMqttPassword);
  const [rootCaPem, setRootCaPem] = useState("");
  const [intervalSec, setIntervalSec] = useState(String(Math.max(10, publishIntervalSeconds)));
  const [sensorProfile, setSensorProfile] = useState<"synthetic" | "dht11" | "dht22">(sensorMode);
  const [provisioningUsb, setProvisioningUsb] = useState(false);
  const [usbStatusMsg, setUsbStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setSupported(isWebSerialSupported());
    fetch("/firmware/esp32-wroom/v0.8.0/manifest.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (m) setManifest(m as FirmwareManifest);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (deviceId) setDeviceUuidInput(deviceId);
    if (brokerHost) setHostInput(brokerHost);
    if (mqttUsername) setMqttUserInput(mqttUsername);
    if (initialMqttPassword) setMqttPassInput(initialMqttPassword);
  }, [brokerHost, deviceId, initialMqttPassword, mqttUsername]);

  function appendLog(line: string) {
    setLogs((prev) => [...prev.slice(-80), line]);
  }

  async function handleFlashFirmware() {
    if (!overwriteConfirmed || flashing) return;
    setFlashing(true);
    setFlashError(null);
    setFlashDone(false);
    setProgress(0);
    setLogs([]);

    try {
      let bytes: Uint8Array;
      let fileName: string;
      let offset = 0;
      let expectedSha256: string | undefined;

      if (firmwareSource === "verified") {
        const entry = manifest?.files?.[0];
        if (!entry) {
          throw new Error("Verified ESP32-WROOM manifest could not be loaded.");
        }
        appendLog(`Downloading verified ${entry.name} (${manifest.version})...`);
        const res = await fetch(entry.url, { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Failed to fetch firmware binary (HTTP ${res.status}).`);
        }
        bytes = new Uint8Array(await res.arrayBuffer());
        fileName = entry.name;
        offset = entry.offset;
        expectedSha256 = entry.sha256;
      } else {
        if (!customFile) {
          throw new Error("Choose a compiled .bin firmware file first.");
        }
        bytes = new Uint8Array(await customFile.arrayBuffer());
        fileName = customFile.name;
        offset = customOffsetHex === "0x0" ? 0 : 0x10000;
      }

      const preCheck = await validateFirmwareBinary({
        fileName,
        bytes,
        offset,
        expectedSha256,
      });
      if (!preCheck.ok) {
        throw new Error(preCheck.message);
      }

      const result = await flashEsp32ViaWebSerial({
        firmwareBytes: bytes,
        fileName,
        offset,
        expectedSha256,
        flashMode: manifest?.flashMode ?? "dio",
        flashFreq: manifest?.flashFreq ?? "40m",
        flashSize: manifest?.flashSize ?? "detect",
        callbacks: {
          onLog: appendLog,
          onProgress: setProgress,
          onChipDetected: setDetectedChip,
        },
      });

      appendLog(`Flash complete on ${result.chipName}. Device reset cleanly.`);
      setFlashDone(true);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "USB flashing failed. Check cable and BOOT button.";
      setFlashError(msg);
      appendLog(`[ERROR] ${msg}`);
    } finally {
      setFlashing(false);
    }
  }

  async function handleUsbProvision(e: React.FormEvent) {
    e.preventDefault();
    if (provisioningUsb) return;
    setProvisioningUsb(true);
    setUsbStatusMsg(null);
    appendLog("--- Starting USB Serial NVS configuration ---");

    try {
      const res = await provisionEsp32OverUsbSerial({
        config: {
          ssid: wifiSsid.trim(),
          wpass: wifiPassword,
          bhost: hostInput.trim(),
          bport: brokerPort,
          devid: deviceUuidInput.trim(),
          muser: mqttUserInput.trim(),
          mpass: mqttPassInput,
          capem: rootCaPem.trim(),
          pubint: Math.max(10, Number(intervalSec) || 30),
          mode: sensorProfile,
          dhtpin: 4,
          ledpin: 2,
        },
        onLog: appendLog,
      });

      if (res.connectedObserved) {
        setUsbStatusMsg({
          ok: true,
          text: "Device saved NVS config locally, synced UTC time, and connected over TLS.",
        });
        onProvisionConnected?.();
      } else if (res.configSaved && res.caSaved) {
        setUsbStatusMsg({
          ok: true,
          text: "Credentials saved to ESP32 NVS. Check Serial logs above for Wi-Fi/MQTT handshake status.",
        });
      } else {
        setUsbStatusMsg({
          ok: false,
          text: "ESP32 did not confirm NVS write. Press RESET once, ensure Serial Monitor in Arduino IDE is closed, and retry.",
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "USB Serial configuration failed.";
      setUsbStatusMsg({ ok: false, text: msg });
      appendLog(`[ERROR] ${msg}`);
    } finally {
      setProvisioningUsb(false);
    }
  }

  return (
    <div className="space-y-5">
      {supported === false && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-xs text-foreground sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="font-semibold">Browser USB flashing unavailable here</p>
              <p className="mt-0.5 text-secondary">
                WebSerial requires a desktop Chromium browser (Chrome or Edge over HTTPS/localhost).
                Use the Arduino IDE quickstart instead on this browser or device.
              </p>
            </div>
          </div>
          {onFallbackToArduinoIde && (
            <Button type="button" size="sm" variant="secondary" onClick={onFallbackToArduinoIde}>
              Switch to Arduino IDE
            </Button>
          )}
        </div>
      )}

      {mode !== "configure_only" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Usb className="h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-base">Connect ESP32 via USB &amp; Flash Firmware</CardTitle>
              </div>
              <Badge variant={supported ? "success" : "default"}>
                {supported ? "WebSerial Ready · ESP32-WROOM" : "Arduino IDE Recommended"}
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Verified target: ESP32-WROOM. Firmware images are SHA-256 checked before writing and
              contain zero embedded credentials. Raw <code className="font-mono">.ino</code> source
              files cannot be compiled in the browser.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setFirmwareSource("verified")}
                className={cn(
                  "rounded-md border p-3 text-left transition-colors",
                  firmwareSource === "verified"
                    ? "border-brand bg-brand/10"
                    : "border-border bg-background hover:bg-elevated/50"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Verified FLUX Firmware ({manifest?.version ?? "0.8.0"})
                  </span>
                  <Badge variant="success">Recommended</Badge>
                </div>
                <p className="mt-1 text-xs text-secondary">
                  Credential-free ESP32-WROOM image with USB NVS configuration, TLS trust, DHT/LED
                  and synthetic modes.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFirmwareSource("custom")}
                className={cn(
                  "rounded-md border p-3 text-left transition-colors",
                  firmwareSource === "custom"
                    ? "border-brand bg-brand/10"
                    : "border-border bg-background hover:bg-elevated/50"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    User-Supplied Compiled Binary (.bin)
                  </span>
                  <FileCode2 className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </div>
                <p className="mt-1 text-xs text-secondary">
                  Flash your own pre-compiled ESP32 <code className="font-mono">.bin</code> exported
                  from Arduino IDE or PlatformIO.
                </p>
              </button>
            </div>

            {firmwareSource === "custom" && (
              <div className="grid gap-3 rounded-md border border-border bg-elevated/30 p-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="custom-bin-input" className="mb-1 block text-xs font-medium text-secondary">
                    Compiled Binary (.bin only)
                  </label>
                  <Input
                    id="custom-bin-input"
                    type="file"
                    accept=".bin"
                    onChange={(e) => setCustomFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <div>
                  <label htmlFor="custom-bin-offset" className="mb-1 block text-xs font-medium text-secondary">
                    Flash Offset
                  </label>
                  <select
                    id="custom-bin-offset"
                    value={customOffsetHex}
                    onChange={(e) => setCustomOffsetHex(e.target.value as "0x10000" | "0x0")}
                    className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
                  >
                    <option value="0x10000">0x10000 (Standard App .bin)</option>
                    <option value="0x0">0x0 (Merged Full Image .bin)</option>
                  </select>
                </div>
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-md border border-border bg-elevated/40 p-3 text-xs text-secondary">
              <input
                type="checkbox"
                checked={overwriteConfirmed}
                onChange={(e) => setOverwriteConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm that flashing will overwrite the firmware currently on my ESP32-WROOM via
                the USB port I grant permission to.
              </span>
            </label>

            {flashError && (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive space-y-1"
              >
                <p className="font-medium">{flashError}</p>
                <p className="text-secondary">
                  Recovery: close Arduino IDE Serial Monitor or other USB tools, hold the{" "}
                  <strong>BOOT</strong> button on the ESP32-WROOM while clicking Flash, or use the
                  Arduino IDE fallback.
                </p>
              </div>
            )}

            {flashDone && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-md border border-success/40 bg-success/10 p-3 text-xs text-success"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Firmware verified and flashed cleanly ({detectedChip ?? "ESP32-WROOM"}). Proceed
                  below to configure Wi-Fi and device credentials over USB Serial.
                </span>
              </div>
            )}

            {(flashing || progress > 0) && (
              <div className="space-y-1.5">
                <div className="flex justify-between font-mono text-[11px] text-secondary">
                  <span>{flashing ? "Flashing ESP32-WROOM..." : "Flash progress"}</span>
                  <span>{progress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                  <div
                    className="h-full bg-brand transition-[width] duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                disabled={!supported || !overwriteConfirmed || flashing}
                onClick={() => void handleFlashFirmware()}
              >
                <Usb className="h-4 w-4" aria-hidden="true" />
                {flashing ? `Flashing (${progress}%)...` : "Connect ESP32 & Flash Firmware"}
              </Button>
              {onFallbackToArduinoIde && (
                <Button type="button" variant="ghost" size="sm" onClick={onFallbackToArduinoIde}>
                  Prefer Arduino IDE?
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {mode !== "flash_only" && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-brand" aria-hidden="true" />
              <CardTitle className="text-base">
                Configure Device Over USB &amp; Test Connection
              </CardTitle>
            </div>
            <CardDescription className="text-xs">
              Writes Wi-Fi, Trusted EMQX Root CA PEM, and your device MQTT credentials directly to
              ESP32 NVS over local USB Serial. Wi-Fi passwords are never sent to FLUX servers.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUsbProvision} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="usb-wifi-ssid" className="mb-1 block text-xs font-medium text-secondary">
                    Wi-Fi SSID (2.4 GHz for ESP32)
                  </label>
                  <Input
                    id="usb-wifi-ssid"
                    required
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    placeholder="MyLabWiFi"
                  />
                </div>
                <div>
                  <label htmlFor="usb-wifi-pass" className="mb-1 block text-xs font-medium text-secondary">
                    Wi-Fi Password (local USB only)
                  </label>
                  <Input
                    id="usb-wifi-pass"
                    type="password"
                    value={wifiPassword}
                    onChange={(e) => setWifiPassword(e.target.value)}
                    placeholder="Wi-Fi password"
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="usb-dev-id" className="mb-1 block text-xs font-medium text-secondary">
                    Device UUID
                  </label>
                  <Input
                    id="usb-dev-id"
                    required
                    value={deviceUuidInput}
                    onChange={(e) => setDeviceUuidInput(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="usb-mqtt-user" className="mb-1 block text-xs font-medium text-secondary">
                    MQTT Username
                  </label>
                  <Input
                    id="usb-mqtt-user"
                    required
                    value={mqttUserInput}
                    onChange={(e) => setMqttUserInput(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="usb-mqtt-pass" className="mb-1 block text-xs font-medium text-secondary">
                    Device MQTT Password
                  </label>
                  <Input
                    id="usb-mqtt-pass"
                    type="password"
                    required
                    minLength={8}
                    value={mqttPassInput}
                    onChange={(e) => setMqttPassInput(e.target.value)}
                    placeholder="One-time MQTT password"
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="usb-broker-host" className="mb-1 block text-xs font-medium text-secondary">
                    Broker Host
                  </label>
                  <Input
                    id="usb-broker-host"
                    required
                    value={hostInput}
                    onChange={(e) => setHostInput(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="usb-sensor-mode" className="mb-1 block text-xs font-medium text-secondary">
                    Telemetry Mode
                  </label>
                  <select
                    id="usb-sensor-mode"
                    value={sensorProfile}
                    onChange={(e) =>
                      setSensorProfile(e.target.value as "synthetic" | "dht11" | "dht22")
                    }
                    className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
                  >
                    <option value="synthetic">Synthetic Test Waveform + Wi-Fi RSSI</option>
                    <option value="dht11">DHT11 Sensor (GPIO 4) + LED (GPIO 2)</option>
                    <option value="dht22">DHT22 Sensor (GPIO 4) + LED (GPIO 2)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="usb-interval" className="mb-1 block text-xs font-medium text-secondary">
                    Publish Interval (&ge; 10s)
                  </label>
                  <Input
                    id="usb-interval"
                    type="number"
                    min={10}
                    max={3600}
                    value={intervalSec}
                    onChange={(e) => setIntervalSec(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="usb-root-ca" className="mb-1 block text-xs font-medium text-secondary">
                  Trusted EMQX Root CA PEM (from EMQX Cloud Deployment Overview)
                </label>
                <textarea
                  id="usb-root-ca"
                  required
                  rows={4}
                  value={rootCaPem}
                  onChange={(e) => setRootCaPem(e.target.value)}
                  placeholder={"-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----"}
                  className="w-full rounded-md border border-border bg-background p-2.5 font-mono text-[11px] text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-brand"
                />
              </div>

              {usbStatusMsg && (
                <div
                  role={usbStatusMsg.ok ? "status" : "alert"}
                  className={
                    usbStatusMsg.ok
                      ? "rounded-md border border-success/40 bg-success/10 p-3 text-xs text-success"
                      : "rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
                  }
                >
                  {usbStatusMsg.text}
                </div>
              )}

              <Button type="submit" disabled={!supported || provisioningUsb}>
                <RefreshCw
                  className={cn("h-4 w-4", provisioningUsb && "animate-spin")}
                  aria-hidden="true"
                />
                {provisioningUsb
                  ? "Configuring & Testing Connection..."
                  : "Save Config via USB & Test Connection"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {logs.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-brand" aria-hidden="true" />
              <CardTitle className="text-sm">USB Serial Diagnostics</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <pre className="max-h-56 overflow-auto rounded-md border border-border bg-elevated p-3 font-mono text-[11px] text-foreground">
              {logs.join("\n")}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
