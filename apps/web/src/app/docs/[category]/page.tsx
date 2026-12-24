import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { DocStatusBadge } from "@/components/docs/doc-renderer";
import { DocsShell } from "@/components/docs/docs-shell";
import { DOCS_CATEGORIES, getArticlesForCategory, getCategoryMeta } from "@/lib/docs";

export function generateStaticParams() {
  return DOCS_CATEGORIES.map((c) => ({ category: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const meta = getCategoryMeta(category);
  if (!meta) return { title: "Documentation" };
  return {
    title: `${meta.title} Docs`,
    description: meta.description,
  };
}

export default async function DocsCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const meta = getCategoryMeta(category);
  if (!meta) notFound();

  const articles = getArticlesForCategory(meta.slug);

  return (
    <DocsShell
      activeCategory={meta.slug}
      breadcrumbs={[{ label: "Docs", href: "/docs" }, { label: meta.title }]}
    >
      <header className="border-b border-border pb-6">
        <p className="font-mono text-xs uppercase tracking-wider text-accent-text">
          Documentation Section
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground">
          {meta.title}
        </h1>
        <p className="mt-2 text-base text-secondary">{meta.description}</p>
      </header>

      <div className="mt-6 grid grid-cols-1 gap-3">
        {articles.map((article) => (
          <Link
            key={article.slug}
            href={`/docs/${article.category}/${article.slug}`}
            className="group flex items-start justify-between gap-4 rounded-lg border border-border bg-surface p-4 transition-colors hover:border-brand/50"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-foreground group-hover:text-accent-text">
                  {article.title}
                </h2>
                <DocStatusBadge status={article.status} />
              </div>
              <p className="mt-1 text-sm text-secondary">{article.description}</p>
            </div>
            <ArrowRight
              className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text"
              aria-hidden="true"
            />
          </Link>
        ))}
      </div>
    </DocsShell>
  );
}
