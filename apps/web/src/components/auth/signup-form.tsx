"use client";

import React, { useActionState } from "react";
import Link from "next/link";
import { signupAction, type ActionState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INITIAL_STATE: ActionState = { status: "idle", message: "" };

interface SignupFormProps {
  configured: boolean;
  inviteCodeRequired: boolean;
}

export function SignupForm({ configured, inviteCodeRequired }: SignupFormProps) {
  const [state, formAction, isPending] = useActionState(signupAction, INITIAL_STATE);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="rounded-md border border-border bg-elevated px-3 py-2 text-xs text-secondary">
        <span className="font-mono uppercase text-accent-text">Invite-only beta:</span>{" "}
        {inviteCodeRequired
          ? "Enter your Phase 01 invite code alongside your email."
          : "Public self-registration is restricted at the auth provider during Phase 01. Use an invited account or approved registration."}
      </div>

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
        <label htmlFor="signup-name" className="block text-xs font-medium text-secondary">
          Display name
        </label>
        <Input
          id="signup-name"
          name="displayName"
          type="text"
          autoComplete="name"
          required
          minLength={2}
          maxLength={80}
          placeholder="Ada Lovelace"
          disabled={!configured || isPending}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="signup-email" className="block text-xs font-medium text-secondary">
          Email address
        </label>
        <Input
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="engineer@example.com"
          disabled={!configured || isPending}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="signup-password" className="block text-xs font-medium text-secondary">
          Password (min 8 characters)
        </label>
        <Input
          id="signup-password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="••••••••"
          disabled={!configured || isPending}
        />
      </div>

      {inviteCodeRequired && (
        <div className="space-y-1.5">
          <label htmlFor="signup-invite" className="block text-xs font-medium text-secondary">
            Invite code
          </label>
          <Input
            id="signup-invite"
            name="inviteCode"
            type="text"
            required
            placeholder="FLUX-BETA-XXXX"
            disabled={!configured || isPending}
          />
        </div>
      )}

      <Button type="submit" className="w-full" disabled={!configured || isPending}>
        {isPending ? "Creating workspace..." : "Create account"}
      </Button>

      <p className="text-center text-xs text-secondary">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-accent-text hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
