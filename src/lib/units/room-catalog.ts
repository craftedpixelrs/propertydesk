import Decimal from "decimal.js";

/** Stable room codes. The stored name is `kind`, `kind#2`, or `other#Sauna`. */
export const ROOM_KINDS = [
  "living",
  "dining",
  "kitchen",
  "bedroom",
  "kids",
  "office",
  "bathroom",
  "toilet",
  "hall",
  "entry",
  "wardrobe",
  "storage",
  "laundry",
  "terrace",
  "loggia",
  "balcony",
  "roofTerrace",
  "garden",
  "basement",
  "attic",
  "boiler",
  "stairs",
  "gallery",
  "other",
] as const;

export type RoomKind = (typeof ROOM_KINDS)[number];

const KIND_SET = new Set<string>(ROOM_KINDS);
const TERRACE_KINDS = new Set<RoomKind>(["terrace", "loggia", "balcony", "roofTerrace"]);
const MAX_INDEX = 12;

export interface ParsedRoom {
  kind: RoomKind;
  index: number;
  custom: string;
}

export function decodeRoom(stored: string): ParsedRoom {
  const [head, ...rest] = stored.trim().split("#");
  const tail = rest.join("#").trim();
  if (head && KIND_SET.has(head)) {
    const kind = head as RoomKind;
    if (kind === "other") return { kind, index: 1, custom: tail };
    const index = /^\d+$/.test(tail) ? Number(tail) : 1;
    return { kind, index: index > 0 ? index : 1, custom: "" };
  }
  return { kind: "other", index: 1, custom: stored.trim() };
}

export function encodeRoom(kind: RoomKind, index: number, custom = ""): string {
  if (kind === "other") return `other#${custom.trim()}`;
  if (index <= 1) return kind;
  return `${kind}#${index}`;
}

export function roomLabel(stored: string, labelOf: (kind: RoomKind) => string): string {
  const parsed = decodeRoom(stored);
  if (parsed.kind === "other") return parsed.custom || labelOf("other");
  const base = labelOf(parsed.kind);
  return parsed.index > 1 ? `${base} ${parsed.index}` : base;
}

/** Lowest free number for this kind. The current row's own label stays available to itself. */
export function nextIndex(names: string[], kind: RoomKind, ignore?: string): number | null {
  if (kind === "other") return null;
  const used = new Set<number>();
  for (const name of names) {
    if (!name || name === ignore) continue;
    const parsed = decodeRoom(name);
    if (parsed.kind === kind) used.add(parsed.index);
  }
  for (let index = 1; index <= MAX_INDEX; index += 1) {
    if (!used.has(index)) return index;
  }
  return null;
}

export function countKind(names: string[], kind: RoomKind): number {
  return names.filter((name) => name.trim() && decodeRoom(name).kind === kind).length;
}

export interface RoomFacts {
  bedrooms: number;
  bathrooms: number;
  terraceArea: string | null;
  gardenArea: string | null;
  hasTerrace: boolean;
  hasGarden: boolean;
}

/** Bedroom count, bathroom count, and terrace/garden area come from the room list. */
export function roomFacts(rooms: Array<{ name: string; area: number }>): RoomFacts {
  let bedrooms = 0;
  let bathrooms = 0;
  let terrace = new Decimal(0);
  let garden = new Decimal(0);
  for (const room of rooms) {
    const parsed = decodeRoom(room.name);
    if (parsed.kind === "bedroom") bedrooms += 1;
    if (parsed.kind === "bathroom") bathrooms += 1;
    if (TERRACE_KINDS.has(parsed.kind)) terrace = terrace.plus(room.area);
    if (parsed.kind === "garden") garden = garden.plus(room.area);
  }
  const terraceArea = terrace.gt(0) ? terrace.toDecimalPlaces(2).toFixed(2) : null;
  const gardenArea = garden.gt(0) ? garden.toDecimalPlaces(2).toFixed(2) : null;
  return {
    bedrooms,
    bathrooms,
    terraceArea,
    gardenArea,
    hasTerrace: terraceArea != null,
    hasGarden: gardenArea != null,
  };
}
