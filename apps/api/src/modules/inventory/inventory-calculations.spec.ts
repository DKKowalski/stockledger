import { describe, expect, it } from 'vitest';
import { buildSnapshot, lowestBalanceFrom, stockChange, withoutCosts, type ItemRecord, type LocationRecord, type MovementRecord } from './inventory-calculations.js';
import { MOVEMENT_SIGN, StockMovementType } from './inventory.types.js';

const warehouse: LocationRecord = { id: 'warehouse', name: 'Main warehouse', type: 'warehouse' };
const shop: LocationRecord = { id: 'shop', name: 'Main shop', type: 'shop' };
const item: ItemRecord = {
  id: 'item-1',
  sku: 'SKU-1',
  name: 'Rice',
  category: 'Grocery',
  unit: 'bag',
  reorderLevel: 10,
  unitCostCents: 1250,
  sellingPriceCents: null,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const movement = (
  type: StockMovementType,
  quantity: number,
  locationId = warehouse.id,
  destinationLocationId: string | null = null,
): MovementRecord => ({
  id: `${type}-${locationId}-${quantity}`,
  itemId: item.id,
  locationId,
  destinationLocationId,
  type,
  quantity,
  unitPriceCents: null,
  unitCostCents: null,
  supplierId: null,
  relatedMovementId: null,
  stockCountId: null,
  movementDate: '2026-09-10',
  reference: null,
  note: null,
  createdAt: '2026-09-10T10:00:00.000Z',
});

describe('buildSnapshot', () => {
  it('keeps a separate closing balance for each place', () => {
    const snapshot = buildSnapshot(
      [item],
      [warehouse, shop],
      [{ locationId: warehouse.id, itemId: item.id, openingStock: 20 }],
      [
        movement(StockMovementType.PURCHASE, 12),
        movement(StockMovementType.RETURN_IN, 3),
        movement(StockMovementType.TRANSFER, 8, warehouse.id, shop.id),
        movement(StockMovementType.RETURN_OUT, 2),
        movement(StockMovementType.DAMAGE, 1),
      ],
      30,
      null,
      new Date('2026-09-16T12:00:00.000Z'),
    );

    const atWarehouse = snapshot.positions.find((position) => position.location.id === warehouse.id);
    const atShop = snapshot.positions.find((position) => position.location.id === shop.id);
    expect(atWarehouse).toMatchObject({ closing: 24, valueCents: 30_000 });
    expect(atShop).toMatchObject({ closing: 8, valueCents: 10_000, opening: 0 });
    expect(snapshot.summary.closingUnits).toBe(32);
  });

  it('shows every item when a single place is selected, including an empty line', () => {
    const snapshot = buildSnapshot(
      [item],
      [warehouse, shop],
      [{ locationId: warehouse.id, itemId: item.id, openingStock: 5 }],
      [],
      30,
      shop.id,
      new Date('2026-09-16T12:00:00.000Z'),
    );

    expect(snapshot.positions).toHaveLength(1);
    expect(snapshot.positions[0]).toMatchObject({ closing: 0, isLowStock: false, location: { id: shop.id } });
  });

  it('counts only recent transfers out of the selected place', () => {
    const old = { ...movement(StockMovementType.TRANSFER, 6, warehouse.id, shop.id), movementDate: '2026-06-01' };
    const recent = movement(StockMovementType.TRANSFER, 4, warehouse.id, shop.id);
    const snapshot = buildSnapshot(
      [item],
      [warehouse],
      [{ locationId: warehouse.id, itemId: item.id, openingStock: 20 }],
      [old, recent],
      30,
      warehouse.id,
      new Date('2026-09-16T12:00:00.000Z'),
    );

    expect(snapshot.positions[0]?.transferredOut).toBe(10);
    expect(snapshot.positions[0]?.outLastPeriod).toBe(4);
  });

  it('reduces only the shop that recorded the sale', () => {
    const snapshot = buildSnapshot(
      [item],
      [warehouse, shop],
      [{ locationId: warehouse.id, itemId: item.id, openingStock: 20 }],
      [
        movement(StockMovementType.TRANSFER, 8, warehouse.id, shop.id),
        movement(StockMovementType.SALE, 3, shop.id),
      ],
      30,
      null,
      new Date('2026-09-16T12:00:00.000Z'),
    );

    const atWarehouse = snapshot.positions.find((position) => position.location.id === warehouse.id);
    const atShop = snapshot.positions.find((position) => position.location.id === shop.id);
    expect(atWarehouse).toMatchObject({ closing: 12, sales: 0 });
    expect(atShop).toMatchObject({ closing: 5, sales: 3, outLastPeriod: 3 });
    expect(snapshot.summary.closingUnits).toBe(17);
  });

  it("gives each place its own net sales, so an owner selling for one shop sees that shop's totals", () => {
    const branch: LocationRecord = { id: 'branch', name: 'Branch', type: 'shop' };
    const priced = (type: StockMovementType, quantity: number, locationId: string, unitPriceCents: number): MovementRecord =>
      ({ ...movement(type, quantity, locationId), id: `${type}-${locationId}`, unitPriceCents });
    const snapshot = buildSnapshot(
      [item],
      [warehouse, shop, branch],
      [{ locationId: shop.id, itemId: item.id, openingStock: 10 }, { locationId: branch.id, itemId: item.id, openingStock: 10 }],
      [
        priced(StockMovementType.SALE, 3, shop.id, 500),
        priced(StockMovementType.RETURN_IN, 1, shop.id, 500),
        priced(StockMovementType.SALE, 2, branch.id, 700),
      ],
      30,
      null,
      new Date('2026-09-16T12:00:00.000Z'),
    );

    expect(snapshot.salesByLocation[shop.id]).toMatchObject({ unitsSold: 3, unitsReturned: 1, netSalesCents: 1000 });
    expect(snapshot.salesByLocation[branch.id]).toMatchObject({ unitsSold: 2, unitsReturned: 0, netSalesCents: 1400 });
    expect(snapshot.salesByLocation[warehouse.id]).toMatchObject({ netSalesCents: 0 });
    expect(snapshot.sales.netSalesCents).toBe(2400);
  });
});

describe('lowestBalanceFrom', () => {
  const dated = (type: StockMovementType, quantity: number, movementDate: string, locationId = warehouse.id, destinationLocationId: string | null = null) => ({
    ...movement(type, quantity, locationId, destinationLocationId),
    id: `${type}-${movementDate}-${quantity}`,
    movementDate,
  });
  const opening = [{ locationId: warehouse.id, itemId: item.id, openingStock: 0 }];

  it('rejects a backdated sale that only fits because of a later receipt', () => {
    const movements = [dated(StockMovementType.PURCHASE, 10, '2026-09-20')];
    expect(lowestBalanceFrom(opening, movements, item.id, warehouse.id, '2026-09-10')).toBe(0);
    expect(lowestBalanceFrom(opening, movements, item.id, warehouse.id, '2026-09-20')).toBe(10);
  });

  it('keeps room for later outbound movements', () => {
    const movements = [
      dated(StockMovementType.PURCHASE, 10, '2026-09-01'),
      dated(StockMovementType.DAMAGE, 8, '2026-09-15'),
    ];
    expect(lowestBalanceFrom(opening, movements, item.id, warehouse.id, '2026-09-05')).toBe(2);
  });

  it('counts a transfer at both places', () => {
    const movements = [
      dated(StockMovementType.PURCHASE, 6, '2026-09-01'),
      dated(StockMovementType.TRANSFER, 4, '2026-09-02', warehouse.id, shop.id),
    ];
    expect(lowestBalanceFrom(opening, movements, item.id, warehouse.id, '')).toBe(0);
    expect(lowestBalanceFrom(opening, movements, item.id, shop.id, '2026-09-02')).toBe(4);
  });
});

describe('withoutCosts', () => {
  it('removes unit costs and stock value from a shop snapshot', () => {
    const purchase = { ...movement(StockMovementType.PURCHASE, 4, shop.id), unitCostCents: 900 };
    const snapshot = withoutCosts(buildSnapshot([item], [shop], [], [purchase], 30, shop.id, new Date('2026-09-16T12:00:00.000Z')));
    expect(snapshot.items[0]!.unitCostCents).toBe(0);
    expect(snapshot.summary.stockValueCents).toBe(0);
    expect(snapshot.positions[0]).toMatchObject({ closing: 4, valueCents: 0, item: { unitCostCents: 0 } });
    expect(snapshot.movements[0]).toMatchObject({ unitCostCents: null, costTotalCents: null, item: { unitCostCents: 0 } });
  });
});

describe('the stock rule', () => {
  it('gives the same on-hand balance in the snapshot, the stock guard and per-movement changes, for every movement type', () => {
    const types = Object.keys(MOVEMENT_SIGN) as StockMovementType[];
    const movements = types.flatMap((type, index) => [
      movement(type, index + 1, warehouse.id, type === StockMovementType.TRANSFER ? shop.id : null),
      movement(type, index + 2, shop.id, type === StockMovementType.TRANSFER ? warehouse.id : null),
    ]);
    const stocks = [{ itemId: item.id, locationId: warehouse.id, openingStock: 50 }, { itemId: item.id, locationId: shop.id, openingStock: 40 }];
    const snapshot = buildSnapshot([item], [warehouse, shop], stocks, movements, 30, null, new Date('2026-09-16T12:00:00.000Z'));
    for (const place of [warehouse, shop]) {
      const opening = stocks.find(stock => stock.locationId === place.id)!.openingStock;
      const fromChanges = opening + movements.reduce((sum, entry) => sum + stockChange(entry, place.id), 0);
      expect(snapshot.positions.find(position => position.location.id === place.id)!.closing).toBe(fromChanges);
      expect(lowestBalanceFrom(stocks, movements, item.id, place.id, '9999-12-31')).toBe(fromChanges);
    }
  });

  it('moves a transfer out of its source and into its destination', () => {
    const transfer = movement(StockMovementType.TRANSFER, 4, warehouse.id, shop.id);
    expect(stockChange(transfer, warehouse.id)).toBe(-4);
    expect(stockChange(transfer, shop.id)).toBe(4);
    expect(stockChange(movement(StockMovementType.SALE, 3, shop.id), shop.id)).toBe(-3);
    expect(stockChange(movement(StockMovementType.SALE, 3, shop.id), warehouse.id)).toBe(0);
  });
});
