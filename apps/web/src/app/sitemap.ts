import type { MetadataRoute } from "next";
import { ALL_DOCS_ARTICLES, DOCS_CATEGORIES } from "@/lib/docs";

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fluxiot.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${BASE_URL}/`, changeFrequency: "weekly", priority: 1.0 },
    { url: `${BASE_URL}/docs`, changeFrequency: "weekly", priority: 0.9 },
  ];

  const categoryPages: MetadataRoute.Sitemap = DOCS_CATEGORIES.map((cat) => ({
    url: `${BASE_URL}/docs/${cat.slug}`,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const articlePages: MetadataRoute.Sitemap = ALL_DOCS_ARTICLES.map((art) => ({
    url: `${BASE_URL}/docs/${art.category}/${art.slug}`,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  return [...staticPages, ...categoryPages, ...articlePages];
}
