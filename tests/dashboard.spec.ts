import { expect,test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('spatial overview uses authorized capabilities and opens the existing workspace',async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/');
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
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
  const input=dialog.getByRole('searchbox',{name:'Find a page, assistant, or skill'});
  await input.fill('Territory Intelligence');
  await input.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant',/command-/);
  await input.press('ArrowUp');
  await input.press('Enter');
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.getByLabel('Skill selection')).toHaveValue('territory-intelligence@1.0.0');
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
