import { expect, test } from '@playwright/test';

for (const width of [1440, 1221, 1220, 390, 360]) {
  test('all overview management destinations can be opened at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 500 ? 650 : 720 });
    await page.goto('/#overview');
    const navigation = page.getByRole('navigation', { name: 'Product navigation' });
    const compact = page.getByRole('button', { name: 'Open product navigation' });
    if (width <= 1220) {
      await compact.press('Enter');
      await expect(navigation.getByRole('link', { name: 'Overview', exact: true })).toBeFocused();
    }
    const manage = navigation.getByText('Manage', { exact: true });
    await manage.press('Enter');
    for (const link of await navigation.locator('details a').all()) {
      await link.click({ trial: true });
    }
    await page.keyboard.press('Escape');
    await expect(manage).toBeFocused();
    if (width <= 1220) {
      await page.keyboard.press('Escape');
      await expect(compact).toBeFocused();
    }
  });
}

test('search follows visible result order and restores focus when closed', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 540 });
  await page.goto('/#overview');
  const trigger = page.getByRole('button', { name: 'Search Acuity' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Search Acuity' });
  const search = dialog.getByRole('searchbox');
  const results = dialog.locator('.command-result');
  await expect(search).toBeFocused();
  for (let index = 1; index < await results.count(); index++) {
    await search.press('ArrowDown');
    const id = await results.nth(index).getAttribute('id');
    await expect(search).toHaveAttribute('aria-activedescendant', id!);
    await expect(results.nth(index)).toBeInViewport();
  }
  await dialog.getByRole('button', { name: 'Close search' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('small mobile fallback preserves the heading and directory details', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      return type.startsWith('webgl') ? null : Reflect.apply(getContext, this, [type, ...args]);
    } as typeof getContext;
  });
  await page.goto('/#overview');
  const notice = page.getByText('3D rendering is unavailable', { exact: true });
  await expect(notice).toBeVisible();
  const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
  const fallback = await notice.boundingBox();
  expect(fallback!.y).toBeGreaterThan(heading!.y + heading!.height);
  const marketing = page.getByRole('navigation', { name: 'Institutional domains' })
    .getByRole('button', { name: /Marketing/ });
  await expect(marketing.getByText('12 functions')).toBeVisible();
  await marketing.press('Enter');
  await expect(page.getByRole('heading', { name: 'Marketing', exact: true })).toBeVisible();
});
