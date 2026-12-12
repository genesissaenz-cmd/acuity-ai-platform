import { expect,test } from '@playwright/test';

test('persistent ambient lights and compact operational compositions render across route changes',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/#overview');
  await expect(page.locator('.domain-annotation:visible')).toHaveCount(3);
  const leaders=await page.locator('.domain-leaders .leader').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')).filter(Boolean));
  expect(leaders).toHaveLength(3);
  expect(leaders.every(path=>(path?.match(/\bL\b/g)??[]).length===1)).toBe(true);
  const lighting=page.locator('.acuity-atmosphere');
  const originalLighting=await lighting.elementHandle();
  const transform=()=>lighting.evaluate(el=>getComputedStyle(el,'::before').transform);
  const before=await transform();
  await expect.poll(transform).not.toBe(before);

  await page.getByRole('link',{name:'AI Workspace',exact:true}).click();
  await expect(page).toHaveURL(/#workspace$/);
  expect(await lighting.evaluate((current,previous)=>current===previous,originalLighting)).toBe(true);
  await expect(page.locator('.conversation-layout')).toBeVisible();
  await expect(page.locator('.workspace-context-disclosure')).toBeVisible();
  await expect(page.locator('.workspace-context-surface')).toHaveCount(0);
  const columns=await page.locator('.conversation-layout').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(2);

  await page.getByRole('link',{name:'Domains',exact:true}).click();
  const tabs=page.getByRole('tab');
  await expect(tabs).toHaveCount(4);
  for(const label of ['Functions','Positions','Assistants','Skills']){
    await page.getByRole('tab',{name:label}).click();
    await expect(page.getByRole('tab',{name:label})).toHaveAttribute('aria-selected','true');
    await expect(page.getByRole('tabpanel')).toBeVisible();
  }
  await expect(page.locator('.domain-workspace-list button small').first()).toContainText('functions');

  await page.getByRole('link',{name:'Assistants',exact:true}).click();
  await expect(page.locator('.assistant-optical-window')).toBeVisible();
  await expect(page.locator('.assistant-optical-window .assistant-directory-tools')).toBeVisible();
  await expect(page.locator('.assistant-optical-window .assistant-results')).toBeVisible();

  await page.emulateMedia({reducedMotion:'reduce'});
  await expect.poll(()=>lighting.evaluate(el=>getComputedStyle(el,'::before').animationName)).toBe('none');
});
