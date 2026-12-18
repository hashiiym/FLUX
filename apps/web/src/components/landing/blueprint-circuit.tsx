"use client";

import React, { useState } from "react";
import { Pause, Play } from "lucide-react";

export function BlueprintCircuit() {
  const [animateSignals, setAnimateSignals] = useState(true);

  return (
    <div className="relative overflow-hidden rounded-lg border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-elevated/70 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
          <span className="font-mono text-[11px] uppercase tracking-wider text-secondary">
            Demo Schematic · Non-Live Architecture Illustration
          </span>
        </div>
        <button
          type="button"
          onClick={() => setAnimateSignals((prev) => !prev)}
          aria-pressed={animateSignals}
          className="inline-flex items-center gap-1.5 rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-secondary transition-colors hover:text-foreground"
        >
          {animateSignals ? (
            <>
              <Pause className="h-3 w-3" aria-hidden="true" />
              Pause signal
            </>
          ) : (
            <>
              <Play className="h-3 w-3" aria-hidden="true" />
              Animate signal
            </>
          )}
        </button>
      </div>

      <div className="blueprint-dots relative p-4 sm:p-6">
        <svg
          viewBox="0 0 820 340"
          role="img"
          aria-label="FLUX engineering blueprint circuit diagram connecting ESP32 and sensors over MQTT TLS to FLUX Core, telemetry visualization, and a simulated relay"
          className="h-auto w-full select-none"
        >
          <defs>
            <marker
              id="flux-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 8 5 L 0 9 z" fill="currentColor" className="text-muted" />
            </marker>
            <marker
              id="flux-arrow-brand"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 8 5 L 0 9 z" fill="#FF6326" />
            </marker>
          </defs>

          {/* PCB Bus Traces */}
          {/* Sensor -> ESP32 */}
          <path
            id="trace-sensor-esp"
            d="M 168 78 L 210 78 L 210 148 L 236 148"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            className="text-border"
          />
          {/* ESP32 -> FLUX Core (TLS MQTT Telemetry) */}
          <path
            id="trace-esp-core"
            d="M 380 156 L 456 156"
            fill="none"
            stroke="#FF6326"
            strokeWidth="2"
            markerEnd="url(#flux-arrow-brand)"
          />
          {/* FLUX Core -> Telemetry Node */}
          <path
            id="trace-core-telemetry"
            d="M 596 138 L 636 138 L 636 84 L 664 84"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            className="text-secondary"
            markerEnd="url(#flux-arrow)"
          />
          {/* FLUX Core -> Simulated Relay */}
          <path
            id="trace-core-relay"
            d="M 596 178 L 636 178 L 636 244 L 664 244"
            fill="none"
            stroke="#FFB84D"
            strokeWidth="1.75"
            strokeDasharray="5 3"
            markerEnd="url(#flux-arrow)"
          />
          {/* ESP32 -> Local Relay Feedback */}
          <path
            id="trace-esp-gpio"
            d="M 308 212 L 308 268 L 664 268"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeDasharray="3 4"
            className="text-border"
          />

          {/* Trace Labels */}
          <text x="195" y="64" className="fill-muted font-mono text-[10px]">
            I2C / GPIO
          </text>
          <text x="387" y="144" className="fill-accent-text font-mono text-[10px]">
            MQTTS :8883
          </text>
          <text x="604" y="72" className="fill-secondary font-mono text-[10px]">
            RLS + STREAM
          </text>
          <text x="604" y="232" className="fill-secondary font-mono text-[10px]">
            CMD / ACK
          </text>
          <text x="415" y="284" className="fill-muted font-mono text-[10px]">
            GPIO 02 · SIMULATED ACTUATOR LOOP
          </text>

          {/* Animated Signal Packets (hidden under prefers-reduced-motion or pause) */}
          {animateSignals && (
            <g className="flux-motion-only">
              <circle r="3.5" fill="#FF6326">
                <animateMotion dur="2.6s" repeatCount="indefinite" path="M 380 156 L 456 156" />
              </circle>
              <circle r="3" fill="#22C55E">
                <animateMotion
                  dur="3s"
                  begin="0.6s"
                  repeatCount="indefinite"
                  path="M 596 138 L 636 138 L 636 84 L 664 84"
                />
              </circle>
              <circle r="3" fill="#FFB84D">
                <animateMotion
                  dur="3.4s"
                  begin="1.2s"
                  repeatCount="indefinite"
                  path="M 596 178 L 636 178 L 636 244 L 664 244"
                />
              </circle>
            </g>
          )}

          {/* Node 1: Sensors */}
          <g transform="translate(24, 34)">
            <rect
              width="144"
              height="88"
              rx="6"
              className="fill-background stroke-border"
              strokeWidth="1.5"
            />
            <text x="12" y="22" className="fill-muted font-mono text-[10px] uppercase">
              NODE 01 // INPUT
            </text>
            <text x="12" y="43" className="fill-foreground font-sans text-[13px] font-semibold">
              Sensors
            </text>
            <text x="12" y="61" className="fill-secondary font-mono text-[11px]">
              DHT22 · ADC · GPIO
            </text>
            <text x="12" y="77" className="fill-muted font-mono text-[10px]">
              Sample interval: 60s
            </text>
          </g>

          {/* Node 2: ESP32 */}
          <g transform="translate(236, 106)">
            <rect
              width="144"
              height="106"
              rx="6"
              className="fill-background stroke-border"
              strokeWidth="1.5"
            />
            <rect x="0" y="0" width="144" height="4" rx="2" fill="#FF6326" />
            <text x="12" y="25" className="fill-accent-text font-mono text-[10px] uppercase">
              MCU // TARGET
            </text>
            <text x="12" y="46" className="fill-foreground font-sans text-[14px] font-semibold">
              ESP32 DevKit
            </text>
            <text x="12" y="66" className="fill-secondary font-mono text-[11px]">
              TLS 1.2+ Client
            </text>
            <text x="12" y="83" className="fill-muted font-mono text-[10px]">
              flux/v1/devices/&#123;id&#125;
            </text>
            <text x="12" y="97" className="fill-muted font-mono text-[10px]">
              Unique ACL creds
            </text>
          </g>

          {/* Node 3: FLUX Core */}
          <g transform="translate(456, 102)">
            <rect
              width="140"
              height="112"
              rx="6"
              className="fill-elevated stroke-brand"
              strokeWidth="1.75"
            />
            <text x="12" y="24" className="fill-accent-text font-mono text-[10px] uppercase">
              PLATFORM // CORE
            </text>
            <text x="12" y="46" className="fill-foreground font-sans text-[14px] font-semibold">
              FLUX Core
            </text>
            <text x="12" y="66" className="fill-secondary font-mono text-[11px]">
              Auth + Tenant RLS
            </text>
            <text x="12" y="83" className="fill-secondary font-mono text-[11px]">
              Schema Validation
            </text>
            <text x="12" y="100" className="fill-muted font-mono text-[10px]">
              Phase 01–03 pipeline
            </text>
          </g>

          {/* Node 4: Telemetry Visualization (Demo) */}
          <g transform="translate(664, 34)">
            <rect
              width="136"
              height="100"
              rx="6"
              className="fill-background stroke-border"
              strokeWidth="1.5"
            />
            <text x="12" y="22" className="fill-muted font-mono text-[10px] uppercase">
              DEMO // TELEMETRY
            </text>
            <text x="12" y="42" className="fill-foreground font-sans text-[13px] font-semibold">
              Telemetry View
            </text>
            {/* Static sample waveform illustration */}
            <polyline
              points="12,78 32,74 52,62 72,68 92,55 114,58 124,52"
              fill="none"
              stroke="#FF6326"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <text x="12" y="92" className="fill-muted font-mono text-[10px]">
              Illustrative trace
            </text>
          </g>

          {/* Node 5: Simulated Relay */}
          <g transform="translate(664, 198)">
            <rect
              width="136"
              height="96"
              rx="6"
              className="fill-background stroke-border"
              strokeWidth="1.5"
            />
            <text x="12" y="22" className="fill-muted font-mono text-[10px] uppercase">
              DEMO // ACTUATOR
            </text>
            <text x="12" y="42" className="fill-foreground font-sans text-[13px] font-semibold">
              Simulated Relay
            </text>
            <rect
              x="12"
              y="54"
              width="112"
              height="20"
              rx="4"
              className="fill-elevated stroke-border"
              strokeWidth="1"
            />
            <circle cx="24" cy="64" r="3.5" fill="#FFB84D" />
            <text x="34" y="68" className="fill-secondary font-mono text-[10px]">
              STATE: STANDBY
            </text>
            <text x="12" y="88" className="fill-muted font-mono text-[10px]">
              Low-voltage LED demo
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
