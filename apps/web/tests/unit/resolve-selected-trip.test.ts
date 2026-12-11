import { describe, expect, it } from "vitest";
import { resolveSelectedTripId } from "@/components/travel-dashboard";

describe("resolveSelectedTripId", () => {
  const trips = [
    { id: "trip-a", title: "A", visibility: "private" },
    { id: "trip-b", title: "B", visibility: "private" }
  ];

  it("keeps the current trip when it is still in the list", () => {
    expect(resolveSelectedTripId("trip-b", trips)).toBe("trip-b");
  });

  it("falls back to the first trip when the current id is missing", () => {
    expect(resolveSelectedTripId("deleted-trip", trips)).toBe("trip-a");
  });

  it("returns empty when there are no trips", () => {
    expect(resolveSelectedTripId("trip-a", [])).toBe("");
  });
});