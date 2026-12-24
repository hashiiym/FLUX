"use client";

import React, { useRef, useState } from "react";

interface JoystickWidgetProps {
  title: string;
  reportedText: string | null;
  disabled: boolean;
  statusText: string | null;
  onSendCoords: (xyString: string) => void;
}

export function JoystickWidget({
  title,
  reportedText,
  disabled,
  statusText,
  onSendCoords,
}: JoystickWidgetProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [coords, setCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  function dispatchCoords(x: number, y: number, immediate: boolean) {
    if (disabled) return;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const payload = `${x},${y}`;
    if (immediate) {
      onSendCoords(payload);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      onSendCoords(payload);
    }, 300);
  }

  function updateFromPointer(e: React.PointerEvent<HTMLDivElement>, immediate: boolean) {
    if (disabled || !padRef.current) return;
    const rect = padRef.current.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = e.clientX - (rect.left + radius);
    const dy = e.clientY - (rect.top + radius);
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(radius, dist);
    const angle = Math.atan2(dy, dx);
    const nx = dist === 0 ? 0 : Math.round(((Math.cos(angle) * clampedDist) / radius) * 100);
    const ny = dist === 0 ? 0 : Math.round(((-Math.sin(angle) * clampedDist) / radius) * 100);
    setCoords({ x: nx, y: ny });
    dispatchCoords(nx, ny, immediate);
  }

  function releaseCenter() {
    setCoords({ x: 0, y: 0 });
    dispatchCoords(0, 0, true);
  }

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        ref={padRef}
        role="application"
        aria-label={`${title} bench joystick`}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e, false);
        }}
        onPointerMove={(e) => {
          if (disabled || e.buttons !== 1) return;
          updateFromPointer(e, false);
        }}
        onPointerUp={releaseCenter}
        onPointerCancel={releaseCenter}
        className={`relative h-28 w-28 rounded-full border border-border bg-background/80 touch-none ${
          disabled ? "opacity-40 cursor-not-allowed" : "cursor-grab active:cursor-grabbing"
        }`}
      >
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-border" />
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-border" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border border-brand bg-brand/90 shadow"
          style={{
            left: `${50 + coords.x * 0.36}%`,
            top: `${50 - coords.y * 0.36}%`,
          }}
        />
      </div>

      <div className="w-full text-center font-mono text-[11px] text-secondary">
        X: {coords.x} · Y: {coords.y} | Reported: {reportedText ?? "0,0"}
      </div>
      {statusText && <p className="font-mono text-[10px] text-muted">{statusText}</p>}
    </div>
  );
}
