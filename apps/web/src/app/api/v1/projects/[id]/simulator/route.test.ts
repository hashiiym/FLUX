import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

import { POST } from "./route";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const DEVICE_ID = "22222222-2222-4222-8222-222222222222";

describe("/api/v1/projects/[id]/simulator", () => {
  beforeEach(() => {
    mockCreateServerSupabaseClient.mockReset();
  });

  it("returns 503 when unconfigured and 401 when unauthenticated", async () => {
    mockCreateServerSupabaseClient.mockResolvedValueOnce(null);
    const r503 = await POST(
      new NextRequest(`http://localhost:3000/api/v1/projects/${PROJECT_ID}/simulator`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(r503.status).toBe(503);

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      auth: { getUser: async () => ({ data: { user: null } }) },
    });
    const r401 = await POST(
      new NextRequest(`http://localhost:3000/api/v1/projects/${PROJECT_ID}/simulator`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(r401.status).toBe(401);
  });

  it("returns 403 FORBIDDEN when targeting a physical ESP32 instead of virtual_simulator", async () => {
    const mockFrom = vi.fn((table: string) => {
      if (table === "projects") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: PROJECT_ID, owner_id: "u1", name: "Lab", status: "active" },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: DEVICE_ID,
                  project_id: PROJECT_ID,
                  hardware_type: "esp32",
                  provisioning_status: "provisioned",
                  is_archived: false,
                  mqtt_username: "flux_dev_physical",
                },
                error: null,
              }),
            }),
          }),
        }),
      };
    });

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
      from: mockFrom,
    });

    const r403 = await POST(
      new NextRequest(`http://localhost:3000/api/v1/projects/${PROJECT_ID}/simulator`, {
        method: "POST",
        body: JSON.stringify({
          deviceId: DEVICE_ID,
          mqttPassword: "StrongPassword1234",
          values: { temperature: 25.0 },
        }),
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(r403.status).toBe(403);
  });
});
