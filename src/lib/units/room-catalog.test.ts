import { describe, expect, it } from "vitest";

import { decodeRoom, encodeRoom, nextIndex, roomFacts, roomLabel } from "./room-catalog";

const sr: Record<string, string> = {
  bedroom: "Spavaća soba",
  bathroom: "Kupatilo",
  other: "Drugo",
};

describe("room catalog", () => {
  it("keeps the first label plain and numbers the next ones", () => {
    expect(encodeRoom("bedroom", 1)).toBe("bedroom");
    expect(encodeRoom("bedroom", 2)).toBe("bedroom#2");
    expect(roomLabel("bedroom", (kind) => sr[kind] ?? kind)).toBe("Spavaća soba");
    expect(roomLabel("bedroom#3", (kind) => sr[kind] ?? kind)).toBe("Spavaća soba 3");
  });

  it("does not offer a number that is already taken", () => {
    const names = ["bedroom", "bedroom#2", "bathroom"];
    expect(nextIndex(names, "bedroom")).toBe(3);
    expect(nextIndex(names, "bathroom")).toBe(2);
    expect(nextIndex(names, "bedroom", "bedroom#2")).toBe(2);
  });

  it("keeps a custom name behind Drugo", () => {
    expect(decodeRoom("other#Sauna")).toEqual({ kind: "other", index: 1, custom: "Sauna" });
    expect(roomLabel("other#Sauna", (kind) => sr[kind] ?? kind)).toBe("Sauna");
    expect(decodeRoom("Gostinska")).toEqual({ kind: "other", index: 1, custom: "Gostinska" });
  });

  it("derives bedrooms, bathrooms, terrace and garden from the list", () => {
    expect(
      roomFacts([
        { name: "bedroom", area: 12 },
        { name: "bedroom#2", area: 11 },
        { name: "kids", area: 9 },
        { name: "bathroom", area: 5 },
        { name: "toilet", area: 2 },
        { name: "terrace", area: 8.5 },
        { name: "loggia", area: 1.5 },
        { name: "garden", area: 20 },
        { name: "other#Sauna", area: 4 },
      ]),
    ).toEqual({
      bedrooms: 2,
      bathrooms: 1,
      terraceArea: "10.00",
      gardenArea: "20.00",
      hasTerrace: true,
      hasGarden: true,
    });
  });
});
