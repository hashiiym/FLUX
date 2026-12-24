"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Compass,
  Cpu,
  FolderKanban,
  LayoutGrid,
  Play,
  RotateCcw,
  Terminal,
  X,
} from "lucide-react";
import type { UserOnboardingState } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface WelcomeTourProps {
  initialState: UserOnboardingState;
  hasProjects: boolean;
}

const TOUR_STEPS = [
  {
    title: "Create isolated IoT projects",
    summary:
      "Every project isolates your devices, datastreams, dashboards, firmware sketches, and automation rules under strict tenant boundaries.",
    docsHref: "/docs/getting-started/creating-your-first-project",
    docsLabel: "Project setup & beta requirements",
    icon: FolderKanban,
  },
  {
    title: "Register ESP32 or virtual devices",
    summary:
      "Add physical ESP32 hardware or start with a virtual device simulator. Each node receives its own MQTT identity and TLS credentials.",
    docsHref: "/docs/devices/administrator-assisted-authorization",
    docsLabel: "Device authorization & beta limits",
    icon: Cpu,
  },
  {
    title: "Map hardware & compile in the cloud",
    summary:
      "Configure ESP32 GPIOs visually, compile Arduino C++ in isolated cloud sandboxes, and flash over USB without local setup.",
    docsHref: "/docs/security-and-secrets/how-local-usb-provisioning-works",
    docsLabel: "USB NVS provisioning & compilation",
    icon: Terminal,
  },
  {
    title: "Build live dashboards & rules",
    summary:
      "Monitor sensors in real time, control actuators with verified ACKs, save reusable device templates, and configure threshold alerts.",
    docsHref: "/docs/getting-started/your-first-dashboard",
    docsLabel: "Dashboard & first hardware control",
    icon: LayoutGrid,
  },
];

export function WelcomeTour({ initialState, hasProjects }: WelcomeTourProps) {
  const router = useRouter();
  const [state, setState] = useState<UserOnboardingState>(initialState);
  const [tourOpen, setTourOpen] = useState(
    initialState.status === "not_started" && !initialState.tourCompleted
  );
  const [tourIdx, setTourIdx] = useState(Math.min(3, Math.max(0, initialState.tourStep)));
  const [saving, setSaving] = useState(false);

  async function savePatch(patch: Record<string, unknown>) {
    setSaving(true);
    try {
      const res = await fetch("/api/v1/profile/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setState(json.data as UserOnboardingState);
      }
    } catch {
      // Preserve client UI smoothly on transient network errors
    } finally {
      setSaving(false);
    }
  }

  async function handleSkip() {
    setTourOpen(false);
    await savePatch({ status: "skipped", tourStep: tourIdx });
    router.refresh();
  }

  async function handleNext() {
    if (tourIdx < TOUR_STEPS.length - 1) {
      const nextIdx = tourIdx + 1;
      setTourIdx(nextIdx);
      await savePatch({ status: "in_progress", tourStep: nextIdx });
      return;
    }
    setTourOpen(false);
    await savePatch({ status: "completed", tourCompleted: true, tourStep: 3 });
    router.refresh();
  }

  async function handleResume() {
    setTourOpen(true);
    await savePatch({ status: "in_progress" });
  }

  const wizardHref =
    state.projectId && state.step >= 1
      ? `/app/projects/${state.projectId}/onboarding?step=${state.step}${
          state.deviceId ? `&deviceId=${state.deviceId}` : ""
        }`
      : "/app/onboarding";

  if (!tourOpen) {
    if (state.status === "skipped" || state.status === "in_progress") {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5">
            <Compass className="h-4 w-4 text-brand shrink-0" aria-hidden="true" />
            <span className="text-secondary">
              {state.status === "in_progress"
                ? `Guided setup paused at step ${state.step} of 7.`
                : "New to FLUX? Resume the welcome tour or start guided device setup."}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={handleResume}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Resume tour
            </Button>
            <Link href={wizardHref} className={buttonVariants({ size: "sm", variant: "primary" })}>
              Guided Setup
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      );
    }
    return null;
  }

  const activeStep = TOUR_STEPS[tourIdx] ?? TOUR_STEPS[0]!;
  const Icon = activeStep.icon;

  return (
    <Card className="border-brand/50 bg-surface blueprint-dots">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="brand">
                Welcome Tour · {tourIdx + 1}/{TOUR_STEPS.length}
              </Badge>
              {hasProjects && <Badge variant="default">Workspace Ready</Badge>}
            </div>
            <CardTitle className="flex items-center gap-2 font-display text-lg sm:text-xl">
              <Icon className="h-5 w-5 text-brand shrink-0" aria-hidden="true" />
              {activeStep.title}
            </CardTitle>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            disabled={saving}
            aria-label="Skip welcome tour"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-secondary hover:bg-elevated hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <CardDescription className="max-w-2xl text-sm text-secondary">
          {activeStep.summary}{" "}
          <Link
            href={activeStep.docsHref}
            className="font-medium text-accent-text underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
          >
            {activeStep.docsLabel} &rarr;
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-4 gap-1.5" aria-label="Tour progress">
          {TOUR_STEPS.map((item, idx) => (
            <button
              key={item.title}
              type="button"
              onClick={() => setTourIdx(idx)}
              aria-label={`Tour step ${idx + 1}: ${item.title}`}
              className={`h-1.5 rounded-full transition-colors ${
                idx <= tourIdx ? "bg-brand" : "bg-border hover:bg-secondary/50"
              }`}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={handleSkip}>
              Skip for now
            </Button>
            {tourIdx > 0 && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={() => setTourIdx((prev) => Math.max(0, prev - 1))}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={wizardHref}
              onClick={() => void savePatch({ status: "in_progress", tourCompleted: true })}
              className={buttonVariants({ size: "sm", variant: "secondary" })}
            >
              Launch Add Device Setup
            </Link>
            <Button type="button" size="sm" disabled={saving} onClick={handleNext}>
              {tourIdx < TOUR_STEPS.length - 1 ? "Continue" : "Finish Tour"}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
