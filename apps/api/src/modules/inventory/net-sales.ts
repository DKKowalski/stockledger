import { StockMovementType } from './inventory.types.js';

type PricedMovement = { type: string; quantity: number; unitPriceCents: number | null };

/**
 * The one definition of net sales. A sale adds its recorded price; a customer return takes the original
 * price back on the day the return is recorded. Every sales figure is built from this: Profit, Finance, the
 * shop's period totals on the snapshot, the daily cash summary and each movement's sale total. Do not
 * re-add sales anywhere else, including in the web app.
 */
export function saleValue(movement: PricedMovement) {
  if (movement.type !== StockMovementType.SALE && movement.type !== StockMovementType.RETURN_IN) return null;
  return {
    direction: movement.type === StockMovementType.SALE ? 1 as const : -1 as const,
    valueCents: movement.unitPriceCents === null ? 0 : movement.unitPriceCents * movement.quantity,
  };
}

/** A sale's or customer return's recorded total, or null for other movements and unpriced ones. */
export function saleTotalCents(movement: PricedMovement) {
  return saleValue(movement) && movement.unitPriceCents !== null ? movement.unitPriceCents * movement.quantity : null;
}

export type NetSales = ReturnType<typeof netSales>;

export function netSales(movements: readonly PricedMovement[]) {
  let unitsSold = 0, unitsReturned = 0, salesCents = 0, returnsCents = 0;
  for (const movement of movements) {
    const value = saleValue(movement);
    if (!value) continue;
    if (value.direction === 1) { unitsSold += movement.quantity; salesCents += value.valueCents; }
    else { unitsReturned += movement.quantity; returnsCents += value.valueCents; }
  }
  return {
    unitsSold, unitsReturned, netUnits: unitsSold - unitsReturned,
    salesCents, returnsCents, netSalesCents: salesCents - returnsCents,
  };
}
