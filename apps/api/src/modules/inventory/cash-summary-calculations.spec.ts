import { describe, expect, it } from 'vitest';
import { buildCashSummary } from './cash-summary-calculations.js';

const shop = { id: 'shop', name: 'Market shop' };
const sale = (method: string | null, unitCents: number | null, quantity = 1) =>
  ({ locationId: shop.id, isReturn: false, method, unitCents, quantity });
const refund = (method: string | null, unitCents: number) =>
  ({ locationId: shop.id, isReturn: true, method, unitCents, quantity: 1 });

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
