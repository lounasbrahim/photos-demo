import { describe, expect, it } from "vitest";
import { getShareExpiry, getSharePublicPath } from "@photos/shared";

describe("share metadata", () => {
  const now = new Date("2026-08-30T12:00:00.000Z");

  it("builds the public route for every supported share type", () => {
    expect(getSharePublicPath("album", "abc")).toBe("/album/shared/abc");
    expect(getSharePublicPath("book", "abc")).toBe("/book/shared/abc");
    expect(getSharePublicPath("order", "abc")).toBe("/print/shared/abc");
  });

  it("classifies unlimited, active, soon-to-expire and expired links", () => {
    expect(getShareExpiry(null, now)).toEqual({ state: "unlimited", days: null });
    expect(getShareExpiry("2026-09-30T12:00:00.000Z", now)).toEqual({ state: "active", days: 31 });
    expect(getShareExpiry("2026-09-03T12:00:00.000Z", now)).toEqual({ state: "expiring_soon", days: 4 });
    expect(getShareExpiry("2026-08-29T11:59:59.000Z", now)).toEqual({ state: "expired", days: -1 });
  });
});
