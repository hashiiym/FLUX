"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">Workspace error</CardTitle>
        <CardDescription>
          {error.message || "An unexpected error occurred while loading your workspace."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={reset} variant="secondary">
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}
