"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { DOCS_CATEGORIES, getArticlesForCategory } from "@/lib/docs";
import type { DocsArticle, DocsCategorySlug } from "@/lib/docs/types";
import { DocsSearchDialog } from "./docs-search-dialog";

interface DocsShellProps {
  activeCategory?: DocsCategorySlug;
  activeSlug?: string;
  breadcrumbs: { label: string; href?: string }[];
  headings?: { id: string; text: string; level: 2 | 3 }[];
  prevArticle?: DocsArticle | null;
  nextArticle?: DocsArticle | null;
  children: React.ReactNode;
}

export function DocsShell({
  activeCategory,
  activeSlug,
  breadcrumbs,
  headings = [],
  prevArticle = null,
  nextArticle = null,
  children,
}: DocsShellProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [expandedCat, setExpandedCat] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (activeCategory) {
      initial[activeCategory] = true;
    } else {
      initial["getting-started"] = true;
      initial["tutorials"] = true;
      initial["security-and-secrets"] = true;
    }
    return initial;
  });

  useEffect(() => {
    if (activeCategory) {
      setExpandedCat((prev) => ({ ...prev, [activeCategory]: true }));
    }
  }, [activeCategory]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function toggleCategory(slug: string) {
    setExpandedCat((prev) => ({ ...prev, [slug]: !prev[slug] }));
  }

  function renderNavTree(onNavigate?: () => void) {
    return (
      <nav aria-label="Documentation sections" className="space-y-1.5">
        <Link
          href="/docs"
          onClick={onNavigate}
          className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
            !activeCategory
              ? "bg-elevated text-accent-text"
              : "text-secondary hover:bg-elevated/60 hover:text-foreground"
          }`}
        >
          <span>Overview</span>
        </Link>
        {DOCS_CATEGORIES.map((cat) => {
          const articles = getArticlesForCategory(cat.slug);
          const isCurrentCat = activeCategory === cat.slug;
          const isExpanded = Boolean(expandedCat[cat.slug]);
          return (
            <div key={cat.slug} className="space-y-0.5">
              <div className="flex items-center justify-between rounded-md pr-1 hover:bg-elevated/40">
                <Link
                  href={`/docs/${cat.slug}`}
                  onClick={onNavigate}
                  className={`flex-1 truncate rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                    isCurrentCat ? "text-foreground" : "text-secondary hover:text-foreground"
                  }`}
                >
                  {cat.title}
                </Link>
                <button
                  type="button"
                  onClick={() => toggleCategory(cat.slug)}
                  aria-expanded={isExpanded}
                  aria-label={`Toggle ${cat.title} articles`}
                  className="rounded p-1 text-muted hover:text-foreground"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              {isExpanded && (
                <ul className="ml-2.5 space-y-0.5 border-l border-border/80 pl-2.5">
                  {articles.map((art) => {
                    const isCurrentArt = isCurrentCat && activeSlug === art.slug;
                    return (
                      <li key={art.slug}>
                        <Link
                          href={`/docs/${art.category}/${art.slug}`}
                          onClick={onNavigate}
                          className={`block truncate rounded px-2 py-1 text-[13px] transition-colors ${
                            isCurrentArt
                              ? "bg-elevated font-medium text-accent-text"
                              : "text-secondary hover:text-foreground"
                          }`}
                        >
                          {art.title}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      {/* Top Documentation Bar */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen((p) => !p)}
              aria-expanded={mobileNavOpen}
              aria-label="Toggle documentation navigation"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-foreground lg:hidden"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-2 rounded-md py-1"
              aria-label="FLUX Home"
            >
              <BrandLogo variant="horizontal" size="sm" />
            </Link>
            <span className="hidden text-border sm:inline">/</span>
            <Link
              href="/docs"
              className="hidden font-mono text-xs uppercase tracking-wider text-secondary hover:text-foreground sm:inline"
            >
              Docs
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search documentation"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-surface px-2.5 text-xs text-secondary transition-colors hover:border-brand/50 hover:text-foreground sm:w-56 sm:justify-between sm:px-3"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Search docs...</span>
              </span>
              <kbd className="hidden rounded border border-border bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-secondary hover:text-foreground lg:inline-flex"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <ThemeToggle />

            <Link
              href="/app/projects"
              className={`${buttonVariants({ variant: "primary", size: "sm" })} hidden sm:inline-flex`}
            >
              Workspace
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 top-14 z-30 overflow-y-auto border-t border-border bg-background p-4 lg:hidden"
          role="dialog"
          aria-label="Documentation menu"
        >
          {renderNavTree(() => setMobileNavOpen(false))}
        </div>
      )}

      {/* Main 3-Column Documentation Layout */}
      <div className="mx-auto flex max-w-[1440px] px-4 sm:px-6">
        <main className="min-w-0 flex-1 py-6 lg:order-2 lg:px-10 lg:py-8">
          {/* Breadcrumbs */}
          <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />}
                {crumb.href ? (
                  <Link href={crumb.href} className="hover:text-foreground">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="text-foreground">{crumb.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>

          <div className="min-w-0 w-full max-w-3xl break-words">{children}</div>

          {/* Previous / Next Navigation */}
          {(prevArticle || nextArticle) && (
            <nav
              aria-label="Article pagination"
              className="mt-12 grid max-w-3xl grid-cols-1 gap-3 border-t border-border pt-6 sm:grid-cols-2"
            >
              {prevArticle ? (
                <Link
                  href={`/docs/${prevArticle.category}/${prevArticle.slug}`}
                  className="group flex flex-col rounded-lg border border-border bg-surface p-3.5 transition-colors hover:border-brand/50"
                >
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-muted">
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Previous
                  </span>
                  <span className="mt-1 text-sm font-medium text-foreground group-hover:text-accent-text">
                    {prevArticle.title}
                  </span>
                </Link>
              ) : (
                <div />
              )}
              {nextArticle ? (
                <Link
                  href={`/docs/${nextArticle.category}/${nextArticle.slug}`}
                  className="group flex flex-col items-end rounded-lg border border-border bg-surface p-3.5 text-right transition-colors hover:border-brand/50"
                >
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-muted">
                    Next
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="mt-1 text-sm font-medium text-foreground group-hover:text-accent-text">
                    {nextArticle.title}
                  </span>
                </Link>
              ) : (
                <div />
              )}
            </nav>
          )}
        </main>

        {!sidebarCollapsed && (
          <aside className="hidden w-68 shrink-0 border-r border-border py-6 pr-4 lg:order-1 lg:block">
            <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-1">
              {renderNavTree()}
            </div>
          </aside>
        )}

        {/* Right Table of Contents */}
        {headings.length > 0 && (
          <aside className="hidden w-60 shrink-0 py-8 pl-4 xl:order-3 xl:block">
            <div className="sticky top-20">
              <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-muted">
                On this page
              </p>
              <ul className="mt-3 space-y-2 border-l border-border pl-3 text-xs">
                {headings.map((h) => (
                  <li key={h.id} className={h.level === 3 ? "pl-3" : ""}>
                    <a
                      href={`#${h.id}`}
                      className="block leading-5 text-secondary transition-colors hover:text-accent-text"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>

      <DocsSearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
