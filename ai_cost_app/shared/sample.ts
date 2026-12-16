import type { CostRow, TokenRow } from './costs';

export function sampleData(start: string, end: string) {
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
  const costs: CostRow[] = [];
  const tokens: TokenRow[] = [];
  for (let index = 0; index < days; index++) {
    const date = new Date(Date.parse(start) + index * 86_400_000).toISOString().slice(0, 10);
    for (const product of ['Unity Gateway', 'Genie']) {
      costs.push({
        dimension: 'daily',
        label: date,
        product,
        cost_usd: (product === 'Genie' ? 4 : 12) + (index % 5),
        unpriced: 0,
        records: 24,
        freshness: end,
        dimension_rows: days * 2,
      });
    }
  }
  for (const [model, client, endpoint] of [
    ['claude-sonnet-4-6', 'Genie Code', 'system.ai.claude-sonnet-4-6'],
    ['gpt-5', 'Internal assistant', 'system.ai.gpt-5'],
  ]) {
    tokens.push({
      model,
      client,
      endpoint,
      requester: 'demo@example.test',
      input_tokens: days * 1_000_000,
      output_tokens: days * 100_000,
      requests: days * 20,
      missing_requests: 0,
      freshness: end,
      kind: 'detail',
      total_groups: 2,
    });
  }
  for (const dimension of ['product', 'model', 'endpoint', 'requester']) {
    for (const product of ['Unity Gateway', 'Genie']) {
      costs.push({
        dimension,
        label:
          dimension === 'product'
            ? product
            : dimension === 'model'
              ? product === 'Genie'
                ? 'GENIE_CODE'
                : 'claude-sonnet-4-6'
              : dimension === 'requester'
                ? 'demo@example.test'
                : 'system.ai.claude-sonnet-4-6',
        product,
        cost_usd: costs
          .filter((entry) => entry.dimension === 'daily' && entry.product === product)
          .reduce((total, entry) => total + Number(entry.cost_usd), 0),
        unpriced: 0,
        records: days * 24,
        freshness: end,
        dimension_rows: 2,
      });
    }
  }
  tokens.push({
    model: 'All models',
    client: 'All clients',
    endpoint: 'All endpoints',
    requester: 'All requesters',
    input_tokens: days * 2_000_000,
    output_tokens: days * 200_000,
    requests: days * 40,
    missing_requests: 0,
    freshness: end,
    kind: 'summary',
    total_groups: 2,
  });
  return { costs, tokens };
}
