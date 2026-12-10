import { expect, test } from '@playwright/test';
import { join } from 'node:path';

const screenshots = process.env.ACUITY_SCREENSHOTS;
test('desktop workflow from overview to persisted results and usage', async ({ page }) => {
  await page.setViewportSize({ width:1440, height:960 });
  const errors: Error[] = [];
  page.on('pageerror', error => errors.push(error));
  await page.goto('/');
  await expect(page.getByRole('heading',{ name:'Institutional intelligence' })).toBeVisible();
  await expect(page.locator('canvas.nucleus-canvas')).toBeVisible();
  await expect(page.locator('.directory-caption')).toContainText('7 authorized domains');
  const logo = await page.locator('.brand-mark img').boundingBox();
  expect(logo?.width).toBeLessThanOrEqual(23);
  expect(logo?.height).toBeLessThanOrEqual(23);
  if (screenshots) await page.screenshot({ path:join(screenshots,'acuity-v12-final-control-center.png'), fullPage:true });
  await page.getByRole('link',{name:'AI Workspace',exact:true}).click();
  await expect(page.getByRole('heading',{name:'AI Workspace'})).toBeVisible();
  await page.getByRole('link',{name:'Skills Studio',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Skill registry'})).toBeVisible();
  await page.getByRole('button',{name:'Territory Intelligence'}).click();
  await expect(page.getByText('knowledge.lookup',{exact:true})).toBeVisible();
  await page.getByRole('link',{ name:'Knowledge Base' }).click();
  await page.getByRole('searchbox').fill('Northbridge');
  await expect(page.getByText('Northbridge territory profile')).toBeVisible();
  await expect(page.getByText('Enrollment messaging guidelines')).toHaveCount(0);
  await page.getByRole('link',{ name:'AI Workspace', exact:true }).click();
  await page.getByRole('button',{ name:/Plan a Northbridge enrollment campaign/ }).click();
  await expect(page.getByRole('textbox',{ name:'Task brief' })).toHaveValue(/Northbridge/);
  await page.getByRole('textbox',{ name:'Task brief' }).fill('Research Northbridge territory, plan a campaign and draft an email.');
  await page.getByRole('button',{ name:'Run task' }).click();
  await expect(page.getByRole('heading',{ name:'Content Development' })).toBeVisible();
  await expect(page.getByRole('heading',{ name:'Territory Intelligence' })).toBeVisible();
  await expect(page.getByRole('heading',{ name:'Campaign Strategy' })).toBeVisible();
  await expect(page.getByText('Northbridge territory profile')).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Task brief'})).toHaveValue('');
  await expect(page.getByRole('heading',{name:/Research Northbridge territory/})).toBeVisible();
  if (screenshots) await page.screenshot({ path:join(screenshots,'acuity-v12-final-workspace.png'), fullPage:true });
  await page.getByRole('button',{ name:'Use as follow-up context' }).click();
  await expect(page.getByText('Follow-up context attached')).toBeVisible();
  await page.getByRole('button',{ name:'Remove', exact:true }).click();
  await page.getByRole('link',{ name:'Execution History',exact:true }).click();
  await page.reload();
  await page.getByRole('button',{ name:/Research Northbridge/ }).click();
  await expect(page.getByRole('heading',{ name:'Execution details' })).toBeVisible();
  await page.getByRole('link',{ name:'Usage & Costs' }).click();
  await expect(page.getByText('No provider usage recorded.',{ exact:false })).toBeVisible();
  await page.getByRole('link',{ name:'AI Providers' }).click();
  await expect(page.getByText('Disconnected · authorization required')).toBeVisible();
  await expect(page.getByText('Live mode is disabled for V1.2.',{exact:false})).toBeVisible();
  expect(errors).toEqual([]);
});
test('mobile navigation, keyboard focus, and API error feedback', async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await page.goto('/');
  await expect(page.getByRole('heading',{ name:'Institutional intelligence' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  if (screenshots) await page.screenshot({ path:join(screenshots,'acuity-v12-final-mobile.png'), fullPage:true });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link',{ name:'Skip to content' })).toBeFocused();
  await page.getByRole('button',{ name:'Open product navigation' }).click();
  await page.getByRole('link',{ name:'AI Workspace', exact:true }).click();
  await expect(page.getByRole('button',{ name:'Open navigation' })).toBeVisible();
  await expect(page.getByRole('button',{ name:'Run task' })).toBeDisabled();
  await page.route('**/api/runs', route => route.fulfill({ status:429, json:{ error:'Execution limit reached.' } }));
  await page.getByRole('textbox',{ name:'Task brief' }).fill('Draft an enrollment email');
  await page.getByRole('button',{ name:'Run task' }).click();
  await expect(page.getByRole('alert')).toHaveText('Execution limit reached.');
  await expect(page.getByRole('textbox',{ name:'Task brief' })).toHaveValue('Draft an enrollment email');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('create, validate, test, activate, invoke, revise and roll back a governed skill', async ({ page }) => {
  await page.setViewportSize({ width:1440,height:980 });
  await page.goto('/#domains');
  await expect(page.getByRole('cell',{ name:'Teacher & Staff',exact:true })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(8);
  await page.getByRole('button',{ name:'Expand sidebar' }).click();
  await page.getByRole('button',{ name:'Collapse sidebar' }).click();
  await expect(page.getByRole('button',{ name:'Expand sidebar' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button',{ name:'Expand sidebar' })).toBeVisible();
  await page.getByRole('button',{ name:'Expand sidebar' }).click();
  await page.getByRole('link',{ name:'Knowledge Base' }).click();
  await page.getByRole('button',{ name:'Add reference' }).click();
  await page.getByLabel('Import plain text').setInputFiles({
    name:'community-sample.txt', mimeType:'text/plain',
    buffer:Buffer.from('Fictional community guidelines for Northbridge parents.')
  });
  await page.getByLabel('Source title').fill('Parent outreach guidelines');
  await page.getByLabel('Reference domain',{exact:true}).selectOption('Parent');
  await page.getByRole('button',{ name:'Save reference draft' }).click();
  await expect(page.getByText('Reference draft saved.',{ exact:false })).toBeVisible();
  await page.getByText('Parent outreach guidelines',{exact:true}).click();
  await page.getByRole('button',{ name:'Approve reference' }).click();
  await expect(page.getByText('Reference version approved.')).toBeVisible();

  await page.getByRole('link',{ name:'Skills Studio' }).click();
  await page.getByRole('button',{ name:'New draft' }).click();
  await page.getByLabel('Skill identifier').fill('community-brief');
  await page.getByLabel('Skill title').fill('Community Brief');
  await page.getByLabel('Skill domain',{exact:true}).selectOption('Parent');
  await page.getByLabel('Owner').fill('Enrollment team');
  await page.getByLabel('Description').first().fill('Outline a fictional parent outreach brief.');
  await page.getByLabel('Expected input').fill('Community and audience');
  await page.getByLabel('Expected output').fill('One-page parent brief');
  await page.getByLabel('Evaluation criteria').fill('Check claims against approved sources.');
  await page.getByLabel('Routing phrases').fill('community brief');
  await page.getByLabel('Instructions').fill('Use approved sources and mark unknown facts.');
  await page.getByLabel('viewer',{exact:true}).check();
  await page.getByLabel('Synthetic data lookup').check();
  await page.getByLabel('Parent outreach guidelines').check();
  await page.getByRole('button',{ name:'Validate',exact:true }).click();
  await expect(page.getByText('Skill definition validated.')).toBeVisible();
  await page.getByRole('button',{ name:'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await page.getByRole('button',{ name:'Inspect SKILL.md' }).click();
  await expect(page.getByText('name: community-brief',{exact:false})).toBeVisible();
  await page.getByLabel('Fixture test task').fill('Create a community brief for Northbridge');
  await page.getByRole('button',{ name:'Test version' }).click();
  await expect(page.getByRole('heading',{ name:'Fixture test result' })).toBeVisible();
  await page.getByRole('button',{ name:'Approve version' }).click();
  await expect(page.getByText('Version approved.')).toBeVisible();
  await page.getByRole('button',{ name:'Activate',exact:true }).click();
  await expect(page.getByText('Active version updated.')).toBeVisible();
  if (screenshots) {
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path:join(screenshots,'acuity-v12-final-studio.png'),fullPage:true });
  }

  await page.getByRole('link',{ name:'AI Workspace',exact:true }).click();
  await page.getByRole('button',{ name:'New conversation' }).click();
  await page.getByLabel('Conversation title').fill('Northbridge planning');
  await page.getByRole('button',{ name:'Create conversation' }).click();
  await expect(page.getByRole('heading',{ name:'Northbridge planning' })).toBeVisible();
  await page.getByLabel('Task brief').fill('Prepare a community brief for Northbridge parents');
  await page.getByLabel('Skill selection').selectOption('community-brief@1.0.0');
  await page.getByRole('button',{ name:'Run task' }).click();
  await expect(page.getByRole('heading',{ name:'Community Brief',exact:true })).toBeVisible();
  await expect(page.getByText('Parent outreach guidelines',{exact:false})).toBeVisible();
  await page.getByText('Skill and tool trace',{exact:true}).click();
  await expect(page.getByRole('cell',{ name:'community-brief@1.0.0' })).toBeVisible();
  const artifact = page.waitForEvent('download');
  await page.getByRole('button',{ name:'Download result' }).click();
  expect((await artifact).suggestedFilename()).toBe('acuity-result.txt');
  await page.getByRole('button',{ name:'Rename',exact:true }).click();
  await page.getByLabel('Conversation title').fill('Northbridge follow-up');
  await page.getByRole('button',{ name:'Save title' }).click();
  await page.getByLabel('Task brief').fill('Summarize the next step');
  await page.getByRole('button',{ name:'Run task' }).click();
  await expect(page.getByText(/Prior conversation context/)).toBeVisible();
  await page.reload();
  await page.getByRole('button',{ name:'Northbridge follow-up' }).click();
  await expect(page.locator('summary').getByText('Summarize the next step',{exact:true})).toBeVisible();

  await page.getByRole('link',{ name:'Skills Studio' }).click();
  await page.getByRole('button',{ name:'Community Brief',exact:true }).click();
  await page.getByRole('button',{ name:'Create revision' }).click();
  await expect(page.getByLabel('Version',{exact:true})).toHaveValue('1.0.1');
  await page.getByLabel('Expected output').fill('Revised two-page brief');
  await page.getByRole('button',{ name:'Save draft' }).click();
  await page.getByRole('button',{ name:'Approve version' }).click();
  await page.getByRole('button',{ name:'Set active version' }).click();
  await expect(page.getByText('Active version updated.')).toBeVisible();
  await page.getByRole('row').filter({hasText:'1.0.0'}).getByRole('button',{name:'Community Brief'}).click();
  await page.getByRole('button',{ name:'Roll back to this version' }).click();
  await expect(page.getByText('v1.0.0 · Active')).toBeVisible();
  await page.getByRole('link',{name:'Evaluation Lab'}).click();
  await page.getByRole('button',{name:'New scenario'}).click();
  await page.getByLabel('Scenario title').fill('Parent brief regression');
  await page.getByLabel('Approved skill version').selectOption('community-brief@1.0.0');
  await page.getByLabel('Scenario task').fill('Prepare a community brief for Northbridge parents');
  await page.getByLabel('Expected text').fill('One-page parent brief');
  await page.getByRole('button',{name:'Save scenario'}).click();
  await page.getByRole('button',{name:'Run selected scenario'}).click();
  await expect(page.getByText('1 evaluation recorded.')).toBeVisible();
  await page.getByLabel('Comparison version',{exact:true}).selectOption('community-brief@1.0.1');
  await page.getByRole('button',{name:'Run comparison'}).click();
  const compare = page.getByLabel('Compare retained result');
  await expect(compare).toBeVisible();
  await compare.selectOption({index:1});
  const comparison = page.getByRole('table',{name:'Comparison for scenario revision 1'});
  await expect(comparison.getByRole('row',{name:'Expected text Fail Pass'})).toBeVisible();
  if (screenshots) {
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({path:join(screenshots,'acuity-v12-final-version-comparison.png'),fullPage:true});
  }
});

test('evaluation scenarios run as a suite, retain failures and export deterministic results', async ({ page }) => {
  await page.setViewportSize({ width:1440,height:1000 });
  await page.goto('/#evaluations');
  await expect(page.getByRole('heading',{ name:'Evaluation Lab' })).toBeVisible();
  await page.getByRole('button',{ name:'New scenario' }).click();
  await page.getByLabel('Scenario title').fill('Northbridge attribution');
  await page.getByLabel('Approved skill version').selectOption('territory-intelligence@1.0.0');
  await page.getByLabel('Scenario task').fill('Research the Northbridge territory');
  await page.getByLabel('Expected tools').fill('knowledge.lookup');
  await page.getByLabel('Expected source IDs').fill('demo-territory');
  await page.getByRole('button',{ name:'Save scenario' }).click();
  await expect(page.getByText('Scenario saved.')).toBeVisible();

  await page.getByRole('button',{ name:'New scenario' }).click();
  await page.getByLabel('Scenario title').fill('Missing reference control');
  await page.getByLabel('Approved skill version').selectOption('territory-intelligence@1.0.0');
  await page.getByLabel('Scenario task').fill('Research the Northbridge territory');
  await page.getByLabel('Expected source IDs').fill('missing-source');
  await page.getByRole('button',{ name:'Save scenario' }).click();
  await expect(page.getByText('Scenario saved.')).toBeVisible();
  await page.getByRole('checkbox',{ name:'Select Northbridge attribution' }).check();
  await page.getByRole('button',{ name:'Run selected suite' }).click();
  await expect(page.getByText('2 evaluations recorded.')).toBeVisible();
  await page.reload();
  const resultHistory = page.getByRole('heading',{name:'Result history'}).locator('../..');
  await expect(resultHistory.getByRole('row').filter({hasText:'Northbridge attribution'}).getByText('pass',{exact:true})).toBeVisible();
  await expect(resultHistory.getByRole('row').filter({hasText:'Missing reference control'}).getByText('fail',{exact:true})).toBeVisible();
  await resultHistory.getByRole('button',{name:'Missing reference control'}).click();
  await expect(page.getByRole('row').filter({hasText:'Source attribution'}).getByText('Fail',{exact:true})).toBeVisible();
  if (screenshots) {
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path:join(screenshots,'acuity-v12-final-evaluation-lab.png'),fullPage:true });
  }
  const file = page.waitForEvent('download');
  await page.getByRole('button',{name:'Export report'}).click();
  expect((await file).suggestedFilename()).toBe('acuity-evaluations.json');
  await page.setViewportSize({ width:390,height:844 });
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  if (screenshots) {
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({ path:join(screenshots,'acuity-v12-final-evaluation-mobile.png'),fullPage:true });
  }
});

test('retries a lost execution response without creating a duplicate', async ({ page }) => {
  const brief = 'Draft a fixture email for a lost-response recovery check';
  await page.goto('/#workspace');
  await page.getByRole('textbox',{name:'Task brief'}).fill(brief);
  let lost = false;
  await page.route('**/api/runs',async route => {
    if (lost) return route.continue();
    lost = true;
    const response = await route.fetch();
    expect(response.status()).toBe(202);
    await route.abort('failed');
  });
  await page.getByRole('button',{name:'Run task'}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:brief,exact:true})).toBeVisible();
  await page.getByRole('textbox',{name:'Task brief'}).fill(brief);
  await page.getByRole('button',{name:'Run task'}).click();
  await expect(page.getByRole('textbox',{name:'Task brief'})).toHaveValue('');
  await expect(page.locator('.conversation-turn summary').filter({hasText:brief})).toHaveCount(1);
  const history = await (await page.request.get('/api/bootstrap')).json();
  expect(history.runs.filter((run:{task:string}) => run.task === brief)).toHaveLength(1);
});
