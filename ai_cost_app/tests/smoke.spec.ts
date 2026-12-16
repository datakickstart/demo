import { expect, test } from '@playwright/test';

test('mock AppKit boots without workspace access or browser errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const workspaceRequests: string[] = [];
  page.on('request', (request) => {
    if (/azuredatabricks|databricks\.com/.test(request.url())) workspaceRequests.push(request.url());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'AI cost explorer', exact: true })).toBeVisible();
  await expect(page.getByText('Sample data · mock mode', { exact: true })).toBeVisible();
  await expect(page.getByText('Total estimated spend', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add scenario', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
  expect(workspaceRequests).toEqual([]);
});
