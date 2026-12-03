"use client";

import { useT } from "@/components/app/i18n-provider";
import { Button } from "@/components/ui/button";

export interface RoomDraft {
  name: string;
  area: string;
}

export function UnitRoomsEditor({
  rooms,
  onChange,
}: {
  rooms: RoomDraft[];
  onChange: (rooms: RoomDraft[]) => void;
}) {
  const t = useT();

  function update(index: number, patch: Partial<RoomDraft>) {
    onChange(rooms.map((room, i) => (i === index ? { ...room, ...patch } : room)));
  }

  return (
    <div className="space-y-3 rounded-lg border border-[var(--color-border)] p-3 sm:col-span-2">
      <div>
        <div className="text-sm font-medium">{t("inventory.units.roomsTitle")}</div>
        <p className="text-xs text-[var(--color-foreground-muted)]">
          {t("inventory.units.roomsHint")}
        </p>
      </div>
      {rooms.length > 0 ? (
        <div className="space-y-2">
          <div className="hidden grid-cols-[minmax(0,1fr)_8rem_auto] gap-2 text-xs text-[var(--color-foreground-muted)] sm:grid">
            <span>{t("inventory.units.roomName")}</span>
            <span>{t("inventory.units.roomArea")}</span>
            <span className="sr-only">{t("inventory.units.roomRemove")}</span>
          </div>
          {rooms.map((room, index) => (
            <div
              key={index}
              className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]"
            >
              <input
                value={room.name}
                onChange={(event) => update(index, { name: event.target.value })}
                placeholder={t("inventory.units.roomPlaceholder")}
                maxLength={80}
                className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
              />
              <input
                value={room.area}
                onChange={(event) => update(index, { area: event.target.value })}
                inputMode="decimal"
                placeholder="0.00"
                className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm tabular-nums"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10"
                onClick={() => onChange(rooms.filter((_, i) => i !== index))}
              >
                {t("inventory.units.roomRemove")}
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...rooms, { name: "", area: "" }])}
      >
        {t("inventory.units.roomAdd")}
      </Button>
    </div>
  );
}
