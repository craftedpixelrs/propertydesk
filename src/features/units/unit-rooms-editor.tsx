"use client";

import { useT } from "@/components/app/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  decodeRoom,
  encodeRoom,
  nextIndex,
  roomLabel,
  ROOM_KINDS,
  type RoomKind,
} from "@/lib/units/room-catalog";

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
  const labelOf = (kind: RoomKind) => t(`inventory.units.roomKinds.${kind}`);

  function update(index: number, patch: Partial<RoomDraft>) {
    onChange(rooms.map((room, i) => (i === index ? { ...room, ...patch } : room)));
  }

  function choices(current: string) {
    const names = rooms.map((room) => room.name);
    const parsed = current.trim() ? decodeRoom(current) : null;
    const options: Array<{ value: string; label: string }> = [];
    for (const kind of ROOM_KINDS) {
      if (kind === "other") continue;
      if (parsed?.kind === kind) {
        options.push({ value: current, label: roomLabel(current, labelOf) });
      }
      const index = nextIndex(names, kind, parsed?.kind === kind ? current : undefined);
      if (index == null) continue;
      const encoded = encodeRoom(kind, index);
      if (encoded === current) continue;
      options.push({ value: encoded, label: roomLabel(encoded, labelOf) });
    }
    options.push({ value: "other", label: labelOf("other") });
    return options;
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
          {rooms.map((room, index) => {
            const parsed = room.name.trim() ? decodeRoom(room.name) : null;
            const isOther = parsed?.kind === "other";
            const selected = !room.name.trim() ? "" : isOther ? "other" : room.name;
            return (
              <div
                key={index}
                className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]"
              >
                <div className="space-y-2">
                  <select
                    value={selected}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (!value) {
                        update(index, { name: "" });
                        return;
                      }
                      if (value === "other") {
                        const custom = isOther ? (parsed?.custom ?? "") : "";
                        update(index, { name: encodeRoom("other", 1, custom) });
                        return;
                      }
                      update(index, { name: value });
                    }}
                    aria-label={t("inventory.units.roomName")}
                    className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
                  >
                    <option value="">{t("inventory.units.roomChoose")}</option>
                    {choices(room.name).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {isOther ? (
                    <input
                      value={parsed?.custom ?? ""}
                      onChange={(event) =>
                        update(index, { name: encodeRoom("other", 1, event.target.value) })
                      }
                      placeholder={t("inventory.units.roomCustomPlaceholder")}
                      maxLength={70}
                      aria-label={t("inventory.units.roomCustom")}
                      className="h-10 w-full rounded-md border border-[var(--color-border)] bg-white px-3 text-sm"
                    />
                  ) : null}
                </div>
                <input
                  value={room.area}
                  onChange={(event) => update(index, { area: event.target.value })}
                  inputMode="decimal"
                  placeholder="0.00"
                  aria-label={t("inventory.units.roomArea")}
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
            );
          })}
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
