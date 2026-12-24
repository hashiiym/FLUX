"use client";

import React, { useEffect, useRef, useState } from "react";
import { Power } from "lucide-react";
import {
  DEFAULT_RGB_PRESETS,
  clampByte,
  hexToRgb,
  hsvToRgb,
  normalizeHexRgb,
  rgbToHex,
  scaleRgbBrightness,
} from "@/lib/rgb-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CommandRow } from "@/types/database";

interface RgbColorWidgetProps {
  title: string;
  reportedHex: string | null;
  latestCommand: CommandRow | null;
  presets?: string[];
  disabled: boolean;
  busy: boolean;
  statusText: string | null;
  onSendHex: (hex: string) => void;
}

export function RgbColorWidget({
  title,
  reportedHex,
  latestCommand,
  presets,
  disabled,
  busy,
  statusText,
  onSendHex,
}: RgbColorWidgetProps) {
  const palette = presets && presets.length > 0 ? presets : [...DEFAULT_RGB_PRESETS];
  const initialBase = normalizeHexRgb(reportedHex || "#FF6326") || "#FF6326";

  const [baseHex, setBaseHex] = useState<string>(initialBase);
  const [hexDraft, setHexDraft] = useState<string>(initialBase);
  const [brightness, setBrightness] = useState<number>(
    initialBase === "#000000" ? 0 : 100
  );
  const debounceTimer = useRef<number | null>(null);
  const wheelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const norm = normalizeHexRgb(reportedHex || "");
    if (norm && norm !== "#000000") {
      setBaseHex(norm);
      setHexDraft(norm);
    }
  }, [reportedHex]);

  const baseRgb = hexToRgb(baseHex) ?? { r: 255, g: 99, b: 38 };
  const outputRgb = scaleRgbBrightness(baseRgb, brightness);
  const outputHex = rgbToHex(outputRgb.r, outputRgb.g, outputRgb.b);

  function scheduleSend(nextHex: string, immediate = false) {
    if (disabled) return;
    if (debounceTimer.current) {
      window.clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    if (immediate) {
      onSendHex(nextHex);
      return;
    }
    debounceTimer.current = window.setTimeout(() => {
      onSendHex(nextHex);
    }, 350);
  }

  function applyBaseColor(nextHex: string, nextBri = brightness, immediate = false) {
    const norm = normalizeHexRgb(nextHex);
    if (!norm) return;
    setBaseHex(norm);
    setHexDraft(norm);
    const effectiveBri = nextBri <= 0 && norm !== "#000000" ? 100 : nextBri;
    if (effectiveBri !== brightness) setBrightness(effectiveBri);
    const rgb = hexToRgb(norm)!;
    const scaled = scaleRgbBrightness(rgb, effectiveBri);
    scheduleSend(rgbToHex(scaled.r, scaled.g, scaled.b), immediate);
  }

  function handleWheelPointer(e: React.PointerEvent<HTMLDivElement>, immediate: boolean) {
    if (disabled || !wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const radius = rect.width / 2;
    const dist = Math.min(radius, Math.hypot(dx, dy));
    const sat = dist / radius;
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    const rgb = hsvToRgb(angleDeg, sat, 1);
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    applyBaseColor(hex, brightness === 0 ? 100 : brightness, immediate);
  }

  const reportedDisplay = normalizeHexRgb(reportedHex || "") ?? "—";
  const requestedDisplay =
    typeof latestCommand?.requested_value === "string"
      ? normalizeHexRgb(latestCommand.requested_value) ?? latestCommand.requested_value
      : "—";

  return (
    <div className="space-y-3">
      {/* Reported vs Requested + ACK Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-3.5 w-3.5 rounded-full border border-border"
            style={{ backgroundColor: reportedDisplay !== "—" ? reportedDisplay : "#18181B" }}
            title={`Reported: ${reportedDisplay}`}
          />
          <span className="text-muted">
            Reported: <strong className="text-foreground">{reportedDisplay}</strong>
          </span>
        </div>
        {latestCommand && (
          <Badge variant={latestCommand.status === "acknowledged" ? "success" : "brand"}>
            {latestCommand.status}
          </Badge>
        )}
      </div>

      {/* Color Wheel + RGB / Hex Inputs */}
      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <div
          ref={wheelRef}
          role="slider"
          aria-label={`${title} color wheel`}
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={brightness}
          aria-valuetext={outputHex}
          tabIndex={0}
          onPointerDown={(e) => {
            if (disabled) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            handleWheelPointer(e, false);
          }}
          onPointerMove={(e) => {
            if (disabled || e.buttons !== 1) return;
            handleWheelPointer(e, false);
          }}
          onPointerUp={(e) => {
            if (disabled) return;
            handleWheelPointer(e, true);
          }}
          className={`relative h-24 w-24 shrink-0 rounded-full border border-border touch-none ${
            disabled ? "opacity-40 cursor-not-allowed" : "cursor-crosshair"
          }`}
          style={{
            background:
              "radial-gradient(circle, #ffffff 0%, transparent 72%), conic-gradient(#ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
            style={{ backgroundColor: outputHex }}
          />
        </div>

        <div className="w-full space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label={`${title} color picker`}
              value={baseHex}
              disabled={disabled}
              onChange={(e) => applyBaseColor(e.target.value, brightness || 100, true)}
              className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent p-0.5 disabled:opacity-40"
            />
            <Input
              aria-label={`${title} hex input`}
              value={hexDraft}
              maxLength={7}
              disabled={disabled}
              onChange={(e) => {
                setHexDraft(e.target.value);
                const valid = normalizeHexRgb(e.target.value);
                if (valid) applyBaseColor(valid, brightness || 100, true);
              }}
              className="h-8 font-mono text-xs uppercase"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
            {(["r", "g", "b"] as const).map((ch) => (
              <div key={ch} className="flex items-center gap-1">
                <span className="uppercase text-muted">{ch}</span>
                <Input
                  type="number"
                  min={0}
                  max={255}
                  disabled={disabled}
                  value={baseRgb[ch]}
                  aria-label={`${title} ${ch.toUpperCase()} channel`}
                  onChange={(e) => {
                    const next = { ...baseRgb, [ch]: clampByte(Number(e.target.value)) };
                    applyBaseColor(rgbToHex(next.r, next.g, next.b), brightness || 100, true);
                  }}
                  className="h-7 px-1.5 font-mono text-[11px]"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Brightness Slider */}
      <div className="space-y-1">
        <div className="flex items-center justify-between font-mono text-[11px] text-secondary">
          <span>Brightness</span>
          <span>{brightness}% ({outputHex})</span>
        </div>
        <input
          type="range"
          aria-label={`${title} brightness`}
          min={0}
          max={100}
          step={1}
          disabled={disabled}
          value={brightness}
          onChange={(e) => {
            const nextBri = Number(e.target.value);
            setBrightness(nextBri);
            const scaled = scaleRgbBrightness(baseRgb, nextBri);
            scheduleSend(rgbToHex(scaled.r, scaled.g, scaled.b), false);
          }}
          onPointerUp={() => {
            if (!disabled) scheduleSend(outputHex, true);
          }}
          className="w-full accent-[#FF6326]"
        />
      </div>

      {/* Presets + On/Off */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {palette.map((hex) => (
            <button
              key={hex}
              type="button"
              disabled={disabled}
              aria-label={`Set ${title} preset ${hex}`}
              onClick={() => applyBaseColor(hex, brightness === 0 ? 100 : brightness, true)}
              className="h-5 w-5 rounded-full border border-border transition-transform hover:scale-110 disabled:opacity-40"
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled || busy}
            onClick={() => {
              setBrightness(100);
              const target = baseHex === "#000000" ? "#FF6326" : baseHex;
              applyBaseColor(target, 100, true);
            }}
          >
            <Power className="h-3 w-3" aria-hidden="true" />
            ON
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled || busy}
            onClick={() => {
              setBrightness(0);
              scheduleSend("#000000", true);
            }}
          >
            OFF
          </Button>
        </div>
      </div>

      <p className="font-mono text-[10px] text-muted">
        Requested: {requestedDisplay} {statusText ? `· ${statusText}` : ""}
      </p>
    </div>
  );
}
