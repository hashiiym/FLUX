import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocBlockRenderer, DocStatusBadge } from "@/components/docs/doc-renderer";
import { DocsShell } from "@/components/docs/docs-shell";
import {
  ALL_DOCS_ARTICLES,
  extractArticleHeadings,
  getAdjacentArticles,
  getArticle,
  getCategoryMeta,
} from "@/lib/docs";

export function generateStaticParams() {
  return ALL_DOCS_ARTICLES.map((a) => ({
    category: a.category,
    slug: a.slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; slug: string }>;
}): Promise<Metadata> {
  const { category, slug } = await params;
  const article = getArticle(category, slug);
  const catMeta = getCategoryMeta(category);
  if (!article || !catMeta) return { title: "Documentation" };
  return {
    title: `${article.title} — ${catMeta.title}`,
    description: article.description,
  };
}

export default async function DocsArticlePage({
  params,
}: {
  params: Promise<{ category: string; slug: string }>;
}) {
  const { category, slug } = await params;
  const article = getArticle(category, slug);
  const catMeta = getCategoryMeta(category);
  if (!article || !catMeta) notFound();

  const headings = extractArticleHeadings(article);
  const { prev, next } = getAdjacentArticles(article.category, article.slug);

  return (
    <DocsShell
      activeCategory={article.category}
      activeSlug={article.slug}
      breadcrumbs={[
        { label: "Docs", href: "/docs" },
        { label: catMeta.title, href: `/docs/${catMeta.slug}` },
        { label: article.title },
      ]}
      headings={headings}
      prevArticle={prev}
      nextArticle={next}
    >
      <article>
        <header className="border-b border-border pb-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-xs uppercase tracking-wider text-accent-text">
              {catMeta.title}
            </span>
            <DocStatusBadge status={article.status} />
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            {article.title}
          </h1>
          <p className="mt-3 text-base leading-7 text-secondary">{article.description}</p>
        </header>

        <div className="mt-6">
          <DocBlockRenderer blocks={article.blocks} />
        </div>
      </article>
    </DocsShell>
  );
}
