"use client";

import React, { useActionState } from "react";
import Link from "next/link";
import { resetPasswordAction, type ActionState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INITIAL_STATE: ActionState = { status: "idle", message: "" };

export function ResetPasswordForm({
  configured,
  hasSession,
}: {
  configured: boolean;
  hasSession: boolean;
}) {
  const [state, formAction, isPending] = useActionState(resetPasswordAction, INITIAL_STATE);

  if (configured && !hasSession) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground"
        >
          No active recovery session was detected. Open the link from your recovery email or
          request a new reset link.
        </div>
        <Link
          href="/forgot-password"
          className="block text-center text-sm font-medium text-accent-text hover:underline"
        >
          Request a new password reset
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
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
        <label htmlFor="reset-password" className="block text-xs font-medium text-secondary">
          New password (min 8 characters)
        </label>
        <Input
          id="reset-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="••••••••"
          disabled={!configured || isPending}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="reset-confirm" className="block text-xs font-medium text-secondary">
          Confirm new password
        </label>
        <Input
          id="reset-confirm"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="••••••••"
          disabled={!configured || isPending}
        />
      </div>

      <Button type="submit" className="w-full" disabled={!configured || isPending}>
        {isPending ? "Updating password..." : "Update password"}
      </Button>
    </form>
  );
}
