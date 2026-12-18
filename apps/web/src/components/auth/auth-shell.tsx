import React from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AuthShellProps {
  title: string;
  description: string;
  configured: boolean;
  missingEnv?: string[];
  children: React.ReactNode;
}

export function AuthShell({
  title,
  description,
  configured,
  missingEnv = [],
  children,
}: AuthShellProps) {
  return (
    <div className="blueprint-grid flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex h-14 items-center justify-between border-b border-border bg-background/90 px-4 sm:px-6">
        <Link href="/" aria-label="FLUX Home" className="inline-flex items-center">
          <BrandLogo variant="horizontal" size="sm" />
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/docs" className="text-sm text-secondary hover:text-foreground">
            Docs
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-4">
          {!configured && (
            <div
              role="alert"
              className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-foreground"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Supabase environment not configured</p>
                  <p className="mt-1 text-xs text-secondary">
                    Authentication requires{" "}
                    <code className="font-mono">
                      {missingEnv.length > 0
                        ? missingEnv.join(", ")
                        : "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"}
                    </code>
                    . See <Link href="/docs" className="underline">Docs</Link> or{" "}
                    <code className="font-mono">docs/SETUP.md</code>.
                  </p>
                </div>
              </div>
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl">{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent>{children}</CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
