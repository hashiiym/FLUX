import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, ProjectRow } from "@/types/database";
import {
  createProjectForUser,
  deleteProjectForUser,
  getProjectByIdForUser,
  getProjectCountsForUser,
  updateProjectForUser,
} from "./projects-service";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const PROJ_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function makeProject(overrides: Partial<ProjectRow> = {}): ProjectRow {
  return {
    id: PROJ_ID,
    owner_id: USER_A,
    name: "Lab Node",
    description: "Test description",
    status: "active",
    created_at: "2026-12-18T10:00:00Z",
    updated_at: "2026-12-18T10:00:00Z",
    ...overrides,
  };
}

function createMockSupabase(rows: ProjectRow[]): SupabaseClient<Database> {
  return {
    from: () => {
      const state = {
        filters: [] as ((row: ProjectRow) => boolean)[],
        mode: "select" as "select" | "insert" | "update" | "delete",
        payload: null as Record<string, unknown> | null,
      };

      const chain = {
        select: () => chain,
        insert: (payload: Record<string, unknown>) => {
          state.mode = "insert";
          state.payload = payload;
          return chain;
        },
        update: (payload: Record<string, unknown>) => {
          state.mode = "update";
          state.payload = payload;
          return chain;
        },
        delete: () => {
          state.mode = "delete";
          return chain;
        },
        eq: (col: keyof ProjectRow, val: unknown) => {
          state.filters.push((row) => row[col] === val);
          return chain;
        },
        ilike: (col: keyof ProjectRow, pattern: string) => {
          const needle = pattern.replace(/%/g, "").toLowerCase();
          state.filters.push((row) => String(row[col]).toLowerCase().includes(needle));
          return chain;
        },
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (state.mode === "update") {
            const matched = rows.find((r) => state.filters.every((fn) => fn(r)));
            if (!matched) return { data: null, error: null };
            return { data: { ...matched, ...state.payload }, error: null };
          }
          const matched = rows.find((r) => state.filters.every((fn) => fn(r))) ?? null;
          return { data: matched, error: null };
        },
        single: async () => {
          const created = makeProject({
            owner_id: String(state.payload?.owner_id ?? USER_A),
            name: String(state.payload?.name ?? "New"),
            description: String(state.payload?.description ?? ""),
          });
          return { data: created, error: null };
        },
        then: (resolve: (val: { data: ProjectRow[] | null; error: null }) => void) => {
          const filtered = rows.filter((r) => state.filters.every((fn) => fn(r)));
          resolve({ data: filtered, error: null });
        },
      };

      return chain;
    },
  } as unknown as SupabaseClient<Database>;
}

describe("projects-service", () => {
  it("computes real counts from database rows", async () => {
    const mock = createMockSupabase([
      makeProject({ id: "11111111-1111-4111-8111-111111111112", status: "active" }),
      makeProject({ id: "11111111-1111-4111-8111-111111111113", status: "archived" }),
    ]);

    const res = await getProjectCountsForUser(mock, USER_A);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data).toEqual({ total: 2, active: 1, archived: 1 });
    }
  });

  it("rejects invalid project UUIDs with 400", async () => {
    const mock = createMockSupabase([]);
    const res = await getProjectByIdForUser(mock, "not-a-uuid");
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.status).toBe(400);
    }
  });

  it("denies non-owner updates and deletes with 403", async () => {
    const mock = createMockSupabase([makeProject({ owner_id: USER_A })]);

    const updateRes = await updateProjectForUser(mock, USER_B, PROJ_ID, { name: "Hijack" });
    expect(updateRes.success).toBe(false);
    if (!updateRes.success) expect(updateRes.status).toBe(403);

    const deleteRes = await deleteProjectForUser(mock, USER_B, PROJ_ID);
    expect(deleteRes.success).toBe(false);
    if (!deleteRes.success) expect(deleteRes.status).toBe(403);
  });

  it("creates, updates, and deletes owner projects", async () => {
    const mock = createMockSupabase([makeProject({ owner_id: USER_A })]);

    const createRes = await createProjectForUser(mock, USER_A, {
      name: "Thermal Bench",
      description: "Phase 01 rig",
    });
    expect(createRes.success).toBe(true);

    const updateRes = await updateProjectForUser(mock, USER_A, PROJ_ID, {
      status: "archived",
    });
    expect(updateRes.success).toBe(true);
    if (updateRes.success) {
      expect(updateRes.data.status).toBe("archived");
    }

    const deleteRes = await deleteProjectForUser(mock, USER_A, PROJ_ID);
    expect(deleteRes.success).toBe(true);
  });
});
