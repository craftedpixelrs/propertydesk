import type { TranslateFn, TranslationKey } from "@/lib/i18n";

/**
 * Prevodi za korake iz šablona. `templateKey` ima tačke (npr.
 * `land.contracts`), a prevodi u `process.stepName_` imaju iste
 * ključeve sa tačkama zamenjenim nizovima u konačnoj ključnoj putanji.
 */

function keyToI18n(templateKey: string): string {
  return templateKey.replace(/\./g, "_");
}

export function stepLabel(
  step: { templateKey: string | null; name: string },
  t: TranslateFn,
): string {
  if (!step.templateKey) return step.name;
  const key = `process.stepName_.${keyToI18n(step.templateKey)}` as TranslationKey;
  const value = t(key);
  return value === key ? step.name : value;
}

export function stepDescription(
  step: { templateKey: string | null; description: string | null },
  t: TranslateFn,
): string | null {
  if (step.description && step.description.trim()) return step.description;
  if (!step.templateKey) return null;
  const key = `process.stepDesc_.${keyToI18n(step.templateKey)}` as TranslationKey;
  const value = t(key);
  return value === key ? null : value;
}

export function itemLabel(
  item: { templateKey: string | null; label: string },
  t: TranslateFn,
): string {
  if (!item.templateKey) return item.label;
  const key = `process.itemLabel_.${keyToI18n(item.templateKey)}` as TranslationKey;
  const value = t(key);
  return value === key ? item.label : value;
}

/**
 * Naziv faze projekta (`phase-1`..`phase-5`). Ključevi u i18n fajlu
 * zadržavaju crticu — ulaze kao string-ključevi u nested mapu.
 */
export function phaseLabel(phaseKey: string, t: TranslateFn): string {
  const key = `process.phases.name_.${phaseKey}` as TranslationKey;
  const value = t(key);
  return value === key ? phaseKey : value;
}
