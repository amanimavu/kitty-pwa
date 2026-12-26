import { expect, test } from '@playwright/test';

test('shows the landing screen and bottom tabs', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL(/\/tabs\/home$/);
  await expect(page.getByText('Kitty PWA')).toBeVisible();
  await expect(page.getByText('Kitty balance')).toBeVisible();
  await expect(page.getByText('No active members yet')).toBeVisible();
  await expect(page.getByText('No overdue debts')).toBeVisible();

  await expect(page.locator('ion-tab-button[tab="home"]')).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="members"]')).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="contributions"]')).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="debts"]')).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="more"]')).toBeVisible();
});

test('records members, partial contributions, debt, cross-member payment, and persists in IndexedDB', async ({
  page,
}) => {
  await page.goto('/');

  // Add two members
  await page.locator('ion-tab-button[tab="members"]').click();
  await page.getByPlaceholder('Member name').fill('John');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('John added.')).toBeVisible();
  await page.getByPlaceholder('Member name').fill('Jane');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Jane added.')).toBeVisible();

  // Partial contribution of 150, then another 200 completes the month and starts the next
  await page.locator('ion-tab-button[tab="contributions"]').click();
  await page.locator('select[name="memberId"]').selectOption({ label: 'John' });
  await page.locator('input[name="amount"]').fill('150');
  await expect(page.getByText('Allocation preview')).toBeVisible();
  await page.getByRole('button', { name: 'Record contribution' }).click();
  await expect(page.getByText('Contribution recorded.')).toBeVisible();

  await page.locator('input[name="amount"]').fill('200');
  await page.getByRole('button', { name: 'Record contribution' }).click();
  await expect(page.locator('.history-card')).toHaveCount(2);

  // Disburse a debt to John with a past due date
  await page.locator('ion-tab-button[tab="debts"]').click();
  await page.locator('select[name="ownerMemberId"]').selectOption({ label: 'John' });
  await page.locator('input[name="principal"]').fill('1000');
  await page.locator('input[name="dueDate"]').fill('2020-01-01');
  await page.getByRole('button', { name: 'Record disbursement' }).click();
  await expect(page.getByText('Disbursement recorded.')).toBeVisible();

  // Jane pays John's debt with an overpayment; credit belongs to John
  await page.locator('select[name="debtId"]').selectOption({ index: 1 });
  await page.locator('input[name="paymentAmount"]').fill('1200');
  await page.locator('select[name="payerMemberId"]').selectOption({ label: 'Jane' });
  await page.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByText('Payment recorded.')).toBeVisible();
  await expect(page.getByText('Jane paid for John')).toBeVisible();
  await expect(page.getByText('Member credits')).toBeVisible();
  await expect(page.locator('.simple-row').filter({ hasText: 'John' })).toContainText('KSH 200');

  // Export backup
  await page.locator('ion-tab-button[tab="more"]').click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV backup' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^kitty-pwa-backup-\d{4}-\d{2}-\d{2}\.csv$/);

  // Data remains after a reload (IndexedDB persistence)
  await page.reload();
  await page.locator('ion-tab-button[tab="members"]').click();
  await expect(page.getByText('John', { exact: true })).toBeVisible();
  await expect(page.getByText('Jane', { exact: true })).toBeVisible();
});
