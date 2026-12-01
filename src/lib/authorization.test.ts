import { beforeEach, describe, expect, it, vi } from "vitest";

const logAccess = vi.fn();
const redirect = vi.fn((url: string) => {
  throw new Error(`redirect ${url}`);
});
const session = { user: { id: "u1", username: "ana", name: "Ana", role: "user" } };

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/access-log", () => ({ logAccess }));
vi.mock("@/lib/session", () => ({ getCurrentSession: async () => session, requireSession: async () => session }));
vi.mock("@/lib/auth", () => ({ auth: { api: { userHasPermission: async () => ({ success: false }) } } }));
vi.mock("@/db", () => ({
  db: { select: () => ({ from: () => ({ where: async () => [{ role: "user" }] }) }) },
}));

const { requireAdmin, requirePermission } = await import("./authorization");

describe("permission checks", () => {
  beforeEach(() => vi.clearAllMocks());

  it("logs a denied permission before redirecting to /forbidden", async () => {
    await expect(requirePermission("incidents", "edit")).rejects.toThrow("redirect /forbidden");
    expect(logAccess).toHaveBeenCalledWith("u1", "ana", "incidents.edit", false);
  });

  it("logs a denied admin check before redirecting to /forbidden", async () => {
    await expect(requireAdmin()).rejects.toThrow("redirect /forbidden");
    expect(logAccess).toHaveBeenCalledWith("u1", "ana", "admin", false);
  });

  it("denies admin when Postgres no longer has it, though the cached session still says admin", async () => {
    session.user.role = "admin";
    try {
      await expect(requireAdmin()).rejects.toThrow("redirect /forbidden");
    } finally {
      session.user.role = "user";
    }
  });
});
