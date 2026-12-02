import type { Currency, LocationType, Movement, MovementType, NetSales, UserRole } from '../types';

const currencyLocale: Record<Currency, string> = {
  GHS: 'en-GH',
  USD: 'en-US',
  NGN: 'en-NG',
  GBP: 'en-GB',
  EUR: 'en-IE',
};

export const roleLabel: Record<UserRole, string> = {
  administrator: 'Administrator',
  inventory_manager: 'Inventory manager',
  shop_attendant: 'Shop attendant',
};

export const placeLabel: Record<LocationType, string> = {
  warehouse: 'Warehouse',
  shop: 'Shop',
};

export const movementMeta: Record<MovementType, { label: string; hint: string }> = {
  purchase: { label: 'Purchase', hint: 'Goods received into a place' },
  transfer: { label: 'Transfer', hint: 'Move stock from one place to another' },
  return_in: { label: 'Customer return', hint: 'Return stock against its original sale' },
  return_out: { label: 'Return to supplier', hint: 'Goods sent back to the supplier' },
  damage: { label: 'Damaged stock', hint: 'Stock written off as damaged' },
  sale: { label: 'Sale', hint: 'Goods sold at a shop' },
  adjustment_in: { label: 'Count adjustment in', hint: 'Stock added after a physical count' },
  adjustment_out: { label: 'Count adjustment out', hint: 'Stock removed after a physical count' },
};

// Exact decimal-to-cents conversion; a float multiply would lose a cent on values like 1.15.
export function parseMoneyCents(value: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= 2147483647 ? cents : null;
}

export const formatMoney = (cents: number, currency: Currency) =>
  new Intl.NumberFormat(currencyLocale[currency], {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);

/** Sales and customer returns, for listing. Totals come from the API's `snapshot.sales`, never from this list. */
export const isSaleOrReturn = (movement: Pick<Movement, 'type'>) => movement.type === 'sale' || movement.type === 'return_in';

/** Shown until a snapshot carrying `sales` arrives, e.g. while the API is mid-deploy. */
export const noSales: NetSales = { unitsSold: 0, unitsReturned: 0, netUnits: 0, salesCents: 0, returnsCents: 0, netSalesCents: 0 };
