import pricing from '../config/pricing.json';
import type { QueryRegistry } from '@databricks/appkit-ui/react';

export type CostRow = Omit<QueryRegistry['costs']['result'][number], 'cost_usd'> & { cost_usd: number | null };
export type TokenRow = Omit<QueryRegistry['tokens']['result'][number], 'input_tokens' | 'output_tokens'> & {
  input_tokens: number | null;
  output_tokens: number | null;
};
export interface Price {
  input: number;
  output: number;
}
export interface ModelPrice extends Price {
  model: string;
  aliases: string[];
}
export type Overrides = Record<string, Price>;
export type Scope = { type: 'all' | 'client' | 'endpoint' | 'requester'; value: string };
export interface Scenario {
  scope: Scope;
  current: string;
  replacement: string;
}
export const modelPrices: ModelPrice[] = pricing.models;

export function normalizeModel(model: string): string {
  return model
    .trim()
    .toLowerCase()
    .replace(/^system\.ai\./, '')
    .replace(/^databricks-/, '');
}

export function validatePrice(price: Price): Price {
  if (![price.input, price.output].every((value) => Number.isFinite(value) && value >= 0)) {
    throw new Error('Input and output prices must be finite, non-negative USD values.');
  }
  return price;
}

export function lookupPrice(model: string, overrides: Overrides = {}, catalog = modelPrices): Price {
  const normalized = normalizeModel(model);
  const match = catalog.find((entry) =>
    [entry.model, ...entry.aliases].some((alias) => normalizeModel(alias) === normalized)
  );
  const override =
    Object.entries(overrides).find(([key]) => normalizeModel(key) === normalized)?.[1] ??
    (match ? overrides[match.model] : undefined);
  if (override) return validatePrice(override);
  if (!match) throw new Error('No price for ' + model + '. Enter an input/output override.');
  return validatePrice(match);
}

export function tokenCost(input: number, output: number, price: Price): number {
  validatePrice(price);
  if (![input, output].every((value) => Number.isFinite(value) && value >= 0)) {
    throw new Error('Token volumes must be finite and non-negative.');
  }
  return (input * price.input + output * price.output) / 1_000_000;
}

export function delta(current: number, projected: number) {
  const absolute = projected - current;
  return { absolute, percent: current === 0 ? (projected === 0 ? 0 : null) : (absolute / current) * 100 };
}

export function periodDays(start: string, end: string): number {
  const validDate = (date: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
  if (!validDate(start) || !validDate(end) || days < 1 || days > 366) {
    throw new Error('Choose 1–366 UTC days; the end date is exclusive.');
  }
  return days;
}

export function inScope(row: TokenRow, scope: Scope): boolean {
  return scope.type === 'all' || row[scope.type] === scope.value;
}

export function project(rows: TokenRow[], scenario: Scenario, days: number, overrides: Overrides = {}) {
  if (!Number.isFinite(days) || days <= 0) throw new Error('Observation days must be positive.');
  if (rows.some((row) => Number(row.total_groups) > 500)) {
    throw new Error('More than 500 token groups. Narrow the token data scope before projecting.');
  }
  const selected = rows.filter(
    (row) =>
      row.kind === 'detail' &&
      inScope(row, scenario.scope) &&
      normalizeModel(row.model) === normalizeModel(scenario.current)
  );
  const input = selected.reduce((total, row) => total + Number(row.input_tokens ?? 0), 0);
  const output = selected.reduce((total, row) => total + Number(row.output_tokens ?? 0), 0);
  const requests = selected.reduce((total, row) => total + Number(row.requests), 0);
  const missing = selected.reduce((total, row) => total + Number(row.missing_requests), 0);
  const current = selected.length ? tokenCost(input, output, lookupPrice(scenario.current, overrides)) : 0;
  const projected = selected.length ? tokenCost(input, output, lookupPrice(scenario.replacement, overrides)) : 0;
  const change = delta(current, projected);
  return {
    input,
    output,
    requests,
    missing,
    current,
    projected,
    ...change,
    monthlyCurrent: (current / days) * 30,
    monthlyProjected: (projected / days) * 30,
    monthlyDelta: (change.absolute / days) * 30,
  };
}

export function summarizeCosts(rows: CostRow[]) {
  const daily = rows.filter((row) => row.dimension === 'daily');
  const spend = (product: string) =>
    daily.filter((row) => row.product === product).reduce((total, row) => total + Number(row.cost_usd ?? 0), 0);
  const gateway = spend('Unity Gateway');
  const genie = spend('Genie');
  const unpriced = daily.reduce((total, row) => total + Number(row.unpriced), 0);
  return { gateway, genie, total: gateway + genie, unpriced };
}

export function dailyTrend(rows: CostRow[], start: string, end: string) {
  const days = periodDays(start, end);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(Date.parse(start) + index * 86_400_000).toISOString().slice(0, 10);
    const daily = rows.filter((row) => row.dimension === 'daily' && row.label === date);
    const value = (product: string) => {
      const match = daily.find((row) => row.product === product);
      return match && Number(match.unpriced) === 0 ? Number(match.cost_usd) : null;
    };
    return { date, 'Unity Gateway': value('Unity Gateway'), Genie: value('Genie') };
  });
}
