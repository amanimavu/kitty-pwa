import { expect, test } from '@playwright/test';

test('shows the landing screen and bottom tabs', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL(/\/tabs\/home$/);
  await expect(page).toHaveTitle('Kitty');
  await expect(page.locator('#app-splash')).toHaveCount(0);
  await expect(page.getByText('Kitty', { exact: true })).toBeVisible();
  await expect(page.getByText('Kitty balance')).toBeVisible();
  await expect(page.getByText('No active members yet')).toBeVisible();
  await expect(page.getByText('No overdue debts')).toBeVisible();

  await expect(page.locator('ion-tab-button[tab="home"]')).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="members"]')).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="contributions"]')).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="debts"]')).toBeVisible();
  await expect(page.locator('ion-tab-button[tab="more"]')).toBeVisible();
});

test('swipes between bottom navigation tabs', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/tabs\/home$/);
  await expect(page.locator('#app-splash')).toHaveCount(0);
  await expect(page.getByText('Kitty balance')).toBeVisible();

  const viewport = page.viewportSize();
  const width = viewport?.width ?? 412;
  const height = viewport?.height ?? 839;
  const y = Math.round(height * 0.5);
  const leftX = Math.round(width * 0.25);
  const rightX = Math.round(width * 0.75);

  const client = await page.context().newCDPSession(page);
  const swipe = async (fromX: number, toX: number) => {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: fromX, y }],
    });
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: (fromX + toX) / 2, y }],
    });
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: toX, y }],
    });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };

  await swipe(leftX, rightX);
  await expect(page).toHaveURL(/\/tabs\/home$/);

  await swipe(rightX, leftX);
  await expect(page).toHaveURL(/\/tabs\/members$/);

  await swipe(rightX, leftX);
  await expect(page).toHaveURL(/\/tabs\/contributions$/);

  await swipe(leftX, rightX);
  await expect(page).toHaveURL(/\/tabs\/members$/);

  await swipe(leftX, rightX);
  await expect(page).toHaveURL(/\/tabs\/home$/);

  await client.detach();
});

test('sets up PIN and biometric app lock and unlocks with biometrics or PIN', async ({ page }) => {
  const client = await page.context().newCDPSession(page);
  await client.send('WebAuthn.enable');
  await client.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  await page.goto('/');
  await expect(page.locator('#app-splash')).toHaveCount(0);
  await page.locator('ion-tab-button[tab="more"]').click();

  const panel = page.locator('section[aria-label="App lock"]');
  await expect(panel.getByRole('heading', { name: 'App lock' })).toBeVisible();
  const setupPinBoxes = panel.locator('app-otp-pin-input:has(input[name="setupPin"]) .otp-box');
  await expect(setupPinBoxes).toHaveCount(6);
  await panel.locator('input[name="setupPin"]').fill('123456');
  await expect(panel.locator('app-otp-pin-input:has(input[name="setupPin"]) .otp-dot')).toHaveCount(6);
  await panel.locator('input[name="setupPinConfirm"]').fill('123456');
  const biometricCheckbox = panel.locator('input[name="setupBiometrics"]');
  await expect(biometricCheckbox).toBeVisible();
  await expect(biometricCheckbox).not.toBeChecked();
  await biometricCheckbox.check();
  await panel.getByRole('button', { name: 'Enable app lock' }).click();
  await expect(page.getByText('App lock and biometric unlock enabled.')).toBeVisible();
  await expect(panel.locator('.stat-row').filter({ hasText: 'Biometric unlock' })).toContainText('On');

  await page.reload();
  await expect(page).toHaveURL(/\/tabs\/more$/);
  await expect(page.locator('#app-splash')).toHaveCount(0);
  const lockScreen = page.locator('app-lock-screen .lock-screen');
  await expect(lockScreen).toHaveCount(0);

  await expect(panel.locator('app-otp-pin-input:has(input[name="biometricPinDisable"]) .otp-box')).toHaveCount(6);
  await panel.locator('input[name="biometricPinDisable"]').fill('123456');
  await panel.getByRole('button', { name: 'Disable', exact: true }).click();
  await expect(page.getByText('Biometric unlock disabled.')).toBeVisible();
  await expect(panel.locator('.stat-row').filter({ hasText: 'Biometric unlock' })).toContainText('Off');

  await panel.getByRole('button', { name: 'Lock now' }).click();
  await expect(lockScreen).toBeVisible();
  await expect(lockScreen.getByRole('heading', { name: 'App locked' })).toBeVisible();
  await expect(lockScreen.locator('.otp-box')).toHaveCount(6);

  await lockScreen.locator('input[name="pin"]').fill('000000');
  await lockScreen.getByRole('button', { name: 'Unlock with PIN' }).click();
  await expect(lockScreen).toContainText('Incorrect PIN');
  await expect(lockScreen).toBeVisible();

  await lockScreen.locator('input[name="pin"]').fill('123456');
  await lockScreen.getByRole('button', { name: 'Unlock with PIN' }).click();
  await expect(lockScreen).toHaveCount(0);

  await expect(panel.locator('app-otp-pin-input:has(input[name="currentPin"]) .otp-box')).toHaveCount(6);
  await expect(panel.locator('app-otp-pin-input:has(input[name="newPin"]) .otp-box')).toHaveCount(6);
  await expect(panel.locator('app-otp-pin-input:has(input[name="disablePin"]) .otp-box')).toHaveCount(6);
  await panel.locator('input[name="currentPin"]').fill('123456');
  await panel.locator('input[name="newPin"]').fill('654321');
  await panel.locator('input[name="newPinConfirm"]').fill('654321');
  await panel.getByRole('button', { name: 'Change PIN' }).click();
  await expect(page.getByText('PIN changed.')).toBeVisible();

  await panel.getByRole('button', { name: 'Lock now' }).click();
  await expect(lockScreen).toBeVisible();
  await lockScreen.locator('input[name="pin"]').fill('654321');
  await lockScreen.getByRole('button', { name: 'Unlock with PIN' }).click();
  await expect(lockScreen).toHaveCount(0);

  await panel.locator('input[name="disablePin"]').fill('654321');
  await panel.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByText('App lock turned off.')).toBeVisible();
  await expect(panel.locator('.stat-row').filter({ hasText: 'App lock' })).toContainText('Off');

  await client.detach();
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

  // Contributions screen shows year selector, 12 months, and member statuses
  await page.locator('ion-tab-button[tab="contributions"]').click();
  await expect(page.locator('.year-label')).toHaveText(String(new Date().getFullYear()));
  await expect(page.locator('.month-tile')).toHaveCount(12);
  await expect(page.locator('.status-row').filter({ hasText: 'John' })).toBeVisible();

  // Partial contribution of 150 through the modal form
  await page.getByRole('button', { name: 'Record contribution' }).click();
  const modal = page.locator('ion-modal');
  await modal.locator('select[name="memberId"]').selectOption({ label: 'John' });
  await modal.locator('input[name="amount"]').fill('150');
  await expect(modal.getByText('Allocation preview')).toBeVisible();
  await modal.getByRole('button', { name: 'Save contribution' }).click();
  await expect(page.getByText('Contribution recorded.')).toBeVisible();

  const johnStatus = page.locator('.status-row').filter({ hasText: 'John' });
  await expect(johnStatus).toContainText('KSH 150');

  // Another 200 completes the month and starts the next
  await page.getByRole('button', { name: 'Record contribution' }).click();
  await modal.locator('select[name="memberId"]').selectOption({ label: 'John' });
  await modal.locator('input[name="amount"]').fill('200');
  await modal.getByRole('button', { name: 'Save contribution' }).click();
  await expect(johnStatus).toContainText('KSH 300');
  await expect(johnStatus.locator('.status-check')).toHaveClass(/paid/);

  // More than 300 can be credited to a specific month
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  await page.getByRole('button', { name: 'Record contribution' }).click();
  await modal.locator('select[name="memberId"]').selectOption({ label: 'John' });
  await modal.locator('input[name="amount"]').fill('500');
  await modal.locator('input[name="targetMonth"]').fill(currentMonth);
  await expect(modal.locator('.preview-row')).toContainText('KSH 500');
  await modal.getByRole('button', { name: 'Save contribution' }).click();
  await expect(johnStatus).toContainText('KSH 800');

  // Configure fixed interest under More
  await page.locator('ion-tab-button[tab="more"]').click();
  await page.locator('input[name="fixedInterestPercent"]').fill('10');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings updated.')).toBeVisible();

  // Disburse a debt to John with configured fixed interest and a past due date
  await page.locator('ion-tab-button[tab="debts"]').click();
  await page.getByRole('button', { name: 'Add debt' }).click();
  const debtModal = page.locator('ion-modal.debt-modal');
  await debtModal.locator('select[name="ownerMemberId"]').selectOption({ label: 'John' });
  await debtModal.locator('input[name="principal"]').fill('1000');
  await expect(debtModal.locator('.preview-box')).toContainText('KSH 100');
  await expect(debtModal.locator('.preview-box')).toContainText('KSH 1,100');
  await debtModal.locator('input[name="dueDate"]').fill('2020-01-01');
  await debtModal.getByRole('button', { name: 'Record disbursement' }).click();
  await expect(page.getByText('Disbursement recorded.')).toBeVisible();

  // Debt card opens detail screen
  const debtCard = page.locator('.debt-card').filter({ hasText: 'John' });
  await expect(debtCard).toContainText('KSH 1,100');
  await debtCard.locator('.debt-card-main').click();
  await expect(page).toHaveURL(/\/tabs\/debts\/debt_/);
  await expect(page.getByText('Debt details')).toBeVisible();
  await expect(page.getByText('KSH 1,100').first()).toBeVisible();
  await expect(page.getByText('KSH 1,000').first()).toBeVisible();
  await expect(page.getByText('KSH 100').first()).toBeVisible();

  // Pay from details opens payment; Back returns to details
  const paymentPage = page.locator('app-debt-payment');
  await page.getByRole('link', { name: 'Pay' }).click();
  await expect(page).toHaveURL(/\/tabs\/debts\/debt_.+\/pay\?from=detail$/);
  await paymentPage.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/tabs\/debts\/debt_[^/]+$/);

  // Back from detail returns to the debts list
  await page.locator('app-debt-detail').getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/tabs\/debts$/);

  // Pay from the debt card opens payment; Back returns to the list
  const payFromCard = debtCard.locator('.debt-pay-btn');
  await payFromCard.click();
  await expect(page).toHaveURL(/\/tabs\/debts\/debt_.+\/pay\?from=list$/);
  const paymentAmountInput = page.locator('input[name="paymentAmount"]');
  await expect(paymentAmountInput).toHaveAttribute('min', '1');
  await expect(paymentAmountInput).toHaveAttribute('step', '1');
  await paymentAmountInput.fill('500');
  await page.locator('select[name="payerMemberId"]').selectOption({ label: 'Jane' });
  await page.locator('input[name="paymentNote"]').fill('Unsubmitted draft');

  // Navigating away without saving clears the draft when returning
  await paymentPage.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/tabs\/debts$/);
  await payFromCard.click();
  await expect(page).toHaveURL(/\/tabs\/debts\/debt_.+\/pay\?from=list$/);
  await expect(page.locator('input[name="paymentAmount"]')).toHaveValue('1100');
  await expect(page.locator('select[name="payerMemberId"]')).toHaveValue('');
  await expect(page.locator('input[name="payerName"]')).toHaveValue('');
  await expect(page.locator('input[name="paymentNote"]')).toHaveValue('');
  await expect(page.locator('select[name="payerMemberId"] option').first()).toHaveText('');

  // Selecting a payer member swaps the caret for a clear action
  await page.locator('select[name="payerMemberId"]').selectOption({ label: 'Jane' });
  await expect(page.locator('input[name="payerName"]')).toHaveValue('Jane');
  await expect(paymentPage.locator('.select-clear')).toBeVisible();
  await expect(paymentPage.locator('.select-caret')).toHaveCount(0);
  await paymentPage.locator('.select-clear').click();
  await expect(page.locator('select[name="payerMemberId"]')).toHaveValue('');
  await expect(page.locator('input[name="payerName"]')).toHaveValue('');
  await expect(paymentPage.locator('.select-caret')).toBeVisible();

  await page.locator('input[name="paymentAmount"]').fill('1300');
  await page.locator('select[name="payerMemberId"]').selectOption({ label: 'Jane' });
  await page.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByText('Payment recorded.')).toBeVisible();
  await expect(page).toHaveURL(/\/tabs\/debts(?:\?.*)?$/);

  // Payment appears in debt details
  await debtCard.locator('.debt-card-main').click();
  await expect(page).toHaveURL(/\/tabs\/debts\/debt_/);
  const paymentRow = page.locator('.payment-row').filter({ hasText: 'Jane' });
  await expect(paymentRow).toContainText('KSH 1,300');
  await expect(paymentRow).toContainText('credited to John');

  // Overpayment credit belongs to John and appears on the debts tab
  await page.locator('app-debt-detail').getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/tabs\/debts$/);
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
