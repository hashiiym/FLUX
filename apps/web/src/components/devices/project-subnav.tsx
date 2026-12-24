"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Code2, Cpu, GitBranch, History, Layers, LayoutGrid, Settings, Terminal, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

export function ProjectSubnav({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = `/app/projects/${projectId}`;

  const tabs = [
    { href: base, label: "Overview", icon: Settings, exact: true },
    { href: `${base}/devices`, label: "Devices", icon: Cpu, exact: false },
    { href: `${base}/datastreams`, label: "Datastreams", icon: GitBranch, exact: false },
    { href: `${base}/firmware`, label: "Firmware", icon: Code2, exact: false },
    { href: `${base}/templates`, label: "Templates", icon: Layers, exact: false },
    { href: `${base}/dashboards`, label: "Dashboards", icon: LayoutGrid, exact: false },
    { href: `${base}/telemetry`, label: "Explorer", icon: History, exact: false },
    { href: `${base}/console`, label: "Console", icon: Terminal, exact: false },
    { href: `${base}/automations`, label: "Automations", icon: Zap, exact: false },
  ];

  return (
    <nav
      aria-label="Project sections"
      className="flex flex-wrap items-center gap-1 border-b border-border pb-3"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = tab.exact
          ? pathname === tab.href
          : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors",
              active
                ? "bg-elevated font-medium text-foreground"
                : "text-secondary hover:bg-elevated/60 hover:text-foreground"
            )}
          >
            <Icon className={cn("h-4 w-4", active && "text-brand")} aria-hidden="true" />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
