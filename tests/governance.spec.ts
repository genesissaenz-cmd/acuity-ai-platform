import { test, expect } from '@playwright/test';
import { join } from 'node:path';

test('institution and assistant management are connected to Workspace execution',async ({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/#institutions');
  await expect(page.getByText('Northbridge Learning Institute',{exact:true}).filter({visible:true}).first()).toBeVisible();
  await expect(page.getByRole('button',{name:'Cedar Valley Learning Center'})).toBeVisible();
  await page.getByRole('link',{name:'Assistants',exact:true}).click();
  await expect(page.getByRole('button',{name:/Parent Support/})).toBeVisible();
  await page.getByRole('button',{name:'Manage assistants'}).click();
  await page.getByRole('button',{name:/Marketing Assistant/}).click();
  await expect(page.getByRole('heading',{name:'Version history'})).toBeVisible();
  if(process.env.ACUITY_SCREENSHOTS){
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:join(process.env.ACUITY_SCREENSHOTS,'acuity-v1-assistants.png'),fullPage:true});
  }
  await page.getByRole('link',{name:'AI Workspace',exact:true}).click();
  await page.getByLabel('Assistant',{exact:true}).selectOption('marketing-assistant');
  await page.getByLabel('Objective').fill('Draft a marketing email');
  await page.getByRole('button',{name:'Run task'}).click();
  await expect(page.getByRole('heading',{name:'Content Development',exact:true})).toBeVisible();
  await expect(page.getByLabel('Objective')).toHaveValue('');
  await page.getByRole('button',{name:'Archive conversation'}).click();
  await expect(page.getByRole('button',{name:'Restore conversation'})).toBeVisible();
  await page.goto('/#usage');
  await page.getByRole('button',{name:'Run usage report'}).click();
  await expect(page.getByRole('cell',{name:'Marketing Assistant',exact:true})).toBeVisible();
  await page.setViewportSize({width:820,height:1040});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(820);
});
