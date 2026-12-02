import { describe, expect, it } from 'vitest';
import type { Movement } from '../types';
import { salesTotals } from './sales-totals';

const movement = (type: Movement['type'], quantity: number, unitPriceCents: number | null, id = `${type}-${quantity}`): Movement => ({
  id, itemId: 'item', locationId: 'shop', destinationLocationId: null, type, quantity, movementDate: '2026-12-01', reference: null,
  unitPriceCents, saleTotalCents: unitPriceCents === null ? null : unitPriceCents * quantity, unitCostCents: null, costTotalCents: null,
  supplierId: null, relatedMovementId: null, stockCountId: null, note: null, createdAt: '2026-12-01T10:00:00.000Z',
  item: null, location: null, destination: null, sign: type === 'sale' ? -1 : 1,
});

describe('salesTotals (mirrors salesEffect in the API profitability report)', () => {
  it('subtracts customer returns from units and revenue, as the owner sees it', () => {
    const totals = salesTotals([movement('sale', 5, 2_000), movement('return_in', 2, 2_000)]);
    expect(totals).toMatchObject({ unitsSold: 5, unitsReturned: 2, netUnits: 3, salesCents: 10_000, returnsCents: 4_000, netSalesCents: 6_000 });
    expect(totals.activity).toHaveLength(2);
  });

  it('ignores stock movements that are not sales or returns', () => {
    const totals = salesTotals([movement('purchase', 10, null), movement('damage', 1, null), movement('return_out', 1, null), movement('sale', 1, 500)]);
    expect(totals.activity.map((m) => m.type)).toEqual(['sale']);
    expect(totals.netSalesCents).toBe(500);
  });

  it('counts units but no money for sales and returns without a recorded price', () => {
    expect(salesTotals([movement('sale', 3, null), movement('return_in', 1, null)])).toMatchObject({ netUnits: 2, netSalesCents: 0 });
  });
});
