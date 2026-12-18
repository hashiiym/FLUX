"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  Cpu,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Terminal,
  X,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface WorkspaceShellProps {
  displayName: string;
  email: string;
  children: React.ReactNode;
}

const ACTIVE_NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/app/projects", label: "Projects", icon: FolderKanban, exact: false },
  { href: "/app/settings", label: "Settings", icon: Settings, exact: false },
];

const UPCOMING_NAV = [
  { label: "Devices", icon: Cpu, phase: "Ph 02" },
  { label: "Dashboards", icon: Activity, phase: "Ph 03" },
  { label: "Console", icon: Terminal, phase: "Ph 05" },
];

const SIDEBAR_STORAGE_KEY = "flux-sidebar-collapsed";

export function WorkspaceShell({ displayName, email, children }: WorkspaceShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true");
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }

  function isActive(href: string, exact: boolean) {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const sidebarNavContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-6">
        <div
          className={cn(
            "flex h-14 items-center border-b border-border px-3",
            !isMobile && collapsed ? "justify-center" : "justify-between"
          )}
        >
          <Link href="/app" aria-label="FLUX Workspace Overview" className="inline-flex items-center">
            {!isMobile && collapsed ? (
              <BrandLogo variant="symbol" size="sm" />
            ) : (
              <BrandLogo variant="horizontal" size="sm" />
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation drawer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-secondary hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden h-8 w-8 items-center justify-center rounded-md text-secondary hover:bg-elevated hover:text-foreground md:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        <nav className="space-y-1 px-2.5" aria-label="Workspace">
          {ACTIVE_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={!isMobile && collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors duration-150",
                  active
                    ? "bg-elevated font-medium text-foreground"
                    : "text-secondary hover:bg-elevated/60 hover:text-foreground",
                  !isMobile && collapsed && "justify-center px-2"
                )}
              >
                <Icon
                  className={cn("h-4 w-4 shrink-0", active && "text-brand")}
                  aria-hidden="true"
                />
                {(isMobile || !collapsed) && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="px-2.5">
          {(isMobile || !collapsed) && (
            <p className="mb-2 px-2.5 font-mono text-[10px] uppercase tracking-wider text-muted">
              Upcoming Modules
            </p>
          )}
          <div className="space-y-1">
            {UPCOMING_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  aria-disabled="true"
                  title={`${item.label} (${item.phase} — Upcoming)`}
                  className={cn(
                    "flex cursor-not-allowed items-center justify-between rounded-md px-2.5 py-2 text-sm text-muted opacity-70",
                    !isMobile && collapsed && "justify-center px-2"
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {(isMobile || !collapsed) && <span>{item.label}</span>}
                  </span>
                  {(isMobile || !collapsed) && (
                    <span className="font-mono text-[10px] uppercase">{item.phase}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-2 border-t border-border p-2.5">
        <Link
          href="/docs"
          title={!isMobile && collapsed ? "Docs" : undefined}
          className={cn(
            "flex items-center gap-3 rounded-md px-2.5 py-2 text-sm text-secondary hover:bg-elevated hover:text-foreground",
            !isMobile && collapsed && "justify-center px-2"
          )}
        >
          <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
          {(isMobile || !collapsed) && <span>Docs</span>}
        </Link>

        <form action={logoutAction}>
          <button
            type="submit"
            title={!isMobile && collapsed ? "Sign out" : undefined}
            className={cn(
              "flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm text-secondary transition-colors hover:bg-elevated hover:text-foreground",
              !isMobile && collapsed && "justify-center px-2"
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {(isMobile || !collapsed) && <span>Sign out</span>}
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-border bg-surface transition-[width] duration-150 md:block",
          collapsed ? "w-16" : "w-60"
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarNavContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Workspace navigation">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-border bg-surface">
            {sidebarNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation drawer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-foreground md:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2">
              <Badge variant="brand">Phase 01</Badge>
              <span className="hidden font-mono text-xs text-secondary sm:inline">
                Multi-Tenant Workspace
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-medium text-foreground">{displayName}</p>
              <p className="font-mono text-[11px] text-muted">{email}</p>
            </div>
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
