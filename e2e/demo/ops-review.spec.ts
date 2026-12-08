import { expect, test } from '../fixtures';

test('OPS review and visualization workflows use demo data', async ({ page }) => {
  await page.goto('/#/ops');
  await expect(page.getByRole('heading', { name: 'OPS review' })).toBeVisible();
  await expect(page.getByText(/need attention/)).toBeVisible();
  await page.getByLabel('Age warning in minutes').fill('120');
  await expect(page.getByLabel('Age warning in minutes')).toHaveValue('120');

  await page.getByRole('tab', { name: 'Handover' }).click();
  await page.getByRole('button', { name: 'Generate handover' }).click();
  const handover = page.getByRole('textbox', { name: 'Handover draft' });
  await expect(handover).toHaveValue(/OPS handover/);
  await handover.fill('Operator note');
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByText('Copied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Operator note');

  await page.getByRole('tab', { name: 'Noise' }).click();
  await expect(page.getByText(/Repeated alerts/)).toBeVisible();
  await page.getByRole('tab', { name: 'Maintenance' }).click();
  await expect(page.getByRole('strong').filter({ hasText: 'Zabbix proxy upgrade' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Snoozed/ })).toBeVisible();

  await page.getByRole('tab', { name: 'Runbooks' }).click();
  await page.getByRole('tabpanel').getByRole('button').first().click();
  const detail = page.getByRole('complementary', { name: 'Alert details' });
  await expect(detail).toBeVisible();
  await detail.getByLabel('Runbook URL').fill('https://wiki.example.test/ops');
  await detail.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(detail.getByRole('link', { name: 'Mapped runbook' })).toHaveAttribute('href', 'https://wiki.example.test/ops');
  await detail.getByRole('button', { name: 'Close details' }).click();
  await expect(page.getByText('Mapped').first()).toBeVisible();

  await page.getByRole('link', { name: 'Visualizations' }).click();
  await page.getByLabel('Group by').selectOption('customer');
  await page.getByRole('combobox', { name: 'Chart', exact: true }).selectOption('donut');
  await page.getByLabel('Filter alerts').fill('priority:P1');
  await expect(page.getByLabel('Donut chart')).toBeVisible();
  await page.getByLabel('Chart name').fill('Customers');
  await page.getByRole('button', { name: 'Save chart' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByLabel('Saved charts').selectOption({ label: 'Customers' });
  await expect(page.getByLabel('Group by')).toHaveValue('customer');
  await expect(page.getByLabel('Filter alerts')).toHaveValue('priority:P1');
  await expect(page.getByRole('combobox', { name: 'Chart', exact: true })).toHaveValue('donut');
  await page.getByRole('table').getByRole('button').first().click();
  await expect(page.getByRole('heading', { name: /\d+ alerts/ })).toBeVisible();
  await page.getByRole('combobox', { name: 'Chart', exact: true }).selectOption('line');
  await expect(page.getByLabel('Group by')).toHaveValue('day');
  await expect(page.getByLabel('Line chart')).toBeVisible();
  await page.getByLabel('Filter alerts').fill('priority:P9');
  await expect(page.getByRole('alert')).toContainText('priority');
  await expect(page.getByText('No matching alerts.')).toBeVisible();
});

test('OPS review reports partial data and unavailable maintenance', async ({ page }) => {
  await page.route((url) => url.pathname === '/api/alerts', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, meta: { ...body.meta, truncated: true, skipped: 3, retryAt: Date.now() + 300_000 } } });
  });
  await page.route('**/api/ops/maintenances', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'invalid JSON' }));
  await page.goto('/#/ops');
  await expect(page.getByText('3 skipped')).toBeVisible();
  await expect(page.getByText(/Rate limited until/)).toBeVisible();
  await page.getByRole('tab', { name: 'Maintenance' }).click();
  await expect(page.getByText('Unavailable', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Handover' }).click();
  await page.getByRole('button', { name: 'Generate handover' }).click();
  await expect(page.getByLabel('Handover draft')).toHaveValue(/List limited.*3 skipped.*Rate limited/s);
  await expect(page.getByLabel('Handover draft')).toHaveValue(/Maintenance \(all teams\)\n- Unavailable/);
});
