type CashSummaryLocation = { id: string; name: string };
type PaymentRecord = {
  locationId: string;
  isReturn: boolean;
  method: string | null;
  unitCents: number | null;
  quantity: number;
};

const saleMethods = new Map<string, 'cash' | 'momo' | 'unpaid'>([
  ['cash', 'cash'], ['momo', 'momo'], ['unpaid', 'unpaid'],
]);
const refundMethods = new Map<string, 'cash' | 'momo' | 'storeCredit' | 'notRefunded'>([
  ['cash', 'cash'], ['momo', 'momo'], ['store_credit', 'storeCredit'], ['none', 'notRefunded'],
]);

export function buildCashSummary(locations: readonly CashSummaryLocation[], records: readonly PaymentRecord[]) {
  const summaries = locations.map(({ id, name }) => ({
    locationId: id,
    locationName: name,
    sales: { cash: 0, momo: 0, unpaid: 0, notRecorded: 0 },
    refunds: { cash: 0, momo: 0, storeCredit: 0, notRefunded: 0, notRecorded: 0 },
    salesCount: 0,
    returnsCount: 0,
  }));
  const byLocation = new Map(summaries.map(summary => [summary.locationId, summary]));
  for (const record of records) {
    const summary = byLocation.get(record.locationId);
    if (!summary) continue;
    const cents = (record.unitCents ?? 0) * record.quantity;
    if (record.isReturn) {
      const method = refundMethods.get(record.method ?? '') ?? 'notRecorded';
      summary.refunds[method] += cents;
      summary.returnsCount += 1;
    } else {
      const method = saleMethods.get(record.method ?? '') ?? 'notRecorded';
      summary.sales[method] += cents;
      summary.salesCount += 1;
    }
  }
  return summaries.map(summary => ({
    ...summary,
    expectedCashCents: summary.sales.cash - summary.refunds.cash,
    expectedMomoCents: summary.sales.momo - summary.refunds.momo,
  }));
}
