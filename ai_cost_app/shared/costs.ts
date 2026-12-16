import pricing from '../config/pricing.json';
import type { QueryRegistry } from '@databricks/appkit-ui/react';

export type CostRow = Omit<QueryRegistry['costs']['result'][number], 'cost_usd'> & { cost_usd: number | null };
type TokenFields = 'coding_agent' | 'session_surface' | 'user_agent' | 'invocation_source';
export type TokenRow = Omit<
  QueryRegistry['tokens']['result'][number],
  'input_tokens' | 'output_tokens' | TokenFields
> & {
  input_tokens: number | null;
  output_tokens: number | null;
} & Record<TokenFields, string | null>;
export interface Price {
  input: number;
  output: number;
  cacheRead?: number | null;
  cacheWrite?: number | null;
}
export interface ModelPrice {
  model: string;
  aliases: string[];
  input: number | null;
  output: number | null;
  cacheRead?: number | null;
  cacheWrite?: number | null;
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
  if (
    ![price.input, price.output, ...[price.cacheRead, price.cacheWrite].filter((value) => value != null)].every(
      (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0
    )
  ) {
    throw new Error('Input and output prices must be finite, non-negative USD values.');
  }
  return price;
}

export function canonicalModel(model: string, catalog = modelPrices): string {
  const normalized = normalizeModel(model);
  return (
    catalog.find((entry) => [entry.model, ...entry.aliases].some((alias) => normalizeModel(alias) === normalized))
      ?.model ?? normalized
  );
}

export function setPriceOverride(overrides: Overrides, model: string, price: Price): Overrides {
  const canonical = canonicalModel(model);
  return {
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => canonicalModel(key) !== canonical)),
    [canonical]: price,
  };
}

export function priceAssumption(model: string, overrides: Overrides = {}, catalog = modelPrices) {
  const canonical = canonicalModel(model, catalog);
  return overrides[canonical] ?? catalog.find((entry) => entry.model === canonical);
}

export function lookupPrice(model: string, overrides: Overrides = {}, catalog = modelPrices): Price {
  const assumption = priceAssumption(model, overrides, catalog);
  if (!assumption || assumption.input === null || assumption.output === null)
    throw new Error('No price for ' + model + '. Enter an input/output override.');
  return validatePrice({
    input: assumption.input,
    output: assumption.output,
    ...(assumption.cacheRead == null ? {} : { cacheRead: assumption.cacheRead }),
    ...(assumption.cacheWrite == null ? {} : { cacheWrite: assumption.cacheWrite }),
  });
}

export function tokenCost(input: number, output: number, price: Price, cacheRead = 0, cacheWrite = 0): number {
  validatePrice(price);
  if (![input, output, cacheRead, cacheWrite].every((value) => Number.isFinite(value) && value >= 0)) {
    throw new Error('Token volumes must be finite and non-negative.');
  }
  if (cacheRead + cacheWrite > input) throw new Error('Cache token classes exceed input tokens; cannot project.');
  return (
    ((input - cacheRead - cacheWrite) * price.input +
      output * price.output +
      cacheRead * (price.cacheRead ?? price.input) +
      cacheWrite * (price.cacheWrite ?? price.input)) /
    1_000_000
  );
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
      row.request_kind === 'model_inference' &&
      inScope(row, scenario.scope) &&
      canonicalModel(row.model) === canonicalModel(scenario.current)
  );
  const input = selected.reduce((total, row) => total + Number(row.input_tokens ?? 0), 0);
  const output = selected.reduce((total, row) => total + Number(row.output_tokens ?? 0), 0);
  const cacheRead = selected.reduce((total, row) => total + Number(row.cache_read_tokens ?? 0), 0);
  const cacheWrite = selected.reduce((total, row) => total + Number(row.cache_write_tokens ?? 0), 0);
  const requests = selected.reduce((total, row) => total + Number(row.requests), 0);
  const missing = selected.reduce((total, row) => total + Number(row.missing_requests), 0);
  const currentPrice = selected.length ? lookupPrice(scenario.current, overrides) : undefined;
  const replacementPrice = selected.length ? lookupPrice(scenario.replacement, overrides) : undefined;
  const current = currentPrice ? tokenCost(input, output, currentPrice, cacheRead, cacheWrite) : 0;
  const projected = replacementPrice ? tokenCost(input, output, replacementPrice, cacheRead, cacheWrite) : 0;
  const change = delta(current, projected);
  return {
    input,
    output,
    cacheRead,
    cacheWrite,
    cacheFallback: [currentPrice, replacementPrice].some(
      (price) => price && ((cacheRead > 0 && price.cacheRead == null) || (cacheWrite > 0 && price.cacheWrite == null))
    ),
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
  const genieRows = daily.filter((row) => row.product === 'Genie');
  const genieState = !genieRows.length
    ? 'absent'
    : genieRows.some((row) => row.pricing_status === 'unpriced' || Number(row.unpriced) > 0)
      ? 'unpriced'
      : genieRows.every((row) => row.pricing_status === 'free')
        ? 'free'
        : 'priced';
  const genieSurfaces = [...new Set(genieRows.map((row) => row.genie_surface))].map((surface) => {
    const entries = genieRows.filter((row) => row.genie_surface === surface);
    const sum = (key: 'free_dbus' | 'paid_dbus' | 'cost_usd' | 'unpriced') =>
      entries.reduce((total, row) => total + Number(row[key] ?? 0), 0);
    return {
      surface,
      free: sum('free_dbus'),
      paid: sum('paid_dbus'),
      cost: sum('cost_usd'),
      unpriced: sum('unpriced'),
      channels: [...new Set(entries.map((row) => row.channel))].join(', '),
    };
  });
  const unpriced = daily.reduce((total, row) => total + Number(row.unpriced), 0);
  return { gateway, genie, total: gateway + genie, unpriced, genieState, genieSurfaces };
}

export function dailyTrend(rows: CostRow[], start: string, end: string) {
  const days = periodDays(start, end);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(Date.parse(start) + index * 86_400_000).toISOString().slice(0, 10);
    const daily = rows.filter((row) => row.dimension === 'daily' && row.label === date);
    const value = (product: string) => {
      const matches = daily.filter((row) => row.product === product && row.cost_usd !== null);
      return matches.length ? matches.reduce((total, row) => total + Number(row.cost_usd), 0) : null;
    };
    return {
      date,
      'Unity Gateway': value('Unity Gateway'),
      Genie: value('Genie'),
      partial: daily.some((row) => Number(row.unpriced) > 0),
    };
  });
}

export function clientBreakdown(rows: TokenRow[]) {
  const groups = new Map<string, { client: string; kind: string; requests: number; input: number; output: number }>();
  for (const row of rows.filter((entry) => entry.kind === 'detail')) {
    const key = JSON.stringify([row.client, row.request_kind]);
    const group = groups.get(key) ?? { client: row.client, kind: row.request_kind, requests: 0, input: 0, output: 0 };
    group.requests += Number(row.requests);
    group.input += Number(row.input_tokens ?? 0);
    group.output += Number(row.output_tokens ?? 0);
    groups.set(key, group);
  }
  return [...groups.values()].sort((first, second) => second.requests - first.requests);
}
