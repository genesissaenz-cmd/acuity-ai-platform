function field(output:string,name:string){return new RegExp(`^# ${name} (\\d+)$`,'m').exec(output)?.[1];}

export function assertCompleteTap(label:string,output:string){
  const fields=['tests','pass','fail','cancelled','skipped'].map(name=>field(output,name));
  if(fields.some(value=>value===undefined))throw new Error(`${label} did not produce a complete TAP summary.`);
  const [tests,passed,failed,cancelled,skipped]=fields.map(Number);
  if(failed||cancelled||skipped||tests!==passed)throw new Error(`${label}: mandatory tests failed, were cancelled, or skipped.`);
  return {tests,passed,failed,cancelled,skipped};
}

export function assertCompleteBrowser(label:string,output:string,expectedTests=12){
  const passed=/^\s*(\d+) passed\b/m.exec(output)?.[1];
  const skipped=/^\s*(\d+) skipped\b/m.exec(output)?.[1]??'0';
  if(!passed||Number(passed)!==expectedTests||Number(skipped)!==0)throw new Error(`${label} did not report all ${expectedTests} mandatory tests passing without skips.`);
  return {passed:Number(passed),skipped:Number(skipped)};
}
