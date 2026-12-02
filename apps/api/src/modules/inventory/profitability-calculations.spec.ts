import { describe, expect, it } from 'vitest';
import type { ItemRecord, LocationRecord, MovementRecord } from './inventory-calculations.js';
import { buildProfitability } from './profitability-calculations.js';
import { StockMovementType } from './inventory.types.js';

const item: ItemRecord = {
  id: 'item-1',
  sku: 'RICE-1',
  name: 'Rice',
  category: 'Food',
  unit: 'bag',
  reorderLevel: 5,
  unitCostCents: 1_200,
  sellingPriceCents: 2_000,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const shop: LocationRecord = { id: 'shop-1', name: 'Main shop', type: 'shop' };
const warehouse: LocationRecord = { id: 'warehouse-1', name: 'Main warehouse', type: 'warehouse' };
const allFilters = { days: 30, locationId: null, locationType: null, itemId: null, category: null } as const;

function movement(
  type: StockMovementType,
  quantity: number,
  overrides: Partial<MovementRecord> = {},
): MovementRecord {
  return {
    id: `${type}-${quantity}-${overrides.movementDate ?? '2026-09-20'}`,
    itemId: item.id,
    locationId: shop.id,
    destinationLocationId: null,
    type,
    quantity,
    unitPriceCents: null,
    unitCostCents: null,
    supplierId: null,
    relatedMovementId: null,
    stockCountId: null,
    movementDate: '2026-09-20',
    reference: null,
    note: null,
    createdAt: '2026-09-20T10:00:00.000Z',
    ...overrides,
  };
}

describe('buildProfitability', () => {
  it('reports checkout discounts beside net sales within the selected period and place', () => {
    const report = buildProfitability(
      [item],
      [shop, warehouse],
      [movement(StockMovementType.SALE, 10, { unitPriceCents: 1_800, unitCostCents: 1_200 })],
      allFilters,
      new Date('2026-09-25T12:00:00.000Z'),
      [
        { locationId: shop.id, itemId: item.id, movementDate: '2026-09-20', discountCents: 2_000 },
        { locationId: shop.id, itemId: item.id, movementDate: '2026-07-01', discountCents: 900 },
      ],
    );

    expect(report.summary).toMatchObject({ netSalesCents: 18_000, discountsGivenCents: 2_000, fullPriceSalesCents: 20_000 });
    expect(report.lines[0].discountCents).toBe(2_000);

    const warehouseOnly = buildProfitability([item], [shop, warehouse], [], { ...allFilters, locationId: warehouse.id }, new Date('2026-09-25T12:00:00.000Z'), [
      { locationId: shop.id, itemId: item.id, movementDate: '2026-09-20', discountCents: 2_000 },
    ]);
    expect(warehouseOnly.summary.discountsGivenCents).toBe(0);
  });

  it('subtracts linked customer returns from sales and cost of goods', () => {
    const report = buildProfitability(
      [item],
      [shop],
      [
        movement(StockMovementType.SALE, 5, { unitPriceCents: 2_000, unitCostCents: 1_200 }),
        movement(StockMovementType.RETURN_IN, 2, { unitPriceCents: 2_000, unitCostCents: 1_200, relatedMovementId: 'sale-1' }),
      ],
      allFilters,
      new Date('2026-09-25T12:00:00.000Z'),
    );

    expect(report.summary).toMatchObject({
      netSalesCents: 6_000,
      cogsCents: 3_600,
      grossProfitCents: 2_400,
      marginPercent: 40,
      unitsSold: 5,
      unitsReturned: 2,
      returnsCents: 4_000,
      costCoveragePercent: 100,
    });
    expect(report.trend).toEqual([{ date: '2026-09-20', netSalesCents: 6_000, grossProfitCents: 2_400 }]);
  });

  it('reports uncosted legacy sales without inventing gross profit', () => {
    const report = buildProfitability(
      [item],
      [shop],
      [movement(StockMovementType.SALE, 4, { unitPriceCents: 2_000 })],
      allFilters,
      new Date('2026-09-25T12:00:00.000Z'),
    );

    expect(report.summary).toMatchObject({
      netSalesCents: 8_000,
      costedRevenueCents: 0,
      cogsCents: 0,
      grossProfitCents: 0,
      marginPercent: null,
      costCoveragePercent: 0,
    });
    expect(report.lines[0]?.uncostedSaleUnits).toBe(4);
  });

  it('tracks damage and negative count adjustments as inventory losses', () => {
    const report = buildProfitability(
      [item],
      [shop],
      [
        movement(StockMovementType.DAMAGE, 2, { unitCostCents: 1_200 }),
        movement(StockMovementType.ADJUSTMENT_OUT, 1, { unitCostCents: 1_200, stockCountId: 'count-1' }),
      ],
      allFilters,
      new Date('2026-09-25T12:00:00.000Z'),
    );

    expect(report.summary.inventoryLossCents).toBe(3_600);
  });

  it('separates shop profit from warehouse stock losses', () => {
    const movements = [
      movement(StockMovementType.SALE, 2, { unitPriceCents: 2_000, unitCostCents: 1_200 }),
      movement(StockMovementType.DAMAGE, 1, { locationId: warehouse.id, unitCostCents: 1_200 }),
    ];
    const shopReport = buildProfitability(
      [item], [shop, warehouse], movements,
      { ...allFilters, locationType: 'shop' },
      new Date('2026-09-25T12:00:00.000Z'),
    );
    const warehouseReport = buildProfitability(
      [item], [shop, warehouse], movements,
      { ...allFilters, locationType: 'warehouse' },
      new Date('2026-09-25T12:00:00.000Z'),
    );

    expect(shopReport.summary).toMatchObject({ netSalesCents: 4_000, grossProfitCents: 1_600, inventoryLossCents: 0 });
    expect(warehouseReport.summary).toMatchObject({ netSalesCents: 0, grossProfitCents: 0, inventoryLossCents: 1_200 });
    expect(warehouseReport.trend).toEqual([]);
  });

  it('filters profitability by category and item', () => {
    const oil = { ...item, id: 'item-2', name: 'Oil', category: 'Cooking' };
    const report = buildProfitability(
      [item, oil],
      [shop],
      [
        movement(StockMovementType.SALE, 2, { unitPriceCents: 2_000, unitCostCents: 1_200 }),
        movement(StockMovementType.SALE, 4, { itemId: oil.id, unitPriceCents: 1_000, unitCostCents: 700 }),
      ],
      { ...allFilters, category: 'Cooking', itemId: oil.id },
      new Date('2026-09-25T12:00:00.000Z'),
    );

    expect(report.lines).toHaveLength(1);
    expect(report.lines[0]).toMatchObject({ itemId: oil.id, itemName: 'Oil', netSalesCents: 4_000, grossProfitCents: 1_200 });
  });
});
