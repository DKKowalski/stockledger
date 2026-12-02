import { describe, expect, it } from 'vitest';
import { netSales, saleTotalCents, saleValue } from './net-sales.js';

const movement = (type: string, quantity: number, unitPriceCents: number | null) => ({ type, quantity, unitPriceCents });

describe('net sales', () => {
  it('adds sales and takes customer returns back at their recorded price', () => {
    expect(netSales([movement('sale', 5, 2_000), movement('return_in', 2, 2_000)])).toEqual({
      unitsSold: 5, unitsReturned: 2, netUnits: 3, salesCents: 10_000, returnsCents: 4_000, netSalesCents: 6_000,
    });
  });

  it('ignores stock movements that are not sales or customer returns', () => {
    const stockOnly = ['purchase', 'transfer', 'return_out', 'damage', 'adjustment_in', 'adjustment_out'];
    for (const type of stockOnly) expect(saleValue(movement(type, 3, 100))).toBeNull();
    expect(netSales([...stockOnly.map(type => movement(type, 3, 100)), movement('sale', 1, 500)])).toMatchObject({ unitsSold: 1, netSalesCents: 500 });
  });

  it('counts units with no recorded price but adds no money for them', () => {
    expect(netSales([movement('sale', 3, null), movement('return_in', 1, null)])).toMatchObject({ netUnits: 2, netSalesCents: 0 });
  });

  it('takes a sale correction off sales, not as a customer return', () => {
    const correction = { ...movement('return_in', 2, 2_000), correctsMovementId: 'mistaken-sale' };
    expect(netSales([movement('sale', 5, 2_000), correction, movement('return_in', 1, 2_000)])).toEqual({
      unitsSold: 3, unitsReturned: 1, netUnits: 2, salesCents: 6_000, returnsCents: 2_000, netSalesCents: 4_000,
    });
    expect(saleValue(correction)).toMatchObject({ direction: -1, correction: true });
    expect(saleValue(movement('return_in', 1, 100))).toMatchObject({ correction: false });
  });

  it('gives a sale total only to priced sales and returns', () => {
    expect(saleTotalCents(movement('sale', 3, 250))).toBe(750);
    expect(saleTotalCents(movement('return_in', 2, 250))).toBe(500);
    expect(saleTotalCents(movement('sale', 3, null))).toBeNull();
    expect(saleTotalCents(movement('purchase', 3, 250))).toBeNull();
  });
});
