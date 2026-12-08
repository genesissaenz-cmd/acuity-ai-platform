import { test,expect } from '@playwright/test';
import { join } from 'node:path';

const pages = [
  ['overview','Institutional intelligence'],['institutions','Institutions'],['members','Users & Roles'],['domains','Domains'],
  ['assistants','Assistants'],['skills','Skills Studio'],['knowledge','Knowledge Base'],['workspace','AI Workspace'],
  ['evaluations','Evaluation Lab'],['marketing-workflows','Marketing Workflow'],['tools','Tools & Integrations'],
  ['providers','AI Providers'],['history','Execution History'],['usage','Usage & Costs']
] as const;
const ready=['Acuity Intelligence Network','Institutions','Institution memberships','Institutional framework','Assistant profiles',
  'Skill registry','Reference materials','Conversations','Evaluation scenarios','Synthetic campaigns',
  'Local tool registry','OpenAI','Execution log','Usage ledger'];
for (const [width,height] of [[1920,1080],[1440,1000],[1280,900],[820,1024],[390,844]]) {
  test('all release modules at '+width+'px',async ({page})=>{
    await page.setViewportSize({width,height});
    const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    for (const [[route,title],loaded] of pages.map((entry,index)=>[entry,ready[index]] as const)) {
      await page.goto('/#'+route);
      await expect(page.getByRole('heading',{level:1,name:title})).toBeVisible();
      await expect(page.getByRole('heading',{level:2,name:loaded,exact:true})).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),route+' at '+width).toBeLessThanOrEqual(width);
      if (process.env.ACUITY_SCREENSHOTS) {
        await page.screenshot({path:join(process.env.ACUITY_SCREENSHOTS,'acuity-rc',width+'-'+route+'.png'),fullPage:true});
      }
    }
    expect(errors).toEqual([]);
  });
}
