import { expect, test } from '@playwright/test';
import { join } from 'node:path';

const screenshots=process.env.ACUITY_SCREENSHOTS;

for (const width of [1440, 1221, 1220, 1024, 1000, 821, 820, 390, 360]) {
  test('persistent navigation exposes all management destinations at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 500 ? 650 : 720 });
    await page.goto('/#overview');
    const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
    const compact = page.getByRole('button', { name: 'Explore', exact: true });
    if (width <= 1000) {
      await compact.click();
      await expect(navigation.getByRole('link', { name: 'Overview', exact: true })).toBeFocused();
    }
    const manage = navigation.getByText('Manage', { exact: true });
    await manage.press('Enter');
    if(width===1440&&screenshots)await page.screenshot({path:join(screenshots,'acuity-shell','manage-navigation.png')});
    for (const link of await navigation.locator('.spatial-manage-menu a').all()) {
      await link.click({ trial: true });
    }
    await page.keyboard.press('Escape');
    if (width <= 1000) {
      await expect(compact).toBeFocused();
    } else await expect(manage).toBeFocused();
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
  if(screenshots)await page.screenshot({path:join(screenshots,'acuity-shell','global-command-palette.png')});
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
  await expect(marketing.getByText('12', { exact: true })).toBeVisible();
  await marketing.press('Enter');
  await expect(page.getByRole('heading', { name: 'Marketing', exact: true })).toBeVisible();
});
