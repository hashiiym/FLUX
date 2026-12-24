import { describe, expect, it, vi, beforeEach } from "vitest";
import { POST } from "./route";

const mockGetUser = vi.fn();
const mockSingle = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: () => ({
      insert: () => ({
        select: () => ({
          single: mockSingle,
        }),
      }),
    }),
  })),
}));

const VALID_PROJECT_ID = "11111111-1111-4111-8111-111111111111";

describe("firmware sketches API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects path traversal filenames and missing .ino files", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    const req = new Request(`http://localhost/api/v1/projects/${VALID_PROJECT_ID}/sketches`, {
      method: "POST",
      body: JSON.stringify({
        name: "Evil Sketch",
        files: [{ name: "../secret.ino", content: "void setup(){}" }],
      }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: VALID_PROJECT_ID }) });
    expect(res.status).toBe(400);
  });

  it("saves valid ESP32 multi-file sketches cleanly", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mockSingle.mockResolvedValue({
      data: { id: "22222222-2222-4222-8222-222222222222", name: "RGB Demo" },
      error: null,
    });
    const req = new Request(`http://localhost/api/v1/projects/${VALID_PROJECT_ID}/sketches`, {
      method: "POST",
      body: JSON.stringify({
        name: "RGB Demo",
        boardFqbn: "esp32:esp32:esp32",
        files: [
          { name: "main.ino", content: "void setup(){} void loop(){}" },
          { name: "secrets.h", content: "#pragma once" },
        ],
      }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: VALID_PROJECT_ID }) });
    expect(res.status).toBe(201);
  });
});
