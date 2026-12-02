import type { Movement } from '../types';

/**
 * Net sales for a set of movements. Mirrors `salesEffect` in
 * apps/api/src/modules/inventory/profitability-calculations.ts, which the owner's Profit and Finance
 * views use: customer returns (`return_in`) take units and revenue back on the day they are recorded.
 */
export function salesTotals(movements: Movement[]) {
  const activity = movements.filter((movement) => movement.type === 'sale' || movement.type === 'return_in');
  let unitsSold = 0, unitsReturned = 0, salesCents = 0, returnsCents = 0;
  for (const movement of activity) {
    if (movement.type === 'sale') { unitsSold += movement.quantity; salesCents += movement.saleTotalCents ?? 0; }
    else { unitsReturned += movement.quantity; returnsCents += movement.saleTotalCents ?? 0; }
  }
  return {
    activity,
    unitsSold, unitsReturned, netUnits: unitsSold - unitsReturned,
    salesCents, returnsCents, netSalesCents: salesCents - returnsCents,
  };
}
