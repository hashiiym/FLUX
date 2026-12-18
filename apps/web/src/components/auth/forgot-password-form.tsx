"use client";

import React, { useActionState } from "react";
import Link from "next/link";
import { forgotPasswordAction, type ActionState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INITIAL_STATE: ActionState = { status: "idle", message: "" };

export function ForgotPasswordForm({ configured }: { configured: boolean }) {
  const [state, formAction, isPending] = useActionState(forgotPasswordAction, INITIAL_STATE);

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

      {state.status === "success" && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs text-success"
        >
          {state.message}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="forgot-email" className="block text-xs font-medium text-secondary">
          Account email address
        </label>
        <Input
          id="forgot-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="engineer@example.com"
          disabled={!configured || isPending}
        />
      </div>

      <Button type="submit" className="w-full" disabled={!configured || isPending}>
        {isPending ? "Sending reset link..." : "Send reset link"}
      </Button>

      <p className="text-center text-xs text-secondary">
        Remembered your password?{" "}
        <Link href="/login" className="font-medium text-accent-text hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
