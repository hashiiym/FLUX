import { AUTOMATIONS_ARTICLES } from "./content/automations";
import { CHANGELOG_ARTICLES } from "./content/changelog";
import { DASHBOARD_STUDIO_ARTICLES } from "./content/dashboard-studio";
import { DATASTREAMS_ARTICLES } from "./content/datastreams";
import { DEVELOPER_REFERENCE_ARTICLES } from "./content/developer-reference";
import { DEVICES_ARTICLES } from "./content/devices";
import { EXPLORER_CONSOLE_ARTICLES } from "./content/explorer-and-console";
import { FIRMWARE_STUDIO_ARTICLES } from "./content/firmware-studio";
import { FLUXCLIENT_SDK_ARTICLES } from "./content/fluxclient-sdk";
import { GETTING_STARTED_ARTICLES } from "./content/getting-started";
import { HARDWARE_BUILDER_ARTICLES } from "./content/hardware-builder";
import { PLATFORM_LIMITS_ARTICLES } from "./content/platform-limits";
import { SECURITY_SECRETS_ARTICLES } from "./content/security-and-secrets";
import { TEMPLATES_SIMULATOR_ARTICLES } from "./content/templates-and-simulator";
import { TROUBLESHOOTING_ARTICLES } from "./content/troubleshooting";
import { TUTORIAL_ARTICLES } from "./content/tutorials";
import { WIDGET_ARTICLES } from "./content/widgets";
import type { DocsArticle, DocsCategoryMeta, DocsCategorySlug, DocsSearchResult } from "./types";

export const DOCS_CATEGORIES: DocsCategoryMeta[] = [
  { slug: "getting-started", title: "Getting Started", description: "First workspace steps from signup to your first ESP32 reading.", order: 1 },
  { slug: "devices", title: "Devices", description: "Registration, EMQX authorization, connectivity states, and credential rotation.", order: 2 },
  { slug: "datastreams", title: "Datastreams", description: "Typed telemetry and command channels, bounds, and widget compatibility.", order: 3 },
  { slug: "hardware-builder", title: "Hardware Builder", description: "Visual GPIO mapping, reserved pin guards, and auto-generated firmware.", order: 4 },
  { slug: "firmware-studio", title: "Firmware Studio", description: "Quick Setup, Code Studio cloud builds, Web Serial flash, and USB Monitor.", order: 5 },
  { slug: "security-and-secrets", title: "Security & Secrets", description: "Credential-free cloud builds, local USB NVS storage, and TLS Root CA trust.", order: 6 },
  { slug: "dashboard-studio", title: "Dashboard Studio", description: "Layouts, bindings, icons, and Requested vs. Confirmed ACK states.", order: 7 },
  { slug: "widgets", title: "Widget Reference", description: "Specifications and limits for all 21 implemented Dashboard widgets.", order: 8 },
  { slug: "automations", title: "Automations & Alerts", description: "Thresholds, hysteresis, notifications, schedules, and hardware safety.", order: 9 },
  { slug: "templates-and-simulator", title: "Templates & Simulator", description: "Reusable device templates and hardware-free virtual device simulation.", order: 10 },
  { slug: "explorer-and-console", title: "Data Explorer & Console", description: "Historical queries, CSV export, live events, and command debugging.", order: 11 },
  { slug: "fluxclient-sdk", title: "FluxClient SDK", description: "MIT-licensed ESP32 Arduino C++ library reference (v0.1.0).", order: 12 },
  { slug: "tutorials", title: "Project Tutorials", description: "Six practical step-by-step builds with wiring and troubleshooting.", order: 13 },
  { slug: "troubleshooting", title: "Troubleshooting", description: "Diagnostic playbooks for COM ports, TLS, cloud limits, and ACKs.", order: 14 },
  { slug: "platform-limits", title: "Platform Limits", description: "Hardware support, browser Web Serial requirements, and free-tier quotas.", order: 15 },
  { slug: "developer-reference", title: "Developer & Admin Reference", description: "Architecture, MQTT Protocol v1, REST API, webhooks, RLS, and self-hosting.", order: 16 },
  { slug: "changelog", title: "Changelog", description: "Public platform milestones and verified availability status.", order: 17 },
];

export const ALL_DOCS_ARTICLES: DocsArticle[] = [
  ...GETTING_STARTED_ARTICLES,
  ...DEVICES_ARTICLES,
  ...DATASTREAMS_ARTICLES,
  ...HARDWARE_BUILDER_ARTICLES,
  ...FIRMWARE_STUDIO_ARTICLES,
  ...SECURITY_SECRETS_ARTICLES,
  ...DASHBOARD_STUDIO_ARTICLES,
  ...WIDGET_ARTICLES,
  ...AUTOMATIONS_ARTICLES,
  ...TEMPLATES_SIMULATOR_ARTICLES,
  ...EXPLORER_CONSOLE_ARTICLES,
  ...FLUXCLIENT_SDK_ARTICLES,
  ...TUTORIAL_ARTICLES,
  ...TROUBLESHOOTING_ARTICLES,
  ...PLATFORM_LIMITS_ARTICLES,
  ...DEVELOPER_REFERENCE_ARTICLES,
  ...CHANGELOG_ARTICLES,
];

const categoryMap = new Map<DocsCategorySlug, DocsCategoryMeta>(
  DOCS_CATEGORIES.map((c) => [c.slug, c])
);

export function getCategoryMeta(slug: string): DocsCategoryMeta | null {
  return categoryMap.get(slug as DocsCategorySlug) ?? null;
}

export function getArticlesForCategory(category: DocsCategorySlug): DocsArticle[] {
  return ALL_DOCS_ARTICLES.filter((a) => a.category === category);
}

export function getArticle(category: string, slug: string): DocsArticle | null {
  return ALL_DOCS_ARTICLES.find((a) => a.category === category && a.slug === slug) ?? null;
}

export function getAdjacentArticles(
  category: string,
  slug: string
): { prev: DocsArticle | null; next: DocsArticle | null } {
  const idx = ALL_DOCS_ARTICLES.findIndex((a) => a.category === category && a.slug === slug);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? ALL_DOCS_ARTICLES[idx - 1]! : null,
    next: idx < ALL_DOCS_ARTICLES.length - 1 ? ALL_DOCS_ARTICLES[idx + 1]! : null,
  };
}

export function extractArticleHeadings(
  article: DocsArticle
): { id: string; text: string; level: 2 | 3 }[] {
  const headings: { id: string; text: string; level: 2 | 3 }[] = [];
  for (const b of article.blocks) {
    if (b.type === "heading") {
      headings.push({ id: b.id, text: b.text, level: b.level });
    }
  }
  return headings;
}

function getArticlePlainText(article: DocsArticle): string {
  const chunks: string[] = [
    article.title,
    article.description,
    ...(article.keywords ?? []),
  ];
  for (const b of article.blocks) {
    if (b.type === "heading" || b.type === "paragraph") chunks.push(b.text);
    else if (b.type === "list") chunks.push(...b.items);
    else if (b.type === "callout") chunks.push(b.title, b.body);
    else if (b.type === "steps") {
      for (const s of b.steps) chunks.push(s.title, s.detail);
    } else if (b.type === "table") {
      for (const row of b.rows) chunks.push(...row);
    }
  }
  return chunks.join(" ");
}

export function searchDocs(query: string, limit = 16): DocsSearchResult[] {
  const clean = query.trim().toLowerCase();
  if (!clean) {
    return ALL_DOCS_ARTICLES.slice(0, limit).map((a) => ({
      category: a.category,
      categoryTitle: getCategoryMeta(a.category)?.title ?? a.category,
      slug: a.slug,
      title: a.title,
      description: a.description,
      snippet: a.description,
    }));
  }

  const terms = clean.split(/\s+/).filter(Boolean);
  const scored: { score: number; article: DocsArticle; snippet: string }[] = [];

  for (const a of ALL_DOCS_ARTICLES) {
    const titleLower = a.title.toLowerCase();
    const descLower = a.description.toLowerCase();
    const kwLower = (a.keywords ?? []).join(" ").toLowerCase();
    const bodyText = getArticlePlainText(a);
    const bodyLower = bodyText.toLowerCase();

    let matchesAll = true;
    let score = 0;

    for (const term of terms) {
      if (!bodyLower.includes(term)) {
        matchesAll = false;
        break;
      }
      if (titleLower.includes(term)) score += 10;
      if (kwLower.includes(term)) score += 5;
      if (descLower.includes(term)) score += 3;
      score += 1;
    }

    if (matchesAll) {
      scored.push({
        score,
        article: a,
        snippet: a.description,
      });
    }
  }

  scored.sort((x, y) => y.score - x.score);
  return scored.slice(0, limit).map(({ article, snippet }) => ({
    category: article.category,
    categoryTitle: getCategoryMeta(article.category)?.title ?? article.category,
    slug: article.slug,
    title: article.title,
    description: article.description,
    snippet,
  }));
}
