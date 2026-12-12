import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { stringify } from 'yaml';

test('import a governed draft and archive an approved reference from the UI',async ({ page }) => {
  const markdown = '---\n'+stringify({
    name:'imported-support-rubric',description:'Prepare a synthetic support triage brief.',
    metadata:{ title:'Imported Support Rubric',version:'1.0.0',domain:'Parent',owner:'Sandbox team',
      roles:'admin',tools:'',input:'Synthetic question',output:'Reviewable triage brief',
      approvals:'Human review',evaluation:'Preserves fixture labeling',status:'Active',match:'support rubric' }
  })+'---\nUse only approved public information and hand off unclear cases to a human reviewer.\n';
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/#skills');
  const file = page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'Import SKILL.md'}).click();
  await (await file).setFiles({name:'SKILL.md',mimeType:'text/markdown',buffer:Buffer.from(markdown)});
  await expect(page.getByText('SKILL.md imported as a draft.')).toBeVisible();
  await expect(page.getByRole('row').filter({hasText:'Imported Support Rubric'})).toContainText('Draft');
  await page.getByRole('button',{name:'Approve version'}).click();
  await expect(page.getByText('Version approved.')).toBeVisible();
  await page.getByRole('button',{name:'Activate',exact:true}).click();
  await expect(page.getByText('Active version updated.')).toBeVisible();
  page.once('dialog',dialog => void dialog.accept());
  await page.getByRole('button',{name:'Retire version'}).click();
  await expect(page.getByRole('row').filter({hasText:'Imported Support Rubric'})).toContainText('Retired');
  if (process.env.ACUITY_SCREENSHOTS) {
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({path:join(process.env.ACUITY_SCREENSHOTS,'acuity-v1-skill-governance.png'),fullPage:true});
  }

  await page.goto('/#knowledge');
  await page.getByRole('button',{name:'Add reference'}).click();
  await page.getByLabel('Source title').fill('Archived support fixture');
  await page.getByLabel('Provenance').fill('Synthetic browser regression');
  await page.getByLabel('Reference text').fill('A synthetic source for archive verification.');
  await page.getByRole('button',{name:'Save reference draft'}).click();
  await expect(page.getByText(/Reference draft saved/)).toBeVisible();
  await page.getByRole('button',{name:/Archived support fixture/}).click();
  await page.getByRole('button',{name:'Approve reference'}).click();
  await expect(page.getByText('Reference version approved.')).toBeVisible();
  await page.getByRole('button',{name:'Archive reference'}).click();
  await expect(page.getByText('Reference archived.')).toBeVisible();
  const bootstrap = await (await page.request.get('/api/bootstrap')).json();
  expect(bootstrap.knowledge.some((reference:{title:string}) => reference.title === 'Archived support fixture')).toBe(false);
  await expect(page.getByRole('button',{name:/Archived support fixture/})).toHaveCount(1);
  await expect(page.getByRole('button',{name:/Archived support fixture/})).toContainText('Archived');
});
