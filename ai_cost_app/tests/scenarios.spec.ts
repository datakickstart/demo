import { expect, test } from '@playwright/test';

test('scenarios support overrides, multiple rows, scopes and empty results', async ({ page }) => {
  await page.goto('/');
  const scenarios = page.getByRole('region', { name: 'Model swap scenario', exact: true });
  await expect(page.getByRole('button', { name: 'Add scenario', exact: true })).toBeVisible();
  await expect(scenarios).toHaveCount(1);
  await page.getByRole('button', { name: 'Add scenario', exact: true }).click();
  await expect(scenarios).toHaveCount(2);
  await scenarios.first().getByLabel('Scope', { exact: true }).selectOption('client');
  await scenarios.first().getByLabel('Exact scope value', { exact: true }).fill('Not a client');
  await expect(scenarios.first().getByText('No matching observations', { exact: false })).toBeVisible();
  await scenarios.first().getByRole('button', { name: 'Remove scenario', exact: true }).click();
  await expect(scenarios).toHaveCount(1);
  await page.getByText('Price assumptions · USD per 1M input / output tokens', { exact: true }).click();
  await page.getByLabel('claude-sonnet-4-6 input USD per million', { exact: true }).fill('3');
  await page.getByLabel('claude-sonnet-4-6 output USD per million', { exact: true }).fill('15');
  await page.getByLabel('gpt-5-mini input USD per million', { exact: true }).fill('0');
  await page.getByLabel('gpt-5-mini output USD per million', { exact: true }).fill('0');
  await expect(scenarios.getByText('(-100.0%)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reset price overrides', exact: true }).click();
  await expect(page.getByLabel('gpt-5-mini input USD per million', { exact: true })).toHaveValue('');
  await page.getByLabel('Scope', { exact: true }).first().selectOption('client');
  await page.getByLabel('Exact scope value', { exact: true }).fill('No such client');
  await page.getByRole('button', { name: 'Load token scope', exact: true }).click();
  await expect(
    page.getByText('No observed Gateway token groups to project. Change dates or token scope.', { exact: true })
  ).toBeVisible();
});
