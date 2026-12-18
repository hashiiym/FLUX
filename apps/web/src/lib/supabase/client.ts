import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";
import { getSupabaseEnv } from "@/lib/env";

export function createBrowserSupabaseClient() {
  const env = getSupabaseEnv();
  if (!env.configured || !env.url || !env.publishableKey) {
    return null;
  }

  return createBrowserClient<Database>(env.url, env.publishableKey);
}
