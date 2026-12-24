"use client";

import React, { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function isChunkLoadError(err: Error | null | undefined): boolean {
  if (!err) return false;
  const text = `${err.name || ""} ${err.message || ""}`;
  return /ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module/i.test(
    text
  );
}

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const chunkError = isChunkLoadError(error);

  useEffect(() => {
    if (!chunkError) return;
    try {
      const guardKey = "flux-chunk-reload-ts";
      const last = Number(window.sessionStorage.getItem(guardKey) || "0");
      if (Date.now() - last > 15000) {
        window.sessionStorage.setItem(guardKey, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // Fall through to manual Reload button
    }
  }, [chunkError]);

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">
          {chunkError ? "Application updated" : "Workspace error"}
        </CardTitle>
        <CardDescription>
          {chunkError
            ? "A newer FLUX build is running. Reload this tab to load the updated workspace assets."
            : error.message || "An unexpected error occurred while loading your workspace."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {chunkError ? (
          <Button onClick={() => window.location.reload()} variant="primary">
            Reload page
          </Button>
        ) : (
          <Button onClick={reset} variant="secondary">
            Try again
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
