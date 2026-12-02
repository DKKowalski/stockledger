import { describe, expect, it } from 'vitest';
import { companyDay, presetRange } from './date-range';

// 23:30 UTC on 31 Jan is already 1 Feb in Lagos (UTC+1).
const lateJan31 = new Date('2026-01-31T23:30:00Z');

describe('date range presets', () => {
  it('takes the business day from the company time zone, not UTC', () => {
    expect(companyDay('UTC', lateJan31)).toBe('2026-01-31');
    expect(companyDay('Africa/Lagos', lateJan31)).toBe('2026-02-01');
  });

  it('resolves today, this month and last month from that business day', () => {
    expect(presetRange('today', 'Africa/Lagos', lateJan31)).toEqual({ from: '2026-02-01', to: '2026-02-01' });
    expect(presetRange('this_month', 'Africa/Lagos', lateJan31)).toEqual({ from: '2026-02-01', to: '2026-02-01' });
    expect(presetRange('last_month', 'Africa/Lagos', lateJan31)).toEqual({ from: '2026-01-01', to: '2026-01-31' });
    expect(presetRange('last_month', 'UTC', new Date('2026-03-15T12:00:00Z'))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
});
