function tapField(output:string,pattern:RegExp){return pattern.exec(output)?.[1];}

export function assertCompleteTap(label:string,output:string){
  const fields=[/^# tests (\d+)$/m,/^# pass (\d+)$/m,/^# fail (\d+)$/m,/^# cancelled (\d+)$/m,/^# skipped (\d+)$/m]
    .map(pattern=>tapField(output,pattern));
  if(fields.some(value=>value===undefined))throw new Error(`${label} did not produce a complete TAP summary.`);
  const [tests,passed,failed,cancelled,skipped]=fields.map(Number);
  if(failed||cancelled||skipped||tests!==passed)throw new Error(`${label}: mandatory tests failed, were cancelled, or skipped.`);
  return {tests,passed,failed,cancelled,skipped};
}

export function assertCompleteBrowser(label:string,output:string,expectedTests=12){
  const passed=/^\s*(\d+) passed\b/m.exec(output)?.[1];
  const skipped=Number(/^\s*(\d+) skipped\b/m.exec(output)?.[1]??'0');
  const failed=Number(/^\s*(\d+) failed\b/m.exec(output)?.[1]??'0');
  const flaky=Number(/^\s*(\d+) flaky\b/m.exec(output)?.[1]??'0');
  const interrupted=Number(/^\s*(\d+) interrupted\b/m.exec(output)?.[1]??'0');
  if(!passed||Number(passed)!==expectedTests||skipped!==0||failed!==0||flaky!==0||interrupted!==0)
    throw new Error(`${label} did not report all ${expectedTests} mandatory tests passing without failures, flakiness, interruption, or skips.`);
  return {passed:Number(passed),skipped,failed,flaky,interrupted};
}

export function assertBrowserScenarioIdentities(label:string,output:string,expectedTitles:string[]){
  const missing=expectedTitles.filter(title=>!output.includes(title));
  if(missing.length)throw new Error(`${label} omitted mandatory browser scenarios: ${missing.join('; ')}.`);
  return {expected:expectedTitles.length,matched:expectedTitles.length};
}
