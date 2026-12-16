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
        genie_surface: product === 'Genie' ? 'Genie Code' : 'Not Genie billing',
        channel: product === 'Genie' ? 'UI' : 'Unknown',
        pricing_status: product === 'Genie' ? 'free' : 'priced',
        free_dbus: product === 'Genie' ? 2 : 0,
        paid_dbus: 0,
        cost_usd: product === 'Genie' ? 0 : 12 + (index % 5),
        unpriced: 0,
        records: 24,
        freshness: end,
        dimension_rows: days * 2,
      });
    }
  }
  for (const [model, client, endpoint] of [
    ['claude-sonnet-4-6', 'Genie-tagged Gateway traffic (billed as Model Serving)', 'system.ai.claude-sonnet-4-6'],
    ['gpt-5', 'Internal assistant', 'system.ai.gpt-5'],
  ]) {
    tokens.push({
      model,
      client,
      endpoint,
      requester: 'demo@example.test',
      coding_agent: client.startsWith('Genie-tagged') ? 'Genie' : 'Internal assistant',
      session_surface: 'CLI',
      user_agent: client.startsWith('Genie-tagged') ? 'genie-tui' : 'demo',
      invocation_source: 'EXTERNAL_CLIENT',
      attribution_status: 'confirmed',
      request_kind: 'model_inference',
      cache_read_tokens: days * 600_000,
      cache_write_tokens: days * 100_000,
      cache_write_5m_tokens: days * 100_000,
      cache_write_1h_tokens: 0,
      input_tokens: days * 1_000_000,
      output_tokens: days * 100_000,
      requests: days * 20,
      missing_requests: 0,
      freshness: end,
      kind: 'detail',
      total_groups: 2,
    });
  }
  for (const dimension of ['product', 'model', 'endpoint', 'requester', 'genie_surface']) {
    for (const product of ['Unity Gateway', 'Genie']) {
      if (dimension === 'genie_surface' && product !== 'Genie') continue;
      costs.push({
        dimension,
        label:
          dimension === 'genie_surface'
            ? 'Genie Code'
            : dimension === 'product'
              ? product
              : dimension === 'model'
                ? product === 'Genie'
                  ? 'GENIE_CODE'
                  : 'claude-sonnet-4-6'
                : dimension === 'requester'
                  ? 'demo@example.test'
                  : 'system.ai.claude-sonnet-4-6',
        product,
        genie_surface: product === 'Genie' ? 'Genie Code' : 'Not Genie billing',
        channel: product === 'Genie' ? 'UI' : 'Unknown',
        pricing_status: product === 'Genie' ? 'free' : 'priced',
        free_dbus: product === 'Genie' ? days * 2 : 0,
        paid_dbus: 0,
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
    coding_agent: null,
    session_surface: null,
    user_agent: null,
    invocation_source: null,
    attribution_status: 'unknown',
    request_kind: 'model_inference',
    cache_read_tokens: days * 1_200_000,
    cache_write_tokens: days * 200_000,
    cache_write_5m_tokens: days * 200_000,
    cache_write_1h_tokens: 0,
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
