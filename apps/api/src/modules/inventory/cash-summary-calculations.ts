import { saleValue } from './net-sales.js';

type CashSummaryLocation = { id: string; name: string };
/** One sale or customer-return movement at a shop, with the payment or refund note of the record it belongs to. */
type PaymentRecord = {
  locationId: string;
  /** The checkout sale or the return it is part of; a record made one item at a time is its own movement. */
  recordId: string;
  type: string;
  method: string | null;
  unitPriceCents: number | null;
  quantity: number;
  correctsMovementId?: string | null;
};

const saleMethods = new Map<string, 'cash' | 'momo' | 'unpaid'>([
  ['cash', 'cash'], ['momo', 'momo'], ['unpaid', 'unpaid'],
]);
const refundMethods = new Map<string, 'cash' | 'momo' | 'storeCredit' | 'notRefunded'>([
  ['cash', 'cash'], ['momo', 'momo'], ['store_credit', 'storeCredit'], ['none', 'notRefunded'],
]);

/**
 * Splits each shop's net sales for one day by how the money was noted. Amounts come from the net-sales
 * rule, so a shop's sales minus its refunds here always equals its net sales in Profit for that day.
 */
export function buildCashSummary(locations: readonly CashSummaryLocation[], records: readonly PaymentRecord[]) {
  const summaries = locations.map(({ id, name }) => ({
    locationId: id,
    locationName: name,
    sales: { cash: 0, momo: 0, unpaid: 0, notRecorded: 0 },
    refunds: { cash: 0, momo: 0, storeCredit: 0, notRefunded: 0, notRecorded: 0 },
    saleIds: new Set<string>(),
    returnIds: new Set<string>(),
  }));
  const byLocation = new Map(summaries.map(summary => [summary.locationId, summary]));
  for (const record of records) {
    const summary = byLocation.get(record.locationId);
    const value = saleValue(record);
    if (!summary || !value) continue;
    if (value.correction) {
      // A mistaken sale undone: it was never money in, so it comes off sales under its sale's note.
      summary.sales[saleMethods.get(record.method ?? '') ?? 'notRecorded'] -= value.valueCents;
    } else if (value.direction === -1) {
      summary.refunds[refundMethods.get(record.method ?? '') ?? 'notRecorded'] += value.valueCents;
      summary.returnIds.add(record.recordId);
    } else {
      summary.sales[saleMethods.get(record.method ?? '') ?? 'notRecorded'] += value.valueCents;
      summary.saleIds.add(record.recordId);
    }
  }
  return summaries.map(({ saleIds, returnIds, ...summary }) => ({
    ...summary,
    salesCount: saleIds.size,
    returnsCount: returnIds.size,
    expectedCashCents: summary.sales.cash - summary.refunds.cash,
    expectedMomoCents: summary.sales.momo - summary.refunds.momo,
  }));
}
