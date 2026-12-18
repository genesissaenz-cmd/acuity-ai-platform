import { chromium } from 'playwright';
const baseline = process.env.ACUITY_BASELINE_URL;
const root='outputs/final-creative-engineering';
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:1180,height:764}, recordVideo:{dir:'/tmp/acuity-final-video',size:{width:1180,height:764}}});
const page=await context.newPage();
const url='http://127.0.0.1:4173/?preview=final-creative#';
const shot=async name=>page.screenshot({path:`${root}/after/${name}.png`,fullPage:true});
try {
 if (baseline) {
   const before = await browser.newPage({viewport:{width:1180,height:764}});
   try {
     await before.goto(baseline+'/#overview');
     await before.waitForFunction(()=>window.__acuitySpatialOverview?.stats.renderedFrames>0);
     await before.screenshot({path:`${root}/before/01-overview.png`, fullPage:true});
     await before.getByRole('link',{name:'Assistants',exact:true}).click();
     await before.locator('.assistant-detail').waitFor();
     await before.screenshot({path:`${root}/before/05-assistants-directory.png`, fullPage:true});
   } finally {
     await before.close();
   }
 }
 await page.goto(url+'overview');
 await page.waitForFunction(()=>window.__acuitySpatialOverview?.stats.renderedFrames>0);
 await shot('01-overview');
 await page.evaluate(()=>window.__acuitySpatialOverview.setDeparting(true));
 await page.waitForFunction(()=>window.__acuitySpatialOverview.morphProgress>.1);
 await shot('02-transforming');
 await page.waitForFunction(()=>window.__acuitySpatialOverview.morphProgress===1);
 await shot('03-contracted');
 await page.evaluate(()=>window.__acuitySpatialOverview.setDeparting(false));
 await page.waitForFunction(()=>window.__acuitySpatialOverview.morphProgress===0);
 await shot('04-restored');
 await page.getByRole('link',{name:'AI Workspace',exact:true}).click();
 await page.locator('.workspace-context-disclosure').waitFor();
 await shot('15-overview-to-workspace');
 await page.getByRole('link',{name:'Overview',exact:true}).click();
 await page.waitForFunction(()=>window.__acuitySpatialOverview?.morphProgress===0);
 await page.getByRole('link',{name:'Assistants',exact:true}).click();
 await page.locator('.assistant-detail').waitFor();
 await shot('05-assistants-directory');
 await page.getByRole('button',{name:'Relationships',exact:true}).click();
 const graph=page.locator('.capability-relationships');
 await graph.waitFor();
 await shot('06-assistant-relationships');
 await graph.getByRole('button',{name:'Administrative Brief',exact:true}).click();
 await shot('07-capability-inspector');
 await graph.getByRole('button',{name:'Prepare a task'}).click();
 await page.locator('.workspace-context-disclosure summary').click();
 await shot('08-task-handoff');
 await page.getByRole('link',{name:'Domains',exact:true}).click();
 await page.getByRole('button',{name:'Relationships',exact:true}).click();
 await shot('09-domain-relationships');
 await page.getByRole('link',{name:'Knowledge Base',exact:true}).click();
 await page.locator('.knowledge-inspector').waitFor();
 await page.mouse.move(0,0);
 await shot('10-optical-rest');
 await page.locator('.reference-directory').hover({position:{x:180,y:90}});
 await shot('11-optical-response');
 await page.goto(url+'skills');
 await page.getByRole('heading',{name:'Skill registry'}).waitFor();
 await shot('12-administration');
 await page.setViewportSize({width:390,height:844});
 await page.goto(url+'assistants');
 await page.getByRole('button',{name:'Relationships',exact:true}).click();
 await shot('13-mobile');
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto(url+'overview');
 await page.locator('.nucleus-canvas').waitFor();
 await shot('14-reduced-motion');
} finally {
 const recording=page.video();
 await context.close();
 await recording.saveAs(`${root}/motion/integrated-overview-and-discovery.webm`);
 await browser.close();
}
