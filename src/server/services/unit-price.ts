import Decimal from "decimal.js";

type MoneyLike = { toString(): string } | null | undefined;

/** Total list price is area × the entered price per square meter. */
export function totalFromPricePerSquareMeter(pricePerM2: Decimal, area: Decimal): Decimal {
  return pricePerM2.mul(area).toDecimalPlaces(2);
}

/** Final price shown and stored: area × price per m² when that price exists. */
export function listedUnitTotal(unit: {
  totalArea: MoneyLike;
  pricePerSquareMeter: MoneyLike;
  finalPrice: MoneyLike;
  basePrice: MoneyLike;
}): Decimal | null {
  if (unit.pricePerSquareMeter && unit.totalArea) {
    const area = new Decimal(unit.totalArea.toString());
    if (!area.isZero()) {
      return totalFromPricePerSquareMeter(new Decimal(unit.pricePerSquareMeter.toString()), area);
    }
  }
  const fallback = unit.finalPrice ?? unit.basePrice;
  return fallback ? new Decimal(fallback.toString()) : null;
}
