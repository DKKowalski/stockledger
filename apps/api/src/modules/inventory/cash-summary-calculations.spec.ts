import { describe, expect, it } from 'vitest';
import { buildCashSummary } from './cash-summary-calculations.js';
import { netSales } from './net-sales.js';

const shop = { id: 'shop', name: 'Market shop' };
let next = 0;
const sale = (method: string | null, unitPriceCents: number | null, quantity = 1, recordId = `sale-${next++}`) =>
  ({ locationId: shop.id, recordId, type: 'sale', method, unitPriceCents, quantity });
const refund = (method: string | null, unitPriceCents: number, quantity = 1, recordId = `return-${next++}`) =>
  ({ locationId: shop.id, recordId, type: 'return_in', method, unitPriceCents, quantity });

describe('buildCashSummary', () => {
  it('groups sale and refund notes and counts each transaction once', () => {
    expect(buildCashSummary([shop], [
      sale('cash', 800), sale('momo', 550), sale('unpaid', 225), sale(null, 100),
      sale(null, 125, 3), sale(null, null, 2),
      refund('cash', 250), refund('momo', 150), refund('store_credit', 120), refund('none', 90), refund(null, 60),
    ])).toEqual([{
      locationId: shop.id,
      locationName: shop.name,
      sales: { cash: 800, momo: 550, unpaid: 225, notRecorded: 475 },
      refunds: { cash: 250, momo: 150, storeCredit: 120, notRefunded: 90, notRecorded: 60 },
      salesCount: 6,
      returnsCount: 5,
      expectedCashCents: 550,
      expectedMomoCents: 400,
    }]);
  });

  it('counts a checkout or return with several lines as one transaction', () => {
    expect(buildCashSummary([shop], [
      sale('cash', 300, 2, 'checkout'), sale('cash', 450, 1, 'checkout'), refund('cash', 300, 1, 'return'), refund('cash', 450, 1, 'return'),
    ])).toMatchObject([{ sales: { cash: 1_050 }, refunds: { cash: 750 }, salesCount: 1, returnsCount: 1, expectedCashCents: 300 }]);
  });

  it('takes a sale correction off sales under its sale\'s note, never as a refund', () => {
    const correction = { ...refund(null, 125, 2), correctsMovementId: 'mistaken-sale' };
    expect(buildCashSummary([shop], [sale(null, 125, 3), sale('cash', 800), correction])).toMatchObject([{
      sales: { cash: 800, notRecorded: 125 }, refunds: { cash: 0, notRecorded: 0 }, salesCount: 2, returnsCount: 0, expectedCashCents: 800,
    }]);
  });

  it('always reconciles with net sales: sales minus refunds per shop', () => {
    const records = [
      { ...refund(null, 125, 1), correctsMovementId: 'mistaken-sale' },
      sale('cash', 800), sale('momo', 550, 2), sale('unpaid', 225), sale(null, 125, 3), sale(null, null, 2),
      refund('cash', 250), refund('store_credit', 120, 2), refund('none', 90), refund(null, 60),
      { ...sale('cash', 999), type: 'purchase' }, { ...refund('cash', 999), type: 'damage' },
    ];
    const [summary] = buildCashSummary([shop], records);
    const total = (amounts: Record<string, number>) => Object.values(amounts).reduce((sum, cents) => sum + cents, 0);
    expect(total(summary!.sales) - total(summary!.refunds)).toBe(netSales(records).netSalesCents);
  });

  it('preserves negative balances, includes quiet shops, and ignores records outside the supplied locations', () => {
    const quiet = { id: 'quiet', name: 'Quiet shop' };
    expect(buildCashSummary([shop, quiet], [
      refund('cash', 125), refund('momo', 255), { ...sale('cash', 900), locationId: 'outside-scope' },
    ])).toMatchObject([
      { locationId: shop.id, salesCount: 0, returnsCount: 2, expectedCashCents: -125, expectedMomoCents: -255 },
      { locationId: quiet.id, salesCount: 0, returnsCount: 0, expectedCashCents: 0, expectedMomoCents: 0 },
    ]);
  });
});
