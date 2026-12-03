import Decimal from "decimal.js";
import { z } from "zod";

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

/** Drop blank rows. Area is kept only when the name is present and the area is positive. */
export function cleanRooms(rooms: RoomMeasure[]): RoomMeasure[] {
  return rooms
    .map((room) => ({ name: room.name.trim(), area: room.area }))
    .filter((room) => room.name.length > 0 && Number.isFinite(room.area) && room.area > 0);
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
