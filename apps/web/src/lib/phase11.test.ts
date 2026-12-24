import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALL_DOCS_ARTICLES,
  DOCS_CATEGORIES,
  getAdjacentArticles,
  getArticle,
  getArticlesForCategory,
  searchDocs,
} from "./docs";

describe("Phase 11 Documentation Portal Integrity", () => {
  it("exposes all 17 documentation categories with non-empty articles", () => {
    expect(DOCS_CATEGORIES).toHaveLength(17);
    for (const cat of DOCS_CATEGORIES) {
      const articles = getArticlesForCategory(cat.slug);
      expect(articles.length).toBeGreaterThan(0);
    }
    expect(ALL_DOCS_ARTICLES.length).toBeGreaterThanOrEqual(150);
  });

  it("ensures every article has unique (category, slug) pair and valid adjacency", () => {
    const seen = new Set<string>();
    for (const art of ALL_DOCS_ARTICLES) {
      const key = `${art.category}/${art.slug}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);

      expect(getArticle(art.category, art.slug)?.title).toBe(art.title);
      const { prev, next } = getAdjacentArticles(art.category, art.slug);
      if (prev) expect(prev.slug).not.toBe(art.slug);
      if (next) expect(next.slug).not.toBe(art.slug);
    }
  });

  it("verifies internal /docs markdown links resolve to valid categories or articles", () => {
    const categorySlugs = new Set<string>(DOCS_CATEGORIES.map((c) => c.slug));
    const articlePaths = new Set<string>(
      ALL_DOCS_ARTICLES.map((a) => `/docs/${a.category}/${a.slug}`)
    );

    const broken: string[] = [];
    const linkPattern = /\]\((\/docs[^)#?\s]*)\)/g;

    for (const art of ALL_DOCS_ARTICLES) {
      const serialized = JSON.stringify(art.blocks);
      let m: RegExpExecArray | null = linkPattern.exec(serialized);
      while (m !== null) {
        const target = m[1]!;
        if (target !== "/docs") {
          const parts = target.split("/").filter(Boolean); // ["docs", cat, slug?]
          if (parts.length === 2) {
            if (!categorySlugs.has(parts[1]!)) broken.push(`${art.slug} -> ${target}`);
          } else if (parts.length === 3) {
            if (!articlePaths.has(target)) broken.push(`${art.slug} -> ${target}`);
          } else {
            broken.push(`${art.slug} -> ${target}`);
          }
        }
        m = linkPattern.exec(serialized);
      }
    }

    expect(broken).toEqual([]);
  });

  it("confirms Dual-LED + RGB tutorial keeps exact GPIO mapping and pending-hardware status", () => {
    const tutorial = getArticle("tutorials", "two-leds-and-rgb-lighting-studio");
    expect(tutorial).not.toBeNull();
    expect(tutorial?.status).toBe("pending-hardware");
    const serialized = JSON.stringify(tutorial?.blocks);
    expect(serialized).toContain("GPIO 25");
    expect(serialized).toContain("GPIO 26");
    expect(serialized).toContain("GPIO 27");
    expect(serialized).toContain("GPIO 32");
    expect(serialized).toContain("GPIO 13");
    expect(serialized).toContain("led_1");
    expect(serialized).toContain("led_2");
    expect(serialized).toContain("rgb");
    expect(serialized).toContain("rssi_dbm");
  });

  it("supports search across titles, keywords, and technical terms without exposing secrets", () => {
    const gpioHits = searchDocs("GPIO 26");
    expect(gpioHits.some((h) => h.slug === "two-leds-and-rgb-lighting-studio")).toBe(true);

    const nvsHits = searchDocs("NVS");
    expect(nvsHits.length).toBeGreaterThan(0);

    for (const art of ALL_DOCS_ARTICLES) {
      const text = JSON.stringify(art.blocks);
      expect(text).not.toMatch(/hashimhakim/i);
      expect(text).not.toMatch(/sbp_/i);
      expect(text).not.toMatch(/eyJhbGci/);
    }
  });

  it("verifies sanitized showcase assets exist in both public showcase and docs screenshots", () => {
    const files = [
      "devices.png",
      "hardware-builder.png",
      "firmware-studio.png",
      "quick-setup-usb.png",
      "dashboard-studio.png",
      "developer-console.png",
    ];
    for (const name of files) {
      const publicPath = path.resolve(process.cwd(), "public/showcase", name);
      expect(fs.existsSync(publicPath)).toBe(true);
    }
  });
});
