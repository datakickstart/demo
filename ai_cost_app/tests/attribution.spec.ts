import { expect, test } from '@playwright/test';
import { sampleData } from '../shared/sample';

test('token scope preserves the dashboard and never re-fetches costs', async ({ page }) => {
  const data = sampleData('2026-12-01', '2026-12-02');
  let costQueries = 0;
  let tokenQueries = 0;
  await page.route('**/api/runtime', (route) => route.fulfill({ json: { mock: false } }));
  await page.route('**/api/analytics/query/*', (route) => {
    const costs = route.request().url().endsWith('/costs');
    if (costs) costQueries++;
    else tokenQueries++;
    return route.fulfill({
      contentType: 'text/event-stream',
      body:
        'event: result\ndata: ' + JSON.stringify({ type: 'result', data: costs ? data.costs : data.tokens }) + '\n\n',
    });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Add scenario', exact: true })).toBeVisible();
  const baseline = costQueries;
  const initialTokens = tokenQueries;
  expect(baseline).toBeGreaterThan(0);
  await page.getByLabel('Break down by', { exact: true }).selectOption('client/tool');
  await expect(
    page.getByRole('cell', { name: 'Genie-tagged Gateway traffic (billed as Model Serving)', exact: true })
  ).toBeVisible();
  await page.getByLabel('Scope', { exact: true }).first().selectOption('endpoint');
  await page.getByLabel('Exact scope value', { exact: true }).fill('system.ai.claude-sonnet-4-6');
  await page.getByRole('button', { name: 'Load token scope', exact: true }).click();
  await expect.poll(() => tokenQueries).toBe(initialTokens + 1);
  await expect(page.getByLabel('Break down by', { exact: true })).toHaveValue('client/tool');
  await expect(page.getByLabel('Exact scope value', { exact: true }).first()).toHaveValue(
    'system.ai.claude-sonnet-4-6'
  );
  expect(costQueries).toBe(baseline);
});

test('Genie free usage and cache assumption fallback are visible', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Usage present · free SKU', { exact: true })).toBeVisible();
  await expect(page.getByText('Genie by surface · billed usage', { exact: true })).toBeVisible();
  await page.getByText('Price assumptions · USD per 1M input / output tokens', { exact: true }).click();
  for (const model of ['claude-sonnet-4-6', 'gpt-5-mini']) {
    await page.getByLabel(model + ' input USD per million', { exact: true }).fill('1');
    await page.getByLabel(model + ' output USD per million', { exact: true }).fill('2');
  }
  await expect(page.getByText('Cache read/write price unset:', { exact: false })).toBeVisible();
  for (const model of ['claude-sonnet-4-6', 'gpt-5-mini']) {
    await page.getByLabel(model + ' cacheRead USD per million', { exact: true }).fill('0');
    await page.getByLabel(model + ' cacheWrite USD per million', { exact: true }).fill('0');
  }
  await expect(page.getByText('Cache read/write price unset:', { exact: false })).toHaveCount(0);
});
