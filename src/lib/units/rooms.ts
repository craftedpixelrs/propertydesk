import Decimal from "decimal.js";
import { z } from "zod";

import { decodeRoom, encodeRoom } from "@/lib/units/room-catalog";

export const roomListSchema = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(80),
      area: z.number().positive().max(100000),
    }),
  )
  .max(40);

/** Apartments and houses are broken into named rooms. Other unit types stay one area. */
export function unitKeepsRooms(type: string): boolean {
  return type === "APARTMENT" || type === "HOUSE";
}

export interface RoomMeasure {
  name: string;
  area: number;
}

/** Drop blank rows. "Drugo" needs a custom name. Known kinds stay as codes. */
export function cleanRooms(rooms: RoomMeasure[]): RoomMeasure[] {
  return rooms.flatMap((room) => {
    const name = room.name.trim();
    if (!name || !Number.isFinite(room.area) || room.area <= 0) return [];
    const parsed = decodeRoom(name);
    if (parsed.kind === "other") {
      const custom = parsed.custom.trim();
      if (!custom) return [];
      return [{ name: encodeRoom("other", 1, custom).slice(0, 80), area: room.area }];
    }
    return [{ name, area: room.area }];
  });
}

/** Sum of room areas, two decimals, or null when there is nothing to add. */
export function sumRooms(rooms: RoomMeasure[]): string | null {
  const cleaned = cleanRooms(rooms);
  if (cleaned.length === 0) return null;
  return cleaned
    .reduce((total, room) => total.plus(room.area), new Decimal(0))
    .toDecimalPlaces(2)
    .toFixed(2);
}
