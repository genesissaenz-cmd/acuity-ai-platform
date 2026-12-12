import { expect, test } from '@playwright/test';

test('authorized capability relationships prepare a task and preserve the directory', async ({page}) => {
  await page.goto('/#assistants');
  await page.getByRole('button', {name:'Relationships', exact:true}).click();
  const graph = page.locator('.capability-relationships');
  await expect(graph).toBeVisible();
  await graph.getByRole('button',{name:'Administrative Brief',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(graph.locator('.relationship-inspector')).toContainText('Version');
  await page.getByRole('button',{name:'Directory',exact:true}).click();
  await expect(page.locator('.assistant-detail')).toBeVisible();
  await page.getByRole('button',{name:'Relationships',exact:true}).click();
  await graph.getByRole('button',{name:'Administrative Brief',exact:true}).click();
  await graph.getByRole('button',{name:'Prepare a task'}).click();
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.locator('.workspace-context-disclosure')).toContainText('Administrative Brief');
  await expect(page.getByRole('button',{name:'Run task'})).toBeDisabled();
  await page.getByRole('link',{name:'Domains',exact:true}).click();
  await page.getByRole('button',{name:'Relationships',exact:true}).click();
  await expect(graph).toContainText('Defined functions');
  await expect(graph).toContainText('Allocated positions');
});

test('optical relighting tracks a local pointer and respects reduced motion', async ({page}) => {
  await page.setViewportSize({width:1180,height:764});
  await page.goto('/#knowledge');
  const surface=page.locator('.reference-directory');
  const reflection=()=>surface.evaluate(element=>getComputedStyle(element,'::before').backgroundImage);
  await expect(surface).toBeVisible();
  const resting=await reflection();
  await surface.hover({position:{x:40,y:35}});
  await expect.poll(reflection).not.toBe(resting);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect.poll(reflection).toBe(resting);
});

test('nucleus reverses an interrupted morph without replacing the renderer', async ({page}) => {
  await page.goto('/#overview');
  await page.waitForFunction(() => (window.__acuitySpatialOverview?.stats.renderedFrames ?? 0) > 0);
  const identity = () => page.evaluate(() => {
    const {instanceId, particles} = window.__acuitySpatialOverview!.stats;
    return {instanceId, particles};
  });
  const original = await identity();
  await page.evaluate(() => window.__acuitySpatialOverview!.setDeparting(true));
  await page.waitForFunction(() => {
    const nucleus = window.__acuitySpatialOverview!;
    if (nucleus.morphProgress <= 0 || nucleus.morphProgress >= 1) return false;
    nucleus.setDeparting(false);
    return true;
  });
  await page.waitForFunction(() => window.__acuitySpatialOverview!.morphProgress === 0);
  expect(await identity()).toEqual(original);
  await page.evaluate(() => window.__acuitySpatialOverview!.setDeparting(true));
  await page.waitForFunction(() => window.__acuitySpatialOverview!.morphProgress === 1);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(() => window.__acuitySpatialOverview!.morphProgress === 0);
  expect(await identity()).toEqual(original);
});
