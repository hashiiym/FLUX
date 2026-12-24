"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Code2,
  Cpu,
  FolderKanban,
  GitBranch,
  History,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sliders,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { AlertBellMenu } from "@/components/workspace/alert-bell-menu";
import { cn } from "@/lib/utils";

export interface SidebarProjectSummary {
  id: string;
  name: string;
  status: string;
}

interface WorkspaceShellProps {
  displayName: string;
  email: string;
  projects: SidebarProjectSummary[];
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = "flux-sidebar-collapsed";
const ACTIVE_PROJECT_STORAGE_KEY = "flux-active-project-id";

export function WorkspaceShell({
  displayName,
  email,
  projects,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [storedProjectId, setStoredProjectId] = useState<string>("");

  const routeMatch = pathname.match(/^\/app\/projects\/([0-9a-fA-F-]{36})(?:\/(.*))?$/);
  const urlProjectId = routeMatch?.[1] ?? "";
  const urlSubpath = routeMatch?.[2] ? `/${routeMatch[2].split("/")[0]}` : "";

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true");
      const savedPid = window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
      if (savedPid) setStoredProjectId(savedPid);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!urlProjectId) return;
    setStoredProjectId(urlProjectId);
    try {
      window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, urlProjectId);
    } catch {
      // Ignore
    }
  }, [urlProjectId]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const activeProject = useMemo(() => {
    if (urlProjectId) {
      return projects.find((p) => p.id === urlProjectId) ?? null;
    }
    if (storedProjectId) {
      const found = projects.find((p) => p.id === storedProjectId);
      if (found) return found;
    }
    return projects.find((p) => p.status === "active") ?? projects[0] ?? null;
  }, [projects, storedProjectId, urlProjectId]);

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

  function handleSwitchProject(nextProjectId: string) {
    if (!nextProjectId) return;
    setStoredProjectId(nextProjectId);
    try {
      window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, nextProjectId);
    } catch {
      // Ignore
    }
    const targetSub =
      urlSubpath &&
      [
        "/devices",
        "/hardware",
        "/datastreams",
        "/dashboards",
        "/automations",
        "/firmware",
        "/templates",
        "/telemetry",
        "/console",
      ].includes(urlSubpath)
        ? urlSubpath
        : "";
    router.push(`/app/projects/${nextProjectId}${targetSub}`);
  }

  function isActive(href: string, exact: boolean) {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const workspaceItems = [
    { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/app/projects", label: "Projects", icon: FolderKanban, exact: true },
  ];

  const baseProj = activeProject ? `/app/projects/${activeProject.id}` : "";
  const activeProjectItems = activeProject
    ? [
        { href: baseProj, label: "Overview", icon: LayoutDashboard, exact: true },
        { href: `${baseProj}/devices`, label: "Devices", icon: Cpu, exact: false },
        { href: `${baseProj}/hardware`, label: "Hardware", icon: Sliders, exact: false },
        { href: `${baseProj}/datastreams`, label: "Datastreams", icon: GitBranch, exact: false },
        { href: `${baseProj}/dashboards`, label: "Dashboards", icon: LayoutGrid, exact: false },
        { href: `${baseProj}/automations`, label: "Automations", icon: Zap, exact: false },
      ]
    : [];

  const developerToolItems = activeProject
    ? [
        { href: `${baseProj}/firmware`, label: "Firmware Studio", icon: Code2, exact: false },
        { href: `${baseProj}/templates`, label: "Templates", icon: Layers, exact: false },
        { href: `${baseProj}/telemetry`, label: "Data Explorer", icon: History, exact: false },
        { href: `${baseProj}/console`, label: "Developer Console", icon: Terminal, exact: false },
      ]
    : [];

  const renderGroup = (
    title: string,
    items: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; exact: boolean }[],
    isMobile: boolean
  ) => (
    <div className="space-y-1">
      {(isMobile || !collapsed) && (
        <p className="px-2.5 pb-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">
          {title}
        </p>
      )}
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href, item.exact);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={!isMobile && collapsed ? item.label : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors duration-150",
              active
                ? "bg-elevated font-medium text-foreground"
                : "text-secondary hover:bg-elevated/60 hover:text-foreground",
              !isMobile && collapsed && "justify-center px-2"
            )}
          >
            <Icon className={cn("h-4 w-4 shrink-0", active && "text-brand")} aria-hidden="true" />
            {(isMobile || !collapsed) && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
    </div>
  );

  const sidebarNavContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between overflow-y-auto">
      <div className="space-y-5">
        <div
          className={cn(
            "flex h-14 shrink-0 items-center border-b border-border px-3",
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

        <nav className="space-y-5 px-2.5" aria-label="Workspace">
          {renderGroup("Workspace", workspaceItems, isMobile)}

          {projects.length > 0 && activeProject && (
            <div className="space-y-2 border-t border-border/70 pt-3">
              {(isMobile || !collapsed) && (
                <div className="px-1">
                  <p className="mb-1 px-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
                    Active project
                  </p>
                  <select
                    aria-label="Switch active project"
                    value={activeProject.id}
                    onChange={(e) => handleSwitchProject(e.target.value)}
                    className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {renderGroup("", activeProjectItems, isMobile)}
            </div>
          )}

          {activeProject && (
            <div className="border-t border-border/70 pt-3">
              {renderGroup("Developer tools", developerToolItems, isMobile)}
            </div>
          )}
        </nav>
      </div>

      <div className="space-y-1 border-t border-border p-2.5">
        {(isMobile || !collapsed) && (
          <p className="px-2.5 pb-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">
            General
          </p>
        )}
        <Link
          href="/app/settings"
          title={!isMobile && collapsed ? "Settings" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
            isActive("/app/settings", false)
              ? "bg-elevated font-medium text-foreground"
              : "text-secondary hover:bg-elevated hover:text-foreground",
            !isMobile && collapsed && "justify-center px-2"
          )}
        >
          <Settings className={cn("h-4 w-4 shrink-0", isActive("/app/settings", false) && "text-brand")} aria-hidden="true" />
          {(isMobile || !collapsed) && <span>Settings</span>}
        </Link>

        <Link
          href="/docs"
          title={!isMobile && collapsed ? "Help & Docs" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-secondary hover:bg-elevated hover:text-foreground",
            !isMobile && collapsed && "justify-center px-2"
          )}
        >
          <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
          {(isMobile || !collapsed) && <span>Help &amp; Docs</span>}
        </Link>

        <form action={logoutAction}>
          <button
            type="submit"
            title={!isMobile && collapsed ? "Sign out" : undefined}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-secondary transition-colors hover:bg-elevated hover:text-foreground",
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
          collapsed ? "w-16" : "w-64"
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarNavContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
        >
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
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation drawer"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-foreground md:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate text-sm font-medium text-foreground">
                {activeProject ? activeProject.name : "Workspace"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-medium text-foreground">{displayName}</p>
              <p className="font-mono text-[11px] text-muted">{email}</p>
            </div>
            <AlertBellMenu />
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
