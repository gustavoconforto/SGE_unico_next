import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));

const { clientIp, isPrefetch } = await import("./access-log");

describe("isPrefetch", () => {
  it("is true for every router prefetch kind", () => {
    for (const value of ["1", "2", "3"]) expect(isPrefetch(new Headers({ "next-router-prefetch": value }))).toBe(true);
  });

  it("is false for a navigation", () => {
    expect(isPrefetch(new Headers({ rsc: "1" }))).toBe(false);
  });
});

describe("clientIp", () => {
  it("takes the first hop of x-forwarded-for", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1", "x-real-ip": "10.0.0.2" }))).toBe(
      "203.0.113.7",
    );
  });

  it("falls back to x-real-ip", () => {
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientIp(new Headers({ "x-forwarded-for": "", "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
  });

  it("returns null without either header", () => {
    expect(clientIp(new Headers())).toBeNull();
  });
});
