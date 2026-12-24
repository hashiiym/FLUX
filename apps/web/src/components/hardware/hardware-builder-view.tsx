"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Cpu,
  LayoutGrid,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  ESP32_WROOM_GPIO_CATALOG,
  HARDWARE_BUILDER_PRESETS,
  HARDWARE_COMPONENT_CATALOG,
  getEffectivePins,
  validateHardwareMappings,
  type HardwareMappingInput,
} from "@/lib/hardware-builder";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type {
  DeviceHardwareMappingRow,
  DeviceRow,
  HardwareComponentType,
  HardwareInitialState,
} from "@/types/database";

interface HardwareBuilderViewProps {
  projectId: string;
  devices: DeviceRow[];
  initialMappings: DeviceHardwareMappingRow[];
  initialDeviceId?: string;
}

function rowToInput(row: DeviceHardwareMappingRow): HardwareMappingInput {
  const pins = Array.isArray(row.pins) && row.pins.length > 0
    ? row.pins
    : typeof row.gpio_pin === "number"
      ? [row.gpio_pin]
      : [2];
  return {
    id: row.id,
    componentType: row.component_type,
    displayName: row.display_name,
    channelKey: row.channel_key,
    gpioPin: pins[0] ?? row.gpio_pin,
    pins,
    direction: row.direction,
    dataType: row.data_type,
    activeLow: row.active_low,
    initialState: row.initial_state,
    failsafeMode: row.failsafe_mode,
  };
}

export function HardwareBuilderView({
  projectId,
  devices,
  initialMappings,
  initialDeviceId,
}: HardwareBuilderViewProps) {
  const router = useRouter();
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    initialDeviceId && devices.some((d) => d.id === initialDeviceId)
      ? initialDeviceId
      : devices[0]?.id ?? ""
  );

  const [mappingsByDevice, setMappingsByDevice] = useState<Record<string, HardwareMappingInput[]>>(
    () => {
      const grouped: Record<string, HardwareMappingInput[]> = {};
      for (const m of initialMappings) {
        if (!grouped[m.device_id]) grouped[m.device_id] = [];
        grouped[m.device_id]!.push(rowToInput(m));
      }
      return grouped;
    }
  );

  const currentMappings = useMemo(
    () => mappingsByDevice[selectedDeviceId] ?? [],
    [mappingsByDevice, selectedDeviceId]
  );

  const selectedDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) ?? null,
    [devices, selectedDeviceId]
  );

  const [createDashboard, setCreateDashboard] = useState(true);
  const [saving, setSaving] = useState(false);
  const [firmwareDirty, setFirmwareDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    dashboardId: string | null;
    sketchId: string | null;
    count: number;
  } | null>(null);

  const liveValidation = useMemo(
    () =>
      currentMappings.length > 0
        ? validateHardwareMappings(currentMappings)
        : { ok: true as const },
    [currentMappings]
  );

  const pinOwnerMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const m of currentMappings) {
      for (const pin of getEffectivePins(m)) {
        if (!map.has(pin)) map.set(pin, m.displayName);
      }
    }
    return map;
  }, [currentMappings]);

  function setCurrentMappings(
    updater: HardwareMappingInput[] | ((prev: HardwareMappingInput[]) => HardwareMappingInput[])
  ) {
    if (!selectedDeviceId) return;
    setMappingsByDevice((prev) => {
      const curr = prev[selectedDeviceId] ?? [];
      const next = typeof updater === "function" ? updater(curr) : updater;
      return { ...prev, [selectedDeviceId]: next };
    });
    setFirmwareDirty(true);
    setSuccessInfo(null);
    setError(null);
  }

  function applyPreset(presetId: string) {
    const preset = HARDWARE_BUILDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setCurrentMappings(preset.mappings.map((m) => ({ ...m, pins: [...m.pins] })));
  }

  function addComponent(type: HardwareComponentType = "relay") {
    const spec = HARDWARE_COMPONENT_CATALOG[type];
    const usedPins = new Set(Array.from(pinOwnerMap.keys()));
    const freeOutputPins = ESP32_WROOM_GPIO_CATALOG.filter(
      (p) => !p.inputOnly && !usedPins.has(p.pin)
    ).map((p) => p.pin);
    const freeAnyPins = ESP32_WROOM_GPIO_CATALOG.filter((p) => !usedPins.has(p.pin)).map(
      (p) => p.pin
    );

    const pickedPins: number[] = [];
    for (let i = 0; i < spec.pinCount; i++) {
      const pool = spec.isOutput || (type === "ultrasonic" && i === 0) ? freeOutputPins : freeAnyPins;
      const candidate = pool.find((p) => !pickedPins.includes(p)) ?? 26;
      pickedPins.push(candidate);
    }

    const baseKey =
      type === "relay"
        ? "relay"
        : type === "led"
          ? "led"
          : type === "pwm_dimmer"
            ? "dimmer"
            : type === "rgb_led"
              ? "rgb"
              : type === "dht11" || type === "dht22"
                ? "temperature"
                : type === "ultrasonic"
                  ? "distance_cm"
                  : type === "button_input"
                    ? "button_state"
                    : "analog_in";

    let idx = currentMappings.length + 1;
    let key = `${baseKey}_${idx}`;
    if (!currentMappings.some((m) => m.channelKey === baseKey) && type !== "relay") {
      key = baseKey;
    } else {
      while (currentMappings.some((m) => m.channelKey === key)) {
        idx++;
        key = `${baseKey}_${idx}`;
      }
    }

    setCurrentMappings((prev) => [
      ...prev,
      {
        componentType: type,
        displayName: type === "relay" ? `Output ${prev.length + 1}` : spec.label.split(" (")[0]!,
        channelKey: key,
        gpioPin: pickedPins[0]!,
        pins: pickedPins,
        direction: spec.defaultDirection,
        dataType: spec.defaultDataType,
        activeLow: type === "relay",
        initialState: "off",
        failsafeMode: spec.isOutput ? "safe_off" : "hold_last",
      },
    ]);
  }

  async function handleSaveHardware() {
    if (!selectedDeviceId || currentMappings.length === 0) return;
    if (!liveValidation.ok) {
      setError(liveValidation.message);
      return;
    }
    setSaving(true);
    setError(null);

    try {
      const res = await fetch(`/api/v1/projects/${projectId}/hardware-mappings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: selectedDeviceId,
          mappings: currentMappings,
          syncDatastreams: true,
          createDashboard,
          saveSketch: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Failed to save hardware configuration.");
        return;
      }
      setSuccessInfo({
        dashboardId: json.data.createdDashboardId ?? null,
        sketchId: json.data.savedSketchId ?? null,
        count: currentMappings.length,
      });
      setFirmwareDirty(true);
      router.refresh();
    } catch {
      setError("Network error while syncing hardware configuration.");
    } finally {
      setSaving(false);
    }
  }

  if (devices.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-lg">No devices in this project</CardTitle>
          <CardDescription>
            Register an ESP32 device first, then assign GPIOs, relays, and sensors here.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href={`/app/projects/${projectId}/devices`}
            className={buttonVariants({ variant: "primary", size: "sm" })}
          >
            <Cpu className="h-4 w-4" aria-hidden="true" />
            Register a device
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Device + Quick Presets */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="hw-device-select" className="text-xs font-medium text-secondary">
            Target ESP32
          </label>
          <select
            id="hw-device-select"
            value={selectedDeviceId}
            onChange={(e) => {
              setSelectedDeviceId(e.target.value);
              setError(null);
              setSuccessInfo(null);
            }}
            className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
          >
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.hardware_type})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {HARDWARE_BUILDER_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => applyPreset(preset.id)}
            >
              {preset.name.split(" (")[0]}
            </Button>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => addComponent("relay")}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add component
          </Button>
          <Link
            href="/docs/hardware-builder/gpio-pin-assignment"
            className="px-2 text-xs font-medium text-accent-text underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
          >
            GPIO &amp; wiring reference
          </Link>
        </div>
      </div>

      {selectedDevice?.hardware_type === "virtual_simulator" && (
        <div role="status" className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-xs text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {selectedDevice.name} is a virtual simulator. GPIO pin mappings target physical ESP32-WROOM hardware; register a physical ESP32 node before compiling and flashing.
          </span>
        </div>
      )}

      {currentMappings.some((m) => m.componentType === "relay") && (
        <div className="flex items-start gap-2.5 rounded-md border border-border bg-surface px-3.5 py-2.5 text-xs text-secondary">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span>
            <strong className="text-foreground">Low-voltage bench demonstration only:</strong> test relays with 3.3V/5V indicator LEDs or isolated bench loads. Do not connect unverified mains AC wiring directly to prototype boards.
          </span>
        </div>
      )}

      {firmwareDirty && !successInfo && currentMappings.length > 0 && (
        <div role="status" className="rounded-md border border-brand/35 bg-brand/10 px-3.5 py-2 text-xs text-foreground">
          Hardware configuration has unsaved changes or modified pins. Save and compile updated firmware before flashing the ESP32.
        </div>
      )}

      {(!liveValidation.ok || error) && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
          {error || (!liveValidation.ok ? liveValidation.message : "")}
        </div>
      )}

      {successInfo && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-success/40 bg-success/10 px-3.5 py-3 text-xs">
          <div className="flex items-start gap-2 text-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Synced {successInfo.count} hardware channels, datastreams, and generated firmware sketch. Compile and flash your ESP32 to apply these GPIO assignments on hardware.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/app/projects/${projectId}/firmware?deviceId=${selectedDeviceId}`}
              className={buttonVariants({ variant: "primary", size: "sm" })}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              Compile &amp; Flash in Studio
            </Link>
            {successInfo.dashboardId && (
              <Link
                href={`/app/projects/${projectId}/dashboards/${successInfo.dashboardId}`}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Open Dashboard
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Mapping Cards */}
      {currentMappings.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 p-6 text-sm text-secondary">
            <p>
              No hardware components configured for {selectedDevice?.name}. Choose a preset above or add individual relays, LEDs, or sensors.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => applyPreset("four-relay-home")}>
                Load 4-Relay Preset
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => addComponent("relay")}>
                Add Custom Component
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {currentMappings.map((m, idx) => {
            const spec = HARDWARE_COMPONENT_CATALOG[m.componentType];
            const pins = getEffectivePins(m);

            return (
              <div
                key={`${m.channelKey}-${idx}`}
                className="grid gap-3 rounded-lg border border-border bg-surface p-4 lg:grid-cols-12 lg:items-end"
              >
                <div className="space-y-1 lg:col-span-3">
                  <label className="block text-xs font-medium text-secondary">
                    Component
                  </label>
                  <select
                    value={m.componentType}
                    onChange={(e) => {
                      const nextType = e.target.value as HardwareComponentType;
                      const nextSpec = HARDWARE_COMPONENT_CATALOG[nextType];
                      setCurrentMappings((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                componentType: nextType,
                                direction: nextSpec.defaultDirection,
                                dataType: nextSpec.defaultDataType,
                                pins:
                                  nextSpec.pinCount === 3
                                    ? [25, 26, 27]
                                    : nextSpec.pinCount === 2
                                      ? [5, 18]
                                      : [item.pins[0] ?? 26],
                                gpioPin: nextSpec.pinCount === 3 ? 25 : nextSpec.pinCount === 2 ? 5 : item.pins[0] ?? 26,
                              }
                            : item
                        )
                      );
                    }}
                    className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
                  >
                    {Object.values(HARDWARE_COMPONENT_CATALOG).map((cat) => (
                      <option key={cat.type} value={cat.type}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 lg:col-span-3">
                  <label className="block text-xs font-medium text-secondary">
                    Display Name
                  </label>
                  <Input
                    value={m.displayName}
                    maxLength={64}
                    onChange={(e) =>
                      setCurrentMappings((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, displayName: e.target.value } : item
                        )
                      )
                    }
                    placeholder="e.g. Bedroom Light"
                  />
                </div>

                <div className="space-y-1 lg:col-span-2">
                  <label className="block text-xs font-medium text-secondary">
                    Datastream Key
                  </label>
                  <Input
                    value={m.channelKey}
                    maxLength={40}
                    className="font-mono text-xs"
                    onChange={(e) =>
                      setCurrentMappings((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                channelKey: e.target.value
                                  .toLowerCase()
                                  .replace(/[^a-z0-9_]/g, "_"),
                              }
                            : item
                        )
                      )
                    }
                    placeholder="relay_1"
                  />
                </div>

                <div className="space-y-1 lg:col-span-2">
                  <label className="block text-xs font-medium text-secondary">
                    {spec.pinCount > 1 ? "GPIO Pins" : "GPIO Pin"}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: spec.pinCount }, (_, pIdx) => {
                      const currentPin = pins[pIdx] ?? 26;
                      return (
                        <select
                          key={pIdx}
                          aria-label={`${m.displayName} ${spec.pinLabels[pIdx] || "GPIO"}`}
                          value={currentPin}
                          onChange={(e) => {
                            const nextPin = Number(e.target.value);
                            setCurrentMappings((prev) =>
                              prev.map((item, i) => {
                                if (i !== idx) return item;
                                const nextPins = [...getEffectivePins(item)];
                                nextPins[pIdx] = nextPin;
                                return { ...item, pins: nextPins, gpioPin: nextPins[0] ?? nextPin };
                              })
                            );
                          }}
                          className="h-9 flex-1 min-w-[92px] rounded-md border border-border bg-background px-2 font-mono text-xs text-foreground"
                        >
                          {ESP32_WROOM_GPIO_CATALOG.map((p) => {
                            const owner = pinOwnerMap.get(p.pin);
                            const lockedByOther = owner && owner !== m.displayName;
                            const blockedInputOnly =
                              p.inputOnly && (spec.isOutput || (m.componentType === "ultrasonic" && pIdx === 0));
                            return (
                              <option
                                key={p.pin}
                                value={p.pin}
                                disabled={Boolean(blockedInputOnly)}
                              >
                                {p.label}
                                {lockedByOther ? ` (used: ${owner})` : ""}
                                {blockedInputOnly ? " (input only)" : ""}
                              </option>
                            );
                          })}
                        </select>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-end justify-between gap-2 lg:col-span-2">
                  {spec.isOutput ? (
                    <div className="space-y-1 flex-1">
                      <label className="block text-xs font-medium text-secondary">
                        Logic / Boot
                      </label>
                      <select
                        value={`${m.activeLow ? "low" : "high"}:${m.initialState}`}
                        onChange={(e) => {
                          const [pol, init] = e.target.value.split(":");
                          setCurrentMappings((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    activeLow: pol === "low",
                                    initialState: (init as HardwareInitialState) || "off",
                                  }
                                : item
                            )
                          );
                        }}
                        className="h-9 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
                      >
                        <option value="low:off">Active Low · Boot OFF</option>
                        <option value="high:off">Active High · Boot OFF</option>
                        <option value="low:on">Active Low · Boot ON</option>
                        <option value="high:on">Active High · Boot ON</option>
                      </select>
                    </div>
                  ) : (
                    <div className="flex-1 text-xs text-muted pb-2 font-mono">
                      Telemetry input
                    </div>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${m.displayName}`}
                    onClick={() =>
                      setCurrentMappings((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="h-9 w-9 p-0 text-secondary hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ESP32 Pin Allocation Summary & Actions */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-4 lg:col-span-2">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">ESP32-WROOM Pin Allocation</h2>
            <span className="font-mono text-xs text-muted">
              Flash 6–11 &amp; UART0 1/3 reserved
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ESP32_WROOM_GPIO_CATALOG.map((p) => {
              const owner = pinOwnerMap.get(p.pin);
              return (
                <div
                  key={p.pin}
                  title={owner ? `Assigned to ${owner}` : p.cautionNote || p.label}
                  className={cn(
                    "rounded border px-2 py-1 font-mono text-[11px]",
                    owner
                      ? "border-brand/50 bg-brand/10 text-foreground"
                      : p.inputOnly
                        ? "border-border bg-elevated/40 text-muted"
                        : "border-border bg-background text-secondary"
                  )}
                >
                  <span>IO{p.pin}</span>
                  {owner && <span className="ml-1 text-brand">· {owner}</span>}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-lg border border-border bg-surface p-4">
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-foreground">Sync &amp; Build</h2>
            <p className="text-xs text-secondary">
              Creates missing datastreams, saves your GPIO table, and generates ready-to-compile USB-provisionable firmware.
            </p>
            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={createDashboard}
                onChange={(e) => setCreateDashboard(e.target.checked)}
              />
              Create matching dashboard with bound widgets
            </label>
          </div>

          <Button
            type="button"
            disabled={saving || currentMappings.length === 0 || !liveValidation.ok}
            onClick={() => void handleSaveHardware()}
            className="w-full"
          >
            {saving ? "Syncing..." : "Save Hardware & Generate Firmware"}
          </Button>
        </div>
      </div>
    </div>
  );
}
