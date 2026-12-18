"use client";

import React, { useActionState } from "react";
import Link from "next/link";
import { loginAction, type ActionState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INITIAL_STATE: ActionState = { status: "idle", message: "" };

interface LoginFormProps {
  nextPath: string;
  configured: boolean;
  initialBanner?: string;
}

export function LoginForm({ nextPath, configured, initialBanner }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(loginAction, INITIAL_STATE);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={nextPath} />

      {initialBanner && state.status === "idle" && (
        <div
          role="status"
          className="rounded-md border border-border bg-elevated px-3 py-2 text-xs text-secondary"
        >
          {initialBanner}
        </div>
      )}

      {state.status === "error" && (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {state.message}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="login-email" className="block text-xs font-medium text-secondary">
          Email address
        </label>
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="engineer@example.com"
          disabled={!configured || isPending}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="login-password" className="block text-xs font-medium text-secondary">
            Password
          </label>
          <Link
            href="/forgot-password"
            className="text-xs text-accent-text hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          placeholder="••••••••"
          disabled={!configured || isPending}
        />
      </div>

      <Button type="submit" className="w-full" disabled={!configured || isPending}>
        {isPending ? "Signing in..." : "Sign in"}
      </Button>

      <p className="text-center text-xs text-secondary">
        Invited to the Phase 01 beta?{" "}
        <Link href="/signup" className="font-medium text-accent-text hover:underline">
          Activate account
        </Link>
      </p>
    </form>
  );
}
