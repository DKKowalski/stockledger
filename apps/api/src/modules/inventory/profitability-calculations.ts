import { movementCost } from './prospective-costing.js';
import { StockMovementType } from './inventory.types.js';
import type { ItemRecord, LocationRecord, MovementRecord } from './inventory-calculations.js';

type ProfitLine = {
  itemId: string;
  itemName: string;
  locationId: string;
  locationName: string;
  unitsSold: number;
  unitsReturned: number;
  returnsCents: number;
  netSalesCents: number;
  costedRevenueCents: number;
  cogsCents: number;
  grossProfitCents: number;
  marginPercent: number | null;
  uncostedSaleUnits: number;
  discountCents: number;
};

/**
 * The one definition of net sales. A sale adds its recorded price; a customer return takes the
 * original price back on the day the return is recorded. Only movements with a known cost count
 * toward costed revenue and COGS. The shop screens mirror this in apps/web/src/lib/sales-totals.ts.
 */
export function salesEffect(movement: MovementRecord) {
  if (movement.type !== StockMovementType.SALE && movement.type !== StockMovementType.RETURN_IN) return null;
  const direction = movement.type === StockMovementType.SALE ? 1 : -1;
  const valueCents = movement.unitPriceCents === null ? 0 : movement.unitPriceCents * movement.quantity;
  const costed = movement.unitPriceCents !== null && movement.unitCostCents !== null;
  return { direction, valueCents, costed, costCents: costed ? movementCost(movement)! : 0 };
}

// Automatic box and quantity discounts recorded on each checkout sale line.
export type SaleDiscount = { locationId: string; itemId: string; movementDate: string; discountCents: number };

export type ProfitabilityFilters = {
  days: number;
  from?: string;
  to?: string;
  locationId: string | null;
  locationType: LocationRecord['type'] | null;
  itemId: string | null;
  category: string | null;
};

export function buildProfitability(
  items: readonly ItemRecord[],
  locations: readonly LocationRecord[],
  movements: readonly MovementRecord[],
  filters: ProfitabilityFilters,
  now = new Date(),
  discounts: readonly SaleDiscount[] = [],
) {
  const { days, locationId, locationType, itemId, category } = filters;
  const periodStart = new Date(now);
  periodStart.setUTCDate(periodStart.getUTCDate() - days);
  const startDate = filters.from ?? periodStart.toISOString().slice(0, 10);
  const endDate = filters.to ?? now.toISOString().slice(0, 10);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const locationById = new Map(locations.map((location) => [location.id, location]));
  const inScope = (entry: { movementDate: string; locationId: string; itemId: string }) => {
    const item = itemById.get(entry.itemId);
    const location = locationById.get(entry.locationId);
    return entry.movementDate >= startDate && entry.movementDate <= endDate
      && (!locationId || entry.locationId === locationId)
      && (!locationType || location?.type === locationType)
      && (!itemId || entry.itemId === itemId)
      && (!category || item?.category === category);
  };
  const relevant = movements.filter(inScope);
  const lines = new Map<string, ProfitLine>();

  const lineFor = (movement: Pick<MovementRecord, 'locationId' | 'itemId'>) => {
    const key = `${movement.locationId}:${movement.itemId}`;
    const existing = lines.get(key);
    if (existing) return existing;
    const line: ProfitLine = {
      itemId: movement.itemId,
      itemName: itemById.get(movement.itemId)?.name ?? 'Deleted item',
      locationId: movement.locationId,
      locationName: locationById.get(movement.locationId)?.name ?? 'Unknown place',
      unitsSold: 0,
      unitsReturned: 0,
      returnsCents: 0,
      netSalesCents: 0,
      costedRevenueCents: 0,
      cogsCents: 0,
      grossProfitCents: 0,
      marginPercent: null,
      uncostedSaleUnits: 0,
      discountCents: 0,
    };
    lines.set(key, line);
    return line;
  };

  for (const movement of relevant) {
    const effect = salesEffect(movement);
    if (!effect) continue;
    const line = lineFor(movement);
    const { direction, valueCents } = effect;
    if (direction === 1) line.unitsSold += movement.quantity;
    else { line.unitsReturned += movement.quantity; line.returnsCents += valueCents; }
    line.netSalesCents += direction * valueCents;
    if (effect.costed) {
      line.costedRevenueCents += direction * valueCents;
      line.cogsCents += direction * effect.costCents;
    } else if (direction === 1) {
      line.uncostedSaleUnits += movement.quantity;
    }
  }

  for (const discount of discounts) {
    if (inScope(discount)) lineFor(discount).discountCents += discount.discountCents;
  }

  const presentedLines = [...lines.values()].map((line) => {
    const grossProfitCents = line.costedRevenueCents - line.cogsCents;
    return {
      ...line,
      grossProfitCents,
      marginPercent: line.costedRevenueCents > 0 ? Math.round((grossProfitCents / line.costedRevenueCents) * 10_000) / 100 : null,
    };
  }).sort((left, right) => right.grossProfitCents - left.grossProfitCents || left.itemName.localeCompare(right.itemName));

  const totalSaleUnits = presentedLines.reduce((total, line) => total + line.unitsSold, 0);
  const uncostedSaleUnits = presentedLines.reduce((total, line) => total + line.uncostedSaleUnits, 0);
  const netSalesCents = presentedLines.reduce((total, line) => total + line.netSalesCents, 0);
  const costedRevenueCents = presentedLines.reduce((total, line) => total + line.costedRevenueCents, 0);
  const cogsCents = presentedLines.reduce((total, line) => total + line.cogsCents, 0);
  const discountsGivenCents = presentedLines.reduce((total, line) => total + line.discountCents, 0);
  const grossProfitCents = costedRevenueCents - cogsCents;
  const inventoryLossCents = relevant
    .filter((movement) => movement.type === StockMovementType.DAMAGE || movement.type === StockMovementType.ADJUSTMENT_OUT)
    .reduce((total, movement) => total + (movement.unitCostCents === null ? 0 : movementCost(movement)!), 0);

  const profitMovements = relevant.filter((movement) => movement.type === StockMovementType.SALE || movement.type === StockMovementType.RETURN_IN);
  const trend = [...new Set(profitMovements.map((movement) => movement.movementDate))].sort().map((date) => {
    const day = relevant.filter((movement) => movement.movementDate === date);
    let sales = 0;
    let costedRevenue = 0;
    let cost = 0;
    for (const movement of day) {
      const effect = salesEffect(movement);
      if (!effect) continue;
      sales += effect.direction * effect.valueCents;
      if (effect.costed) {
        costedRevenue += effect.direction * effect.valueCents;
        cost += effect.direction * effect.costCents;
      }
    }
    return { date, netSalesCents: sales, grossProfitCents: costedRevenue - cost };
  });

  return {
    periodDays: days,
    startDate,
    endDate,
    locationId,
    locationType,
    itemId,
    category,
    summary: {
      netSalesCents,
      discountsGivenCents,
      fullPriceSalesCents: netSalesCents + discountsGivenCents,
      costedRevenueCents,
      cogsCents,
      grossProfitCents,
      marginPercent: costedRevenueCents > 0 ? Math.round((grossProfitCents / costedRevenueCents) * 10_000) / 100 : null,
      inventoryLossCents,
      costCoveragePercent: totalSaleUnits > 0 ? Math.round(((totalSaleUnits - uncostedSaleUnits) / totalSaleUnits) * 10_000) / 100 : 100,
      unitsSold: totalSaleUnits,
      uncostedSaleUnits,
      unitsReturned: presentedLines.reduce((total, line) => total + line.unitsReturned, 0),
      returnsCents: presentedLines.reduce((total, line) => total + line.returnsCents, 0),
    },
    lines: presentedLines,
    trend,
  };
}
