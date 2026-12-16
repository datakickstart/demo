import { describe, expect, it } from 'vitest';
import {
  dailyTrend,
  delta,
  lookupPrice,
  normalizeModel,
  periodDays,
  project,
  summarizeCosts,
  tokenCost,
} from './costs';
import type { CostRow, Scenario, TokenRow } from './costs';

const row: TokenRow = {
  model: 'claude-sonnet-4-6',
  endpoint: 'system.ai.sonnet',
  client: 'Code',
  requester: 'demo',
  input_tokens: 2_000_000,
  output_tokens: 100_000,
  requests: 12,
  missing_requests: 2,
  freshness: '2026-12-15',
  kind: 'detail',
  total_groups: 1,
};
const scenario: Scenario = { scope: { type: 'all', value: '' }, current: row.model, replacement: 'gpt-5-mini' };

describe('prices and token costs', () => {
  it('normalizes UC and serving names', () => expect(normalizeModel(' SYSTEM.AI.databricks-GPT-5 ')).toBe('gpt-5'));
  it('looks up aliases', () => expect(lookupPrice('system.ai.gemini-2.5-pro').input).toBe(1.25));
  it('rejects an unknown model rather than inventing a price', () =>
    expect(() => lookupPrice('unknown')).toThrow('No price'));
  it('uses both zero-valued overrides', () =>
    expect(lookupPrice('gpt-5', { 'gpt-5': { input: 0, output: 0 } })).toEqual({ input: 0, output: 0 }));
  it('applies canonical override to an alias', () =>
    expect(lookupPrice('gemini-2.5-pro', { 'gemini-2-5-pro': { input: 2, output: 3 } }).output).toBe(3));
  it('allows an explicit unknown-model override', () =>
    expect(lookupPrice('unknown', { unknown: { input: 4, output: 8 } }).input).toBe(4));
  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid price %s', (input) => {
    expect(() => lookupPrice('gpt-5', { 'gpt-5': { input, output: 1 } })).toThrow('non-negative');
  });
  it('prices input and output separately per million', () =>
    expect(tokenCost(2_000_000, 100_000, { input: 3, output: 15 })).toBe(7.5));
  it('rejects negative tokens', () => expect(() => tokenCost(-1, 0, { input: 1, output: 1 })).toThrow('Token'));
});

describe('model swap projection', () => {
  it('projects cost, signed delta, percentage and 30-day run rate', () => {
    expect(project([row], scenario, 15)).toMatchObject({
      current: 7.5,
      projected: 0.7,
      absolute: -6.8,
      monthlyCurrent: 15,
      monthlyProjected: 1.4,
      missing: 2,
    });
    expect(project([row], scenario, 15).percent).toBeCloseTo(-90.6666667);
  });
  it('uses overrides on both sides', () => {
    expect(
      project([row], scenario, 30, { [row.model]: { input: 1, output: 0 }, 'gpt-5-mini': { input: 2, output: 0 } })
    ).toMatchObject({ current: 2, projected: 4, percent: 100 });
  });
  it.each(['client', 'endpoint', 'requester'] as const)('filters %s exactly', (type) => {
    const selected = { ...scenario, scope: { type, value: row[type] } };
    expect(project([row, { ...row, [type]: 'other' }], selected, 30).input).toBe(row.input_tokens);
  });
  it('does not match other current models', () =>
    expect(project([{ ...row, model: 'gpt-5' }], scenario, 30).current).toBe(0));
  it('does not count the summary row twice', () =>
    expect(project([row, { ...row, kind: 'summary' }], scenario, 30).input).toBe(row.input_tokens));
  it('preserves missing coverage without fabricating tokens', () => {
    expect(project([{ ...row, input_tokens: null, output_tokens: null }], scenario, 30)).toMatchObject({
      current: 0,
      projected: 0,
      missing: 2,
    });
  });
  it('returns zero for empty data without requiring prices', () =>
    expect(project([], { ...scenario, current: 'unknown' }, 30).projected).toBe(0));
  it('blocks incomplete group sets', () =>
    expect(() => project([{ ...row, total_groups: 501 }], scenario, 30)).toThrow('Narrow'));
  it.each([0, -1, Number.NaN])('rejects invalid period %s', (days) =>
    expect(() => project([row], scenario, days)).toThrow('days')
  );
});

describe('deltas and date bounds', () => {
  it('handles zero baseline without division by zero', () =>
    expect(delta(0, 10)).toEqual({ absolute: 10, percent: null }));
  it('handles both costs zero', () => expect(delta(0, 0).percent).toBe(0));
  it('handles increased costs', () => expect(delta(10, 15)).toEqual({ absolute: 5, percent: 50 }));
  it('uses exclusive UTC days', () => expect(periodDays('2026-03-07', '2026-03-10')).toBe(3));
  it.each([
    ['2026-01-01', '2026-01-01'],
    ['2026-02-30', '2026-03-02'],
    ['', '2026-01-01'],
    ['2024-01-01', '2026-01-01'],
  ])('rejects invalid range %s to %s', (start, end) => expect(() => periodDays(start, end)).toThrow('UTC'));
});

describe('billing summary', () => {
  const cost: CostRow = {
    dimension: 'daily',
    label: '2026-12-01',
    product: 'Genie',
    cost_usd: 10,
    unpriced: 0,
    records: 1,
    freshness: '2026-12-02',
    dimension_rows: 1,
  };
  it('ignores duplicate breakdowns and preserves negative corrections', () => {
    expect(summarizeCosts([cost, { ...cost, dimension: 'product' }, { ...cost, cost_usd: -2 }]).total).toBe(8);
  });
  it('reports unknown-price coverage', () =>
    expect(summarizeCosts([{ ...cost, cost_usd: null, unpriced: 2 }])).toMatchObject({ total: 0, unpriced: 2 }));
  it('handles empty billing', () => expect(summarizeCosts([]).total).toBe(0));
  it('leaves missing dates and unpriced costs as chart gaps', () =>
    expect(dailyTrend([{ ...cost, unpriced: 1 }], '2026-12-01', '2026-12-03').map((entry) => entry.Genie)).toEqual([
      null,
      null,
    ]));
});
