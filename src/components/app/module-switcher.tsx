"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { Check, ChevronDown, Grid3x3 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * Faza 10 — Module Switcher.
 *
 * Prikazuje listu modula koje organizacija ima (uključujući neaktivne i
 * suspendovane sa upozorenjem), i jump-link na prvu navigaciju modula.
 * Nije „prikazuj samo aktivne" jer vlasnik treba jasno da vidi da postoji
 * modul koji može da aktivira.
 */

export interface ModuleSwitcherItem {
  moduleId: string;
  name: string;
  description: string;
  state:
    | "ACTIVE"
    | "SUSPENDED"
    | "INACTIVE"
    | "TRIAL"
    | "SCHEDULED_ACTIVATION"
    | "SCHEDULED_DEACTIVATION";
  active: boolean;
  firstHref: string | null;
  badgeColor?: string;
}

const STATE_LABEL: Record<ModuleSwitcherItem["state"], string> = {
  ACTIVE: "Aktivan",
  TRIAL: "Trial",
  SUSPENDED: "Suspendovan",
  INACTIVE: "Isključen",
  SCHEDULED_ACTIVATION: "Zakazana aktivacija",
  SCHEDULED_DEACTIVATION: "Zakazana deaktivacija",
};

const STATE_TONE: Record<ModuleSwitcherItem["state"], "success" | "info" | "warning" | "neutral" | "brand"> = {
  ACTIVE: "success",
  TRIAL: "info",
  SUSPENDED: "warning",
  INACTIVE: "neutral",
  SCHEDULED_ACTIVATION: "brand",
  SCHEDULED_DEACTIVATION: "warning",
};

export function ModuleSwitcher({
  items,
  className,
}: {
  items: ModuleSwitcherItem[];
  className?: string;
}) {
  const pathname = usePathname();
  const current = useMemo(() => {
    // Nađi modul koji sadrži pathname kroz svoju firstHref ili zajednički
    // prefix — fallback je prvi modul koji je aktivan.
    for (const item of items) {
      if (!item.firstHref) continue;
      if (pathname === item.firstHref || pathname.startsWith(item.firstHref + "/")) {
        return item;
      }
      const prefix = item.firstHref.split("?")[0] ?? item.firstHref;
      if (pathname.startsWith(prefix + "/")) return item;
    }
    return items.find((i) => i.active) ?? items[0] ?? null;
  }, [items, pathname]);

  const hasItems = items.length > 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn("min-w-0 gap-2", className)}
          disabled={!hasItems}
        >
          <Grid3x3 aria-hidden className="size-4 text-[var(--color-foreground-muted)]" />
          <span className="truncate text-left">
            {current?.name ?? "Moduli"}
          </span>
          <ChevronDown aria-hidden className="size-4 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Moduli organizacije</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.map((item) => {
          const isCurrent = current?.moduleId === item.moduleId;
          const href = item.firstHref ?? "#";
          const disabled = !item.active || !item.firstHref;
          return (
            <DropdownMenuItem
              key={item.moduleId}
              asChild={!disabled}
              disabled={disabled}
              className="flex flex-col items-start gap-1 py-2"
            >
              {disabled ? (
                <ModuleRow item={item} isCurrent={isCurrent} />
              ) : (
                <Link href={href}>
                  <ModuleRow item={item} isCurrent={isCurrent} />
                </Link>
              )}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ModuleRow({
  item,
  isCurrent,
}: {
  item: ModuleSwitcherItem;
  isCurrent: boolean;
}) {
  return (
    <div className="flex w-full flex-col gap-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium">{item.name}</span>
        <div className="flex items-center gap-1">
          <Badge tone={STATE_TONE[item.state]} className="text-[10px]">
            {STATE_LABEL[item.state]}
          </Badge>
          {isCurrent ? (
            <Check aria-hidden className="size-3.5 text-[var(--color-brand-700)]" />
          ) : null}
        </div>
      </div>
      {item.description ? (
        <span className="text-[11px] leading-snug text-[var(--color-foreground-muted)] line-clamp-2">
          {item.description}
        </span>
      ) : null}
    </div>
  );
}
