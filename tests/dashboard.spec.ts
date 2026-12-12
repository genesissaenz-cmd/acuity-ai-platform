import { expect,test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const screenshots=process.env.ACUITY_SCREENSHOTS;

test('spatial overview uses authorized capabilities and opens the existing workspace',async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/');
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  if(screenshots)await page.screenshot({path:join(screenshots,'acuity-shell','transition-overview-start.png'),fullPage:true});
  await expect(page.locator('canvas.nucleus-canvas')).toBeVisible();
  await expect(page.locator('.directory-entry')).toHaveCount(7);

  const assistantId='dashboard-assistant-'+randomUUID().slice(0,8);
  const payload={
    baseVersion:0,name:'Dashboard Assistant',description:'Synthetic assistant for domain navigation verification.',domain:'Marketing',
    instructions:'Use approved synthetic references and return drafts for human review.',roles:['admin'],users:[],
    skills:['territory-intelligence@1.0.0'],tools:['knowledge.lookup'],references:[],maxSteps:3,model:'fixture',approval:false,
    useHistory:true,dailyRuns:20,dailySpend:0
  };
  const created=await page.evaluate(async({assistantId,payload})=>{
    const response=await fetch('/api/governance/assistants/'+assistantId,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    return {status:response.status,body:await response.json()};
  },{assistantId,payload});
  expect(created.status,JSON.stringify(created.body)).toBe(201);
  const activated=await page.evaluate(async assistantId=>{
    const response=await fetch('/api/governance/assistants/'+assistantId+'/activation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:1})});
    return {status:response.status,body:await response.json()};
  },assistantId);
  expect(activated.status,JSON.stringify(activated.body)).toBe(200);
  await page.reload();
  await page.getByRole('button',{name:/Explore Marketing/}).click();
  await expect(page.getByRole('heading',{name:'Marketing',exact:true})).toBeVisible();
  await expect(page.getByRole('complementary',{name:'Marketing domain details'})).toContainText('Dashboard Assistant');
  await page.getByRole('link',{name:'Open AI Workspace'}).click();
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.getByRole('combobox',{name:'Assistant'})).toBeVisible();
  await page.getByRole('combobox',{name:'Assistant'}).selectOption(assistantId);
  await page.getByLabel('Skill selection').selectOption('territory-intelligence@1.0.0');
  await expect(page.getByRole('combobox',{name:'Assistant'})).toHaveValue(assistantId);

  await page.goto('/#overview');
  await page.getByRole('button',{name:/Explore Parent/}).click();
  await expect(page.getByRole('heading',{name:'Parent',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Open AI Workspace'}).click();
  await page.getByLabel('Skill selection').selectOption('parent-onboarding-guide@1.0.0');
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.getByLabel('Skill selection')).toHaveValue('parent-onboarding-guide@1.0.0');
});

test('spatial overview respects reduced motion and the workspace command search opens a skill',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  await expect(page.getByRole('status').filter({hasText:'Three-dimensional visualization ready.'})).toBeVisible();
  await page.getByRole('link',{name:'AI Workspace',exact:true}).click();
  await page.keyboard.press('Control+k');
  const dialog=page.getByRole('dialog',{name:'Search Acuity'});
  await expect(dialog).toBeVisible();
  const input=dialog.getByRole('searchbox',{name:'Find a destination or institutional record'});
  await input.fill('Territory Intelligence');
  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant',/command-/);
  await input.press('ArrowUp');
  await input.press('Enter');
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.getByLabel('Skill selection')).toHaveValue('territory-intelligence@1.0.0');
});

test('spatial framework summary and domain directory use the authorized framework response',async({page})=>{
  const [bootstrapResponse,frameworkResponse]=await Promise.all([
    page.request.get('/api/bootstrap'),page.request.get('/api/governance')
  ]);
  const bootstrap=await bootstrapResponse.json();
  const framework=await frameworkResponse.json();
  const authorized=framework.domains.filter((domain:{name:string})=>bootstrap.domains.includes(domain.name));
  const functionTotal=authorized.reduce((sum:number,domain:{framework:{functions:unknown[]}})=>sum+domain.framework.functions.length,0);
  const positionTotal=authorized.reduce((sum:number,domain:{framework:{positions:number}})=>sum+domain.framework.positions,0);
  await page.goto('/#overview');
  const summary=page.getByRole('complementary',{name:'Institutional framework summary'});
  await expect(summary).toContainText(`${bootstrap.domains.length} authorized domains`);
  await expect(summary).toContainText(String(functionTotal));
  await expect(summary).toContainText(String(positionTotal));
  await expect(page.locator('.directory-entry')).toHaveCount(bootstrap.domains.length);
  for(const domain of authorized){
    const entry=page.locator('.directory-entry').filter({hasText:domain.name});
    await expect(entry).toContainText(String(domain.framework.functions.length));
    await expect(entry).toHaveAttribute('aria-label', new RegExp(`${domain.framework.functions.length} defined functions`));
  }
  const annotationState=await page.locator('.domain-annotation').evaluateAll(nodes=>nodes.map(node=>({hidden:(node as HTMLButtonElement).hidden,display:getComputedStyle(node).display})));
  expect(annotationState.filter(node=>!node.hidden&&node.display!=='none')).toHaveLength(Math.min(3,bootstrap.domains.length));
});

test('overview task composer hands off its draft and domain without starting an execution',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await page.locator('#task-context').selectOption({label:'Marketing'});
  await page.getByLabel('Describe an institutional task').fill('Review regional enrollment outreach.');
  await page.getByRole('button',{name:'Continue to AI Workspace'}).click();
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.locator('#task')).toHaveValue('Domain context: Marketing\n\nReview regional enrollment outreach.');
  await expect(page.getByRole('button',{name:/Run task/})).toBeVisible();
});

test('personal dashboard shows only returned authorized domains and capabilities',async({page})=>{
  const response=await page.request.get('/api/bootstrap');
  const original=await response.json();
  const skill=original.skills.find((item:{metadata:{domain:string}})=>item.metadata.domain==='Marketing');
  expect(skill).toBeTruthy();
  const restricted={...original,organization:undefined,domains:['Marketing'],assistants:[],skills:[skill],settings:{...original.settings,role:'viewer'}};
  let governanceRequested=false;
  await page.route('**/api/bootstrap',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(restricted)}));
  await page.route('**/api/governance',route=>{governanceRequested=true;return route.fulfill({status:403,json:{error:'Administrator permission is required.'}});});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  await expect(page.locator('.directory-entry')).toHaveCount(1);
  await expect(page.locator('.directory-entry')).toContainText('Marketing');
  await expect(page.getByRole('link',{name:'Open settings'})).toHaveCount(0);
  await expect(page.getByText('Executive Leadership')).toHaveCount(0);
  expect(governanceRequested).toBe(false);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});

test('empty authorized scope exposes no domains in the overview or task composer and blocks direct administration navigation',async({page})=>{
  const response=await page.request.get('/api/bootstrap');
  const original=await response.json();
  const restricted={...original,organization:undefined,domains:[],assistants:[],skills:[],settings:{...original.settings,role:'viewer'}};
  await page.route('**/api/bootstrap',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(restricted)}));
  await page.setViewportSize({width:1280,height:800});
  await page.goto('/#overview');
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  await expect(page.locator('.directory-entry')).toHaveCount(0);
  await expect(page.getByRole('complementary',{name:'Institutional framework summary'})).toContainText('0 authorized domains');
  await expect(page.locator('#task-context option')).toHaveCount(1);
  await page.goto('/#institutions');
  await expect(page.getByRole('alert')).toContainText('This page requires an authorized role.');
});

test('the spatial shell and renderer persist across workspace transitions',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/#overview');
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  await page.waitForFunction(()=>{
    const stats=(window as unknown as {__acuitySpatialOverview?:{stats:{renderedFrames:number;instanceId:string}}}).__acuitySpatialOverview?.stats;
    return Boolean(stats&&stats.renderedFrames>0&&stats.instanceId!=='unavailable');
  });
  const overview=await page.evaluate(()=>{
    const handle=(window as unknown as {__acuitySpatialOverview?:{stats:{instanceId:string;renderedFrames:number;lastRenderedAt:number|null}}}).__acuitySpatialOverview!;
    (window as unknown as {__shellNode?:Element}).__shellNode=document.querySelector('.acuity-shell-header')!;
    (window as unknown as {__atmosphereNode?:Element}).__atmosphereNode=document.querySelector('.acuity-atmosphere')!;
    (window as unknown as {__documentPath?:string}).__documentPath=location.pathname;
    return {...handle.stats};
  });
  await page.getByRole('link',{name:'AI Workspace',exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:'AI Workspace'})).toBeVisible();
  if(screenshots){await page.waitForTimeout(300);await page.screenshot({path:join(screenshots,'acuity-shell','transition-ai-workspace.png'),fullPage:true});}
  await expect(page.locator('.spatial-overview-layer')).toHaveCount(1);
  await page.waitForTimeout(1300);
  const suspended=await page.evaluate(()=>{
    const handle=(window as unknown as {__acuitySpatialOverview?:{stats:{instanceId:string;renderedFrames:number;lastRenderedAt:number|null}}}).__acuitySpatialOverview!;
    const globals=window as unknown as {__shellNode?:Element;__atmosphereNode?:Element;__documentPath?:string};
    return {...handle.stats,shellPreserved:globals.__shellNode===document.querySelector('.acuity-shell-header'),environmentPreserved:globals.__atmosphereNode===document.querySelector('.acuity-atmosphere'),pathPreserved:globals.__documentPath===location.pathname};
  });
  expect(suspended.shellPreserved).toBe(true);
  expect(suspended.environmentPreserved).toBe(true);
  expect(suspended.pathPreserved).toBe(true);
  expect(suspended.instanceId).toBe(overview.instanceId);
  await page.waitForTimeout(1200);
  const suspendedAgain=await page.evaluate(()=>{
    const stats=(window as unknown as {__acuitySpatialOverview?:{stats:{renderedFrames:number;lastRenderedAt:number|null}}}).__acuitySpatialOverview!.stats;
    return {...stats};
  });
  expect(suspendedAgain.renderedFrames).toBe(suspended.renderedFrames);
  expect(suspendedAgain.lastRenderedAt).toBe(suspended.lastRenderedAt);
  await page.getByRole('link',{name:'Domains',exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:'Domains'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Defined functions',exact:true,level:3})).toBeVisible();
  await page.getByRole('link',{name:'Overview',exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  if(screenshots){await page.waitForTimeout(350);await page.screenshot({path:join(screenshots,'acuity-shell','transition-overview-return.png'),fullPage:true});}
  await page.waitForFunction((frames)=>{
    const stats=(window as unknown as {__acuitySpatialOverview?:{stats:{renderedFrames:number;instanceId:string}}}).__acuitySpatialOverview?.stats;
    return Boolean(stats&&stats.instanceId!== 'unavailable'&&stats.renderedFrames>frames);
  },overview.renderedFrames);
  const resumed=await page.evaluate(()=>({
    ...((window as unknown as {__acuitySpatialOverview:{stats:{instanceId:string;renderedFrames:number;contextLost:boolean;canvasConnected:boolean;drawingBuffer:[number,number];particles:number;geometries:number;textures:number}}}).__acuitySpatialOverview.stats),
    shellPreserved:(window as unknown as {__shellNode?:Element}).__shellNode===document.querySelector('.acuity-shell-header')
  }));
  expect(resumed.instanceId).toBe(overview.instanceId);
  expect(resumed.renderedFrames).toBeGreaterThan(overview.renderedFrames);
  expect(resumed.contextLost).toBe(false);
  expect(resumed.canvasConnected).toBe(true);
  expect(resumed.drawingBuffer.every(dimension=>dimension>0)).toBe(true);
  expect(resumed.particles).toBeGreaterThan(0);
  expect(resumed.geometries).toBeGreaterThan(0);
  expect(resumed.shellPreserved).toBe(true);
});

test('spatial scenes choreograph entry, return, operational navigation and interrupted routes',async({page})=>{
  await page.setViewportSize({width:1440,height:980});
  await page.goto('/#overview');
  const environment=page.locator('.acuity-atmosphere');
  const background=await environment.evaluate(node=>getComputedStyle(node).backgroundImage);
  const shell=page.locator('.acuity-shell-header');
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  if(screenshots){
    await page.screenshot({path:join(screenshots,'acuity-shell','scene-overview.png'),fullPage:true});
    await page.getByRole('complementary',{name:'Institutional framework summary'}).screenshot({path:join(screenshots,'acuity-shell','material-framework-summary.png')});
  }

  await page.getByRole('link',{name:'AI Workspace',exact:true}).click();
  await expect(page.locator('.spatial-overview-layer.is-exiting')).toBeVisible();
  await expect(page.locator('.spatial-workspace-view.is-entering')).toBeVisible();
  await page.waitForFunction(()=>{
    const stage=document.querySelector('.spatial-overview-layer.is-exiting .spatial-stage');
    return Boolean(stage && Number(getComputedStyle(stage).opacity)<.98 && getComputedStyle(stage).transform!=='none');
  },null,{timeout:210});
  const receding=await page.locator('.spatial-stage').evaluate(node=>({opacity:Number(getComputedStyle(node).opacity),transform:getComputedStyle(node).transform}));
  expect(receding.opacity).toBeLessThan(1);
  expect(receding.transform).not.toBe('none');
  if(screenshots){
    await page.screenshot({path:join(screenshots,'acuity-shell','scene-overview-exit-start.png'),fullPage:true});
    await page.screenshot({path:join(screenshots,'acuity-shell','scene-overview-nucleus-receding.png'),fullPage:true});
  }
  await expect(page.getByRole('heading',{level:1,name:'AI Workspace'})).toBeVisible();
  await expect(page.locator('.spatial-workspace-view.is-entering')).toBeVisible();
  if(screenshots){
    await page.screenshot({path:join(screenshots,'acuity-shell','scene-workspace-emerging.png'),fullPage:true});
    await page.waitForTimeout(425);
    await page.screenshot({path:join(screenshots,'acuity-shell','scene-ai-workspace.png'),fullPage:true});
    await page.locator('.workspace-task-panel').screenshot({path:join(screenshots,'acuity-shell','material-primary-task.png')});
    await page.locator('.workspace-context-surface').screenshot({path:join(screenshots,'acuity-shell','material-secondary-context.png')});
  }
  await expect(page.getByLabel('Objective')).toHaveAttribute('placeholder',/institutional work/);
  await expect(page.getByRole('complementary',{name:'Current task context'})).toContainText('review before run');
  expect(await environment.evaluate(node=>getComputedStyle(node).backgroundImage)).toBe(background);
  expect(await shell.count()).toBe(1);

  await expect.poll(()=>page.locator('.acuity-app').getAttribute('data-transition')).toBe('stable');
  await page.getByRole('link',{name:'Overview',exact:true}).click();
  await expect(page.locator('.spatial-workspace-view.is-exiting')).toBeVisible();
  await expect(page.locator('.spatial-overview-layer.is-entering')).toBeVisible();
  if(screenshots){await page.waitForTimeout(100);await page.screenshot({path:join(screenshots,'acuity-shell','scene-workspace-receding.png'),fullPage:true});}
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  if(screenshots){await page.waitForTimeout(145);await page.screenshot({path:join(screenshots,'acuity-shell','scene-overview-returning.png'),fullPage:true});}
  expect(await environment.evaluate(node=>getComputedStyle(node).backgroundImage)).toBe(background);

  await page.getByRole('link',{name:'AI Workspace',exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:'AI Workspace'})).toBeVisible();
  await page.getByRole('link',{name:'Domains',exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:'Domains'})).toBeVisible();
  if(screenshots){await page.waitForTimeout(100);await page.screenshot({path:join(screenshots,'acuity-shell','scene-domain-workspace.png'),fullPage:true});}

  await page.evaluate(()=>{
    location.hash='#knowledge';
    window.setTimeout(()=>{location.hash='#skills';},55);
  });
  await expect(page).toHaveURL(/#skills$/);
  await expect(page.getByRole('heading',{level:1,name:'Skills Studio'})).toBeVisible();
  await expect.poll(()=>page.locator('.acuity-app').getAttribute('data-transition')).toBe('stable');
  await expect(page.locator('.spatial-workspace-view')).toHaveCount(1);
  expect(await shell.count()).toBe(1);
  expect(await environment.evaluate(node=>getComputedStyle(node).backgroundImage)).toBe(background);
  if(screenshots)await page.screenshot({path:join(screenshots,'acuity-shell','scene-interrupted-navigation.png'),fullPage:true});

  await page.setViewportSize({width:900,height:760});
  await page.getByRole('button',{name:'Explore'}).click();
  await expect(page.getByRole('navigation',{name:'Primary navigation'}).getByRole('link',{name:'Overview',exact:true})).toBeVisible();
  if(screenshots){
    await page.screenshot({path:join(screenshots,'acuity-shell','scene-compact-navigation.png'),fullPage:true});
    await page.getByRole('button',{name:'Search Acuity'}).click();
    await page.getByRole('dialog',{name:'Search Acuity'}).screenshot({path:join(screenshots,'acuity-shell','material-transient-search.png')});
  }
});

test('assistant discovery is data-backed and prepares the selected assistant without starting inference',async({page})=>{
  const bootstrap=await (await page.request.get('/api/bootstrap')).json();
  await page.goto('/#assistants');
  await expect(page.getByRole('button',{name:/Administrative Assistant/})).toBeVisible();
  await expect(page.getByRole('button',{name:/Marketing Assistant/})).toBeVisible();
  await page.getByRole('searchbox',{name:'Search assistants'}).fill('Marketing Assistant');
  await expect(page.getByRole('button',{name:/Parent Support/})).toHaveCount(0);
  await page.getByRole('button',{name:/Marketing Assistant/}).click();
  await expect(page.getByRole('heading',{name:'Marketing Assistant'})).toBeVisible();
  await expect(page.getByRole('heading',{name:/Skills/})).toBeVisible();
  await page.getByRole('button',{name:'Prepare a task'}).click();
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.getByLabel('Assistant',{exact:true})).toHaveValue(bootstrap.assistants.find((assistant:{name:string})=>assistant.name==='Marketing Assistant').id);
  await expect(page.getByRole('button',{name:'Run task'})).toBeDisabled();
  await page.getByRole('button',{name:'Search Acuity'}).click();
  const search=page.getByRole('dialog',{name:'Search Acuity'}).getByRole('searchbox');
  await search.fill('Student Intervention');
  await page.getByRole('dialog',{name:'Search Acuity'}).getByRole('button',{name:/Student Intervention/}).click();
  await expect(page).toHaveURL(/#domains$/);
  await expect(page.getByRole('heading',{name:'Teacher & Staff',exact:true})).toBeVisible();
});
