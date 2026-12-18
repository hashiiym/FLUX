import { describe, expect, it } from "vitest";
import {
  createProjectSchema,
  loginSchema,
  resetPasswordSchema,
  sanitizeRedirectPath,
  signupSchema,
  updateProjectSchema,
} from "./validation";

describe("validation schemas", () => {
  it("validates login credentials", () => {
    expect(loginSchema.safeParse({ email: "a@b.com", password: "secret" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "invalid", password: "secret" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b.com", password: "" }).success).toBe(false);
  });

  it("validates signup displayName and password length", () => {
    expect(
      signupSchema.safeParse({
        displayName: "Ada",
        email: "ada@example.com",
        password: "password123",
      }).success
    ).toBe(true);

    expect(
      signupSchema.safeParse({
        displayName: "A",
        email: "ada@example.com",
        password: "short",
      }).success
    ).toBe(false);
  });

  it("enforces matching passwords on reset", () => {
    expect(
      resetPasswordSchema.safeParse({
        password: "newpassword1",
        confirmPassword: "newpassword2",
      }).success
    ).toBe(false);

    expect(
      resetPasswordSchema.safeParse({
        password: "newpassword1",
        confirmPassword: "newpassword1",
      }).success
    ).toBe(true);
  });

  it("validates project create and update payloads", () => {
    expect(createProjectSchema.safeParse({ name: "Lab Rig" }).success).toBe(true);
    expect(createProjectSchema.safeParse({ name: "X" }).success).toBe(false);
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
    expect(updateProjectSchema.safeParse({ status: "archived" }).success).toBe(true);
    expect(updateProjectSchema.safeParse({ status: "deleted" }).success).toBe(false);
  });
});

describe("sanitizeRedirectPath", () => {
  it("allows safe relative paths", () => {
    expect(sanitizeRedirectPath("/app")).toBe("/app");
    expect(sanitizeRedirectPath("/app/projects?status=active")).toBe("/app/projects?status=active");
  });

  it("blocks protocol-relative, external URLs, backslashes, and CRLF", () => {
    expect(sanitizeRedirectPath("//evil.com")).toBe("/app");
    expect(sanitizeRedirectPath("https://evil.com")).toBe("/app");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/app");
    expect(sanitizeRedirectPath("/app\r\nLocation: https://evil.com")).toBe("/app");
    expect(sanitizeRedirectPath(null)).toBe("/app");
  });
});
