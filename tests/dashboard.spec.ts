import { expect,test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('domain network and directory navigate authorized assistants and skills',async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/');
  await expect(page.getByRole('heading',{level:1,name:'Institutional intelligence'})).toBeVisible();
  const network=page.getByRole('region',{name:'Acuity Intelligence Network'});
  await expect(network).toBeVisible();
  await expect(page.locator('.domain-node')).toHaveCount(7);
  const domainDetails=page.locator('.function-list');
  await expect(domainDetails).not.toHaveAttribute('open','');
  await page.getByText('Domain details',{exact:true}).click();
  await expect(domainDetails).toBeVisible();
  await expect(domainDetails).toContainText('7 domains · 82 functions · 30 positions');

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
  await page.getByRole('button',{name:/Select Marketing domain/}).click();
  await page.getByText('Assistants & skills',{exact:true}).click();
  const assistant=page.getByRole('button',{name:'Dashboard Assistant v1'});
  await expect(assistant).toBeVisible();
  await assistant.click();
  await expect(assistant).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Open Dashboard Assistant in AI Workspace'}).click();
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.getByRole('combobox',{name:'Assistant'})).toHaveValue(assistantId);

  await page.goto('/#overview');
  await page.getByText('Assistants & skills',{exact:true}).click();
  await page.getByRole('button',{name:'Use Territory Intelligence in AI Workspace'}).click();
  await expect(page).toHaveURL(/#workspace$/);
  await expect(page.getByLabel('Skill selection')).toHaveValue('territory-intelligence@1.0.0');

  await page.goto('/#overview');
  await page.getByRole('tab',{name:'Directory'}).click();
  const search=page.getByRole('searchbox',{name:'Search authorized domains, functions, assistants, and skills'});
  await search.fill('Parent Onboarding Guide');
  const parent=page.locator('.directory-entry').filter({hasText:'Parent'});
  await expect(parent).toBeVisible();
  await expect(page.locator('.directory-entry')).toHaveCount(1);
  await parent.click();
  await expect(page.getByRole('heading',{name:'Parent',exact:true})).toBeVisible();
  const capabilities=page.locator('.capability-deck');
  if(await capabilities.getAttribute('open')===null)await page.getByText('Assistants & skills',{exact:true}).click();
  await expect(page.getByRole('button',{name:'Use Parent Onboarding Guide in AI Workspace'})).toBeVisible();
  await page.getByRole('button',{name:'Use Parent Onboarding Guide in AI Workspace'}).click();
  await expect(page.getByLabel('Skill selection')).toHaveValue('parent-onboarding-guide@1.0.0');
});

test('keyboard command search opens a skill and the network honors reduced motion',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');
  await expect(page.locator('.network-scene')).toHaveAttribute('data-motion','reduced');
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

test('personal dashboard shows only returned authorized domains and capabilities',async({page})=>{
  const response=await page.request.get('/api/bootstrap');
  const original=await response.json();
  const skill=original.skills.find((item:{metadata:{domain:string}})=>item.metadata.domain==='Marketing');
  expect(skill).toBeTruthy();
  const restricted={...original,organization:undefined,assistants:[],skills:[skill],settings:{...original.settings,role:'viewer'}};
  let governanceRequested=false;
  await page.route('**/api/bootstrap',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(restricted)}));
  await page.route('**/api/governance',route=>{governanceRequested=true;return route.fulfill({status:403,json:{error:'Administrator permission is required.'}});});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await expect(page.getByRole('heading',{level:1,name:'My intelligence workspace'})).toBeVisible();
  await expect(page.locator('.domain-node')).toHaveCount(1);
  await expect(page.locator('.domain-index button')).toHaveCount(1);
  await expect(page.locator('.domain-node')).toContainText('Marketing');
  await expect(page.getByRole('button',{name:'Open settings'})).toHaveCount(0);
  await expect(page.getByText('Executive Leadership')).toHaveCount(0);
  expect(governanceRequested).toBe(false);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
