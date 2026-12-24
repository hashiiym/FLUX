export type VerificationBadgeKind =
  | "production"
  | "preview"
  | "hardware-verified"
  | "pending-hardware"
  | "planned";

export type DocsCategorySlug =
  | "getting-started"
  | "devices"
  | "datastreams"
  | "hardware-builder"
  | "firmware-studio"
  | "security-and-secrets"
  | "dashboard-studio"
  | "widgets"
  | "automations"
  | "templates-and-simulator"
  | "explorer-and-console"
  | "fluxclient-sdk"
  | "tutorials"
  | "troubleshooting"
  | "platform-limits"
  | "developer-reference"
  | "changelog";

export type DocsBlock =
  | { type: "heading"; level: 2 | 3; text: string; id: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered?: boolean; items: string[] }
  | { type: "callout"; variant: "info" | "warning" | "tip" | "security"; title: string; body: string }
  | { type: "code"; language: "cpp" | "ts" | "bash" | "json" | "sql" | "text"; filename?: string; code: string }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "diagram"; kind: "architecture" | "cloud-vs-usb-secrets" | "dual-led-rgb-wiring" | "mqtt-topics"; caption: string }
  | { type: "steps"; steps: { title: string; detail: string }[] };

export interface DocsArticle {
  category: DocsCategorySlug;
  slug: string;
  title: string;
  description: string;
  status?: VerificationBadgeKind;
  keywords?: string[];
  blocks: DocsBlock[];
}

export interface DocsCategoryMeta {
  slug: DocsCategorySlug;
  title: string;
  description: string;
  order: number;
}

export interface DocsSearchResult {
  category: DocsCategorySlug;
  categoryTitle: string;
  slug: string;
  title: string;
  description: string;
  snippet: string;
}
