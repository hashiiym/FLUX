import React from "react";

interface DocDiagramProps {
  kind: "architecture" | "cloud-vs-usb-secrets" | "dual-led-rgb-wiring" | "mqtt-topics";
  caption: string;
}

export function DocDiagram({ kind, caption }: DocDiagramProps) {
  return (
    <figure className="my-6 overflow-hidden rounded-lg border border-border bg-surface">
      <div className="overflow-x-auto p-4 sm:p-6">
        {kind === "architecture" && <ArchitectureSvg />}
        {kind === "cloud-vs-usb-secrets" && <CloudVsUsbSecretsSvg />}
        {kind === "dual-led-rgb-wiring" && <DualLedRgbWiringSvg />}
        {kind === "mqtt-topics" && <MqttTopicsSvg />}
      </div>
      <figcaption className="border-t border-border bg-elevated/40 px-4 py-2.5 font-mono text-xs text-secondary">
        {caption}
      </figcaption>
    </figure>
  );
}

function ArchitectureSvg() {
  return (
    <svg
      viewBox="0 0 820 220"
      className="mx-auto h-auto w-full min-w-[560px] max-w-[820px]"
      role="img"
      aria-label="FLUX Architecture Diagram showing ESP32 over MQTT TLS to EMQX Serverless, Supabase Edge Functions, PostgreSQL with RLS, and Next.js Web UI"
    >
      <defs>
        <marker id="flux-arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <path d="M0,0 L8,3 L0,6 Z" fill="#FF6326" />
        </marker>
        <marker id="flux-muted-arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <path d="M0,0 L8,3 L0,6 Z" fill="currentColor" opacity="0.55" />
        </marker>
      </defs>

      {/* Node 1: ESP32 / Simulator */}
      <rect x="12" y="42" width="144" height="128" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="26" y="68" className="fill-foreground text-[13px] font-semibold">ESP32 / Virtual</text>
      <text x="26" y="88" className="fill-secondary text-[11px] font-mono">FluxClient 0.1.0</text>
      <text x="26" y="106" className="fill-secondary text-[11px] font-mono">NVS Credentials</text>
      <text x="26" y="124" className="fill-secondary text-[11px] font-mono">TLS Root CA</text>
      <rect x="26" y="138" width="116" height="20" rx="3" className="fill-elevated stroke-border" />
      <text x="34" y="152" className="fill-accent-text text-[10px] font-mono">USB Flash + NVS</text>

      {/* Arrow 1 -> 2 */}
      <line x1="156" y1="86" x2="232" y2="86" stroke="#FF6326" strokeWidth="1.8" markerEnd="url(#flux-arrow)" />
      <text x="163" y="76" className="fill-accent-text text-[10px] font-mono">MQTTS 8883</text>
      <line x1="232" y1="126" x2="156" y2="126" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" markerEnd="url(#flux-muted-arrow)" />
      <text x="167" y="142" className="fill-secondary text-[10px] font-mono">commands</text>

      {/* Node 2: EMQX Broker */}
      <rect x="236" y="42" width="152" height="128" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="250" y="68" className="fill-foreground text-[13px] font-semibold">EMQX Serverless</text>
      <text x="250" y="88" className="fill-secondary text-[11px] font-mono">Deny-by-Default ACL</text>
      <text x="250" y="106" className="fill-secondary text-[11px] font-mono">Per-Device Auth</text>
      <text x="250" y="124" className="fill-secondary text-[11px] font-mono">SQL Rule Engine</text>
      <text x="250" y="142" className="fill-secondary text-[11px] font-mono">HTTPS Webhooks</text>

      {/* Arrow 2 -> 3 */}
      <line x1="388" y1="106" x2="444" y2="106" stroke="#FF6326" strokeWidth="1.8" markerEnd="url(#flux-arrow)" />
      <text x="396" y="96" className="fill-accent-text text-[10px] font-mono">Bearer</text>

      {/* Node 3: Supabase Backend */}
      <rect x="448" y="24" width="176" height="164" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="462" y="50" className="fill-foreground text-[13px] font-semibold">Supabase Backend</text>
      <text x="462" y="72" className="fill-secondary text-[11px] font-mono">Edge Functions:</text>
      <text x="462" y="89" className="fill-secondary text-[10px] font-mono">ingest-telemetry / status</text>
      <text x="462" y="105" className="fill-secondary text-[10px] font-mono">ingest-ack / log / rules</text>
      <line x1="462" y1="118" x2="610" y2="118" className="stroke-border" />
      <text x="462" y="136" className="fill-foreground text-[11px] font-semibold">PostgreSQL + RLS</text>
      <text x="462" y="154" className="fill-secondary text-[10px] font-mono">7-Day Raw Retention</text>
      <text x="462" y="170" className="fill-secondary text-[10px] font-mono">Realtime Broadcast</text>

      {/* Arrow 3 -> 4 */}
      <line x1="624" y1="86" x2="672" y2="86" stroke="#FF6326" strokeWidth="1.8" markerEnd="url(#flux-arrow)" />
      <text x="634" y="76" className="fill-accent-text text-[10px] font-mono">WSS</text>
      <line x1="672" y1="130" x2="624" y2="130" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" markerEnd="url(#flux-muted-arrow)" />
      <text x="634" y="146" className="fill-secondary text-[10px] font-mono">REST</text>

      {/* Node 4: Next.js + Vercel */}
      <rect x="676" y="42" width="132" height="128" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="690" y="68" className="fill-foreground text-[13px] font-semibold">FLUX Web App</text>
      <text x="690" y="88" className="fill-secondary text-[11px] font-mono">Hardware Builder</text>
      <text x="690" y="106" className="fill-secondary text-[11px] font-mono">Firmware Studio</text>
      <text x="690" y="124" className="fill-secondary text-[11px] font-mono">Dashboard Studio</text>
      <text x="690" y="142" className="fill-secondary text-[11px] font-mono">Web Serial Flash</text>
    </svg>
  );
}

function CloudVsUsbSecretsSvg() {
  return (
    <svg
      viewBox="0 0 820 230"
      className="mx-auto h-auto w-full min-w-[560px] max-w-[820px]"
      role="img"
      aria-label="Diagram contrasting credential-free cloud firmware compilation against local browser USB NVS credential provisioning"
    >
      <defs>
        <marker id="sec-orange" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <path d="M0,0 L8,3 L0,6 Z" fill="#FF6326" />
        </marker>
        <marker id="sec-green" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <path d="M0,0 L8,3 L0,6 Z" fill="#10B981" />
        </marker>
      </defs>

      {/* Track A: Cloud Compilation */}
      <rect x="16" y="16" width="788" height="92" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="32" y="40" className="fill-foreground text-[12px] font-semibold">1. Cloud Compilation (Zero Secrets in Build Sandbox)</text>

      <rect x="32" y="54" width="180" height="40" rx="4" className="fill-elevated stroke-border" />
      <text x="44" y="72" className="fill-foreground text-[11px] font-mono">Code Studio Sketch</text>
      <text x="44" y="86" className="fill-secondary text-[10px]">No Wi-Fi / MQTT Passwords</text>

      <line x1="212" y1="74" x2="266" y2="74" stroke="#FF6326" strokeWidth="1.6" markerEnd="url(#sec-orange)" />

      <rect x="270" y="54" width="230" height="40" rx="4" className="fill-elevated stroke-border" />
      <text x="282" y="72" className="fill-foreground text-[11px] font-mono">Isolated Vercel Sandbox</text>
      <text x="282" y="86" className="fill-secondary text-[10px]">arduino-cli + FluxClient + Root CA</text>

      <line x1="500" y1="74" x2="554" y2="74" stroke="#FF6326" strokeWidth="1.6" markerEnd="url(#sec-orange)" />

      <rect x="558" y="54" width="230" height="40" rx="4" className="fill-elevated stroke-border" />
      <text x="570" y="72" className="fill-foreground text-[11px] font-mono">Signed Firmware Artifacts</text>
      <text x="570" y="86" className="fill-secondary text-[10px]">app.bin + bootloader + MD5</text>

      {/* Track B: Local USB Provisioning */}
      <rect x="16" y="122" width="788" height="92" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="32" y="146" className="fill-foreground text-[12px] font-semibold">2. Local Browser USB Provisioning (Credentials Never Leave USB Cable)</text>

      <rect x="32" y="160" width="210" height="40" rx="4" className="fill-elevated stroke-border" />
      <text x="44" y="178" className="fill-foreground text-[11px] font-mono">Browser Web Serial Tab</text>
      <text x="44" y="192" className="fill-secondary text-[10px]">User enters Wi-Fi + MQTT Pass</text>

      <line x1="242" y1="180" x2="310" y2="180" stroke="#10B981" strokeWidth="1.6" markerEnd="url(#sec-green)" />
      <text x="247" y="171" className="fill-emerald-500 text-[10px] font-mono">USB-UART</text>

      <rect x="314" y="160" width="230" height="40" rx="4" className="fill-elevated stroke-border" />
      <text x="326" y="178" className="fill-foreground text-[11px] font-mono">ESP32 NVS Partition (flux)</text>
      <text x="326" y="192" className="fill-secondary text-[10px]">Written over USB (Not in Cloud)</text>

      <line x1="544" y1="180" x2="604" y2="180" stroke="#10B981" strokeWidth="1.6" markerEnd="url(#sec-green)" />

      <rect x="608" y="160" width="180" height="40" rx="4" className="fill-elevated stroke-border" />
      <text x="620" y="178" className="fill-foreground text-[11px] font-mono">Direct MQTTS Boot</text>
      <text x="620" y="192" className="fill-secondary text-[10px]">Reads NVS at boot time</text>
    </svg>
  );
}

function DualLedRgbWiringSvg() {
  return (
    <svg
      viewBox="0 0 820 260"
      className="mx-auto h-auto w-full min-w-[560px] max-w-[820px]"
      role="img"
      aria-label="ESP32-WROOM Dual LED and RGB PWM wiring diagram using GPIO 25, 26, 27, 32, 13 with 220-ohm resistors"
    >
      {/* ESP32 Block */}
      <rect x="24" y="24" width="190" height="212" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="44" y="50" className="fill-foreground text-[13px] font-semibold">ESP32-WROOM</text>
      <text x="44" y="68" className="fill-secondary text-[10px] font-mono">3.3V Logic / PWM</text>

      {/* Pins */}
      {[
        { label: "GPIO 25 (led_1)", y: 92 },
        { label: "GPIO 26 (led_2)", y: 124 },
        { label: "GPIO 27 (rgb R)", y: 156 },
        { label: "GPIO 32 (rgb G)", y: 188 },
        { label: "GPIO 13 (rgb B)", y: 220 },
      ].map((pin) => (
        <g key={pin.label}>
          <rect x="44" y={pin.y - 12} width="152" height="22" rx="3" className="fill-elevated stroke-border" />
          <text x="52" y={pin.y + 3} className="fill-foreground text-[10px] font-mono">{pin.label}</text>
          <line x1="196" y1={pin.y - 1} x2="340" y2={pin.y - 1} stroke="#FF6326" strokeWidth="1.6" />
          {/* Resistor */}
          <rect x="340" y={pin.y - 9} width="84" height="16" rx="2" className="fill-elevated stroke-border" />
          <text x="352" y={pin.y + 3} className="fill-accent-text text-[10px] font-mono">220Ω–330Ω</text>
          <line x1="424" y1={pin.y - 1} x2="540" y2={pin.y - 1} stroke="#FF6326" strokeWidth="1.6" />
        </g>
      ))}

      {/* Discrete LEDs */}
      <rect x="540" y="78" width="150" height="24" rx="4" className="fill-background stroke-border" />
      <text x="552" y="94" className="fill-foreground text-[11px] font-mono">LED 1 Anode (+) → GND</text>

      <rect x="540" y="110" width="150" height="24" rx="4" className="fill-background stroke-border" />
      <text x="552" y="126" className="fill-foreground text-[11px] font-mono">LED 2 Anode (+) → GND</text>

      {/* Common RGB Module */}
      <rect x="540" y="142" width="256" height="90" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="556" y="164" className="fill-foreground text-[12px] font-semibold">RGB LED (Common Cathode / Anode)</text>
      <text x="556" y="185" className="fill-secondary text-[10px] font-mono">R → GPIO 27 | G → GPIO 32 | B → GPIO 13</text>
      <text x="556" y="203" className="fill-secondary text-[10px] font-mono">Common Cathode pin → ESP32 GND</text>
      <text x="556" y="219" className="fill-secondary text-[10px] font-mono">Common Anode pin   → ESP32 3.3V</text>
    </svg>
  );
}

function MqttTopicsSvg() {
  return (
    <svg
      viewBox="0 0 820 210"
      className="mx-auto h-auto w-full min-w-[560px] max-w-[820px]"
      role="img"
      aria-label="FLUX MQTT Protocol v1 five-topic namespace under flux/v1/devices/{device_id}"
    >
      <rect x="20" y="20" width="220" height="170" rx="6" className="fill-background stroke-border" strokeWidth="1.5" />
      <text x="38" y="48" className="fill-foreground text-[13px] font-semibold">Device Identity</text>
      <text x="38" y="70" className="fill-secondary text-[11px] font-mono">UUID: device_id</text>
      <text x="38" y="90" className="fill-secondary text-[11px] font-mono">User: flux_dev_...</text>
      <text x="38" y="112" className="fill-accent-text text-[10px] font-mono">Locked by EMQX ACL</text>
      <text x="38" y="132" className="fill-secondary text-[10px]">Wildcard # is rejected</text>
      <text x="38" y="148" className="fill-secondary text-[10px]">with MQTT code 135.</text>

      {[
        { topic: "flux/v1/devices/{device_id}/telemetry", dir: "PUB → Cloud", y: 36 },
        { topic: "flux/v1/devices/{device_id}/status", dir: "PUB + LWT", y: 72 },
        { topic: "flux/v1/devices/{device_id}/commands", dir: "SUB ← Cloud", y: 108 },
        { topic: "flux/v1/devices/{device_id}/ack", dir: "PUB → Cloud", y: 144 },
        { topic: "flux/v1/devices/{device_id}/logs", dir: "PUB → Console", y: 180 },
      ].map((t) => (
        <g key={t.topic}>
          <line x1="240" y1={t.y - 4} x2="318" y2={t.y - 4} stroke="#FF6326" strokeWidth="1.5" />
          <rect x="320" y={t.y - 16} width="478" height="24" rx="4" className="fill-elevated stroke-border" />
          <text x="332" y={t.y} className="fill-foreground text-[11px] font-mono">{t.topic}</text>
          <text x="698" y={t.y} className="fill-accent-text text-[10px] font-mono">{t.dir}</text>
        </g>
      ))}
    </svg>
  );
}
