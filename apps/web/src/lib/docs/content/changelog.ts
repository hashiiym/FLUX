import type { DocsArticle } from "../types";

export const CHANGELOG_ARTICLES: DocsArticle[] = [
  {
    category: "changelog",
    slug: "release-notes",
    title: "Product Changelog",
    description: "Public milestone history across FLUX Cloud, Hardware Builder, Dashboard Studio, and FluxClient.",
    status: "production",
    keywords: ["changelog", "releases", "milestones"],
    blocks: [
      { type: "heading", level: 2, text: "Documentation Portal & Developer Showcase", id: "v0-11" },
      {
        type: "list",
        items: [
          "Launched structured, searchable (`Ctrl/Cmd + K`) multi-page `/docs` developer documentation portal with light/dark theme and 360px mobile navigation.",
          "Published complete **Security & Secrets** guides, 21-widget reference, **FluxClient 0.1.0** C++ API reference, 18 troubleshooting playbooks, and 6 end-to-end project tutorials.",
          "Added contextual help links across Devices, Hardware Builder, Firmware Studio, Dashboard Studio, Automations, and Developer Console.",
        ],
      },
      { type: "heading", level: 2, text: "Cloud Firmware Studio & Visual Hardware Builder (Development Preview)", id: "v0-10" },
      {
        type: "list",
        items: [
          "Replaced local companion workflows with isolated cloud Arduino compilation (`@vercel/sandbox`) using `networkPolicy: \"deny-all\"` and pre-compile secret scanning.",
          "Introduced **Visual Hardware Builder** with `2-Relay + Bench LED` (`GPIO 26, 27, 25`) and `4-Relay` presets, pre-latched relay startup, flash/input-only GPIO checks, and auto-generated USB-NVS sketches.",
          "Preserved dual-LED + RGB PWM reference firmware (`GPIO 25, 26, 27, 32, 13`) and added explicit Requested vs. Confirmed ACK indicators in Dashboard Studio.",
        ],
      },
      { type: "heading", level: 2, text: "Workspace Redesign, Studio Widgets & Device Templates", id: "v0-9" },
      {
        type: "list",
        items: [
          "Reorganized navigation into a collapsible contextual sidebar with project switching, 21 Studio widgets (incl. RGB Color Control and Joystick), reusable templates, and installable PWA support.",
        ],
      },
      { type: "heading", level: 2, text: "Guided USB Onboarding & Core Platform Milestones", id: "v0-1-v0-8" },
      {
        type: "list",
        items: [
          "**FluxClient 0.1.0:** Released open-source MIT ESP32 Arduino SDK with mandatory TLS CA trust and command deduplication/expiry.",
          "**Browser USB Flashing:** Integrated `esptool-js` Web Serial flashing + local NVS provisioning for ESP32-WROOM.",
          "**Foundation:** Delivered Supabase SSR invite-only Auth, PostgreSQL RLS multi-tenancy, EMQX MQTTS v1 ingestion, historical CSV export, Developer Console, Virtual Simulator, and automation threshold alerts.",
        ],
      },
    ],
  },
];
