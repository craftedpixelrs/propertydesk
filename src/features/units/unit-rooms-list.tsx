import type { TranslateFn } from "@/lib/i18n";
import { roomLabel, type RoomKind } from "@/lib/units/room-catalog";

export function UnitRoomsList({
  rooms,
  totalArea,
  t,
}: {
  rooms: Array<{ id: string; name: string; area: { toString(): string } | string }>;
  totalArea: string;
  t: TranslateFn;
}) {
  const total = Number(totalArea);
  const labelOf = (kind: RoomKind) => t(`inventory.units.roomKinds.${kind}`);
  const meters = (value: { toString(): string } | string) => {
    const amount = Number(value.toString());
    return Number.isFinite(amount) ? amount.toFixed(2) : value.toString();
  };
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="text-left text-xs tracking-wide text-[var(--color-foreground-muted)] uppercase">
          <tr>
            <th className="py-2 pr-3">{t("inventory.units.roomName")}</th>
            <th className="py-2 pr-3 text-right">{t("inventory.units.roomArea")}</th>
            <th className="py-2 text-right">{t("inventory.units.roomShare")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--color-border)]">
          {rooms.map((room) => {
            const area = Number(room.area.toString());
            const share = total > 0 ? (area / total) * 100 : 0;
            return (
              <tr key={room.id}>
                <td className="py-2 pr-3 font-medium">{roomLabel(room.name, labelOf)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{meters(room.area)}</td>
                <td className="py-2 text-right text-[var(--color-foreground-muted)] tabular-nums">
                  {share.toFixed(1)}%
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t border-[var(--color-border)]">
            <td className="py-2 pr-3 font-medium">{t("inventory.units.roomsTotal")}</td>
            <td className="py-2 pr-3 text-right font-semibold tabular-nums">{meters(totalArea)}</td>
            <td className="py-2 text-right font-medium tabular-nums">100%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
