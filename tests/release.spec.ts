import { test,expect } from '@playwright/test';
import { join } from 'node:path';

const pages = [
  ['overview','Institutional intelligence'],['institutions','Institutions'],['members','Users & Roles'],['domains','Domains'],
  ['assistants','Assistants'],['skills','Skills Studio'],['knowledge','Knowledge Base'],['workspace','AI Workspace'],
  ['evaluations','Evaluation Lab'],['marketing-workflows','Marketing Workflow'],['tools','Tools & Integrations'],
  ['providers','AI Providers'],['history','Execution History'],['usage','Usage & Costs']
] as const;
const ready=['At a glance','Cedar Valley Learning Center','Institution memberships','Defined functions','Administrative Assistant',
  'Skill registry','Reference materials','Conversations','Evaluation scenarios','Campaigns',
  'Available tools','Disconnected · authorization required','Execution log','Usage ledger'];
for (const [width,height] of [[1920,1080],[1440,1000],[1280,900],[820,1024],[390,844]]) {
  test('all release modules at '+width+'px',async ({page})=>{
    await page.setViewportSize({width,height});
    const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    for (const [[route,title],loaded] of pages.map((entry,index)=>[entry,ready[index]] as const)) {
      await page.goto('/#'+route);
      await expect(page.getByRole('heading',{level:1,name:title})).toBeVisible();
      await expect(page.getByText(loaded,{exact:false}).filter({visible:true}).first()).toBeVisible();
      if(route!=='overview'){
        await expect(page.locator('.acuity-shell-header')).toBeVisible();
        await expect(page.locator('.spatial-workspace-view')).toBeVisible();
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),route+' at '+width).toBeLessThanOrEqual(width);
      if (process.env.ACUITY_SCREENSHOTS && [1440,390].includes(width)) {
        await page.screenshot({path:join(process.env.ACUITY_SCREENSHOTS,'acuity-shell',width+'-'+route+'.png'),fullPage:true});
      }
    }
    expect(errors).toEqual([]);
  });
}
