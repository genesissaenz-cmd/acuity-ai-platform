import { expect, test } from '@playwright/test';
import { join } from 'node:path';

test('synthetic marketing campaign reaches referral attribution through its configured assistant',async ({page}) => {
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/#marketing-workflows');
  await page.getByRole('button',{name:'New campaign'}).click();
  await page.getByLabel('Campaign title').fill('Northbridge spring campaign');
  await page.getByLabel('Marketing assistant').selectOption({label:'Marketing Assistant'});
  await page.getByRole('button',{name:'Create synthetic campaign'}).click();
  await page.getByRole('button',{name:'Run fixture drafting'}).click();
  await expect(page.getByText('Stage: needs review.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Approve draft'}).click();
  await page.getByRole('button',{name:'Issue synthetic referral'}).click();
  await page.getByRole('button',{name:'Record mock inquiry'}).click();
  await page.getByRole('button',{name:'Record mock enrollment'}).click();
  await expect(page.getByText('Synthetic match for',{exact:false})).toBeVisible();
  await page.reload();
  await expect(page.getByText('Stage: attributed.',{exact:false})).toBeVisible();
  if (process.env.ACUITY_SCREENSHOTS) await page.screenshot({
    path:join(process.env.ACUITY_SCREENSHOTS,'acuity-v1-marketing-workflow.png'),fullPage:true });
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  if (process.env.ACUITY_SCREENSHOTS) await page.screenshot({
    path:join(process.env.ACUITY_SCREENSHOTS,'acuity-v1-marketing-mobile.png'),fullPage:true });
});
