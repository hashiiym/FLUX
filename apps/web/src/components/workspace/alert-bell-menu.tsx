"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AlertEventRow } from "@/types/database";

export function AlertBellMenu() {
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<AlertEventRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/alerts", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && json.data) {
        setAlerts(json.data.alerts as AlertEventRow[]);
        setUnreadCount(Number(json.data.unreadCount) || 0);
      }
    } catch {
      // Ignore background poll error
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
    const timer = window.setInterval(() => void loadAlerts(), 30000);
    return () => window.clearInterval(timer);
  }, [loadAlerts]);

  async function ackAlert(id: number) {
    const res = await fetch("/api/v1/alerts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alertId: id }),
    });
    if (res.ok) {
      setAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, acknowledged_at: new Date().toISOString() } : a))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Workspace alerts (${unreadCount} unread)`}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-secondary hover:bg-elevated hover:text-foreground"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-brand px-1 font-mono text-[10px] font-bold text-brand-foreground">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="In-app alerts"
          className="absolute right-0 top-11 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-surface p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
            <span className="text-xs font-semibold text-foreground">
              Alerts ({unreadCount} unread)
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[11px] text-secondary hover:text-foreground"
            >
              Close
            </button>
          </div>

          {alerts.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted">
              No automation alerts recorded yet.
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {alerts.slice(0, 8).map((a) => (
                <div
                  key={a.id}
                  className="rounded border border-border bg-background/80 p-2 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant={
                        a.severity === "critical"
                          ? "destructive"
                          : a.severity === "warn"
                            ? "warning"
                            : "default"
                      }
                    >
                      {a.severity}
                    </Badge>
                    <span className="font-mono text-[10px] text-muted">
                      {new Date(a.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="font-medium text-foreground">{a.title}</p>
                  <p className="text-[11px] text-secondary">{a.message}</p>
                  <div className="flex items-center justify-between pt-1">
                    <Link
                      href={`/app/projects/${a.project_id}/automations`}
                      onClick={() => setOpen(false)}
                      className="text-[11px] text-brand hover:underline"
                    >
                      Open project
                    </Link>
                    {!a.acknowledged_at && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void ackAlert(a.id)}
                        className="h-6 px-2 text-[11px]"
                      >
                        <Check className="h-3 w-3 mr-1" aria-hidden="true" />
                        Ack
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
