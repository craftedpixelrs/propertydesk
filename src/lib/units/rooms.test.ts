import { describe, expect, it } from "vitest";

import { cleanRooms, sumRooms, unitKeepsRooms } from "./rooms";

describe("unit rooms", () => {
  it("keeps rooms only for an apartment or a house", () => {
    expect(unitKeepsRooms("APARTMENT")).toBe(true);
    expect(unitKeepsRooms("HOUSE")).toBe(true);
    expect(unitKeepsRooms("GARAGE")).toBe(false);
  });

  it("sums named rooms to two decimals and skips blanks", () => {
    expect(
      sumRooms([
        { name: " Dnevna ", area: 22.5 },
        { name: "", area: 8 },
        { name: "Spavaća", area: 12.25 },
        { name: "Hodnik", area: 0 },
      ]),
    ).toBe("34.75");
  });

  it("returns null when no room can be counted", () => {
    expect(sumRooms([])).toBeNull();
    expect(cleanRooms([{ name: "  ", area: 10 }])).toEqual([]);
  });

  it("drops Drugo without a name and keeps a custom one", () => {
    expect(
      cleanRooms([
        { name: "other#", area: 4 },
        { name: "other#Sauna", area: 6 },
        { name: "bedroom#2", area: 12 },
      ]),
    ).toEqual([
      { name: "other#Sauna", area: 6 },
      { name: "bedroom#2", area: 12 },
    ]);
  });
});
