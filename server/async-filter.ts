/** Evaluate database-backed policy in order without filling the connection queue. */
export async function filterAsync<T>(items:readonly T[],matches:(item:T)=>boolean|Promise<boolean>):Promise<T[]> {
  const result:T[]=[];
  for (const item of items) if (await matches(item)) result.push(item);
  return result;
}
