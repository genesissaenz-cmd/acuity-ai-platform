export function postgresSql(sql:string) {
  if (sql==="SELECT unixepoch('subsec') * 1000 AS clock") return 'SELECT extract(epoch FROM clock_timestamp()) * 1000 AS clock';
  const ignore = /^INSERT OR IGNORE INTO /i.test(sql);
  let index=0;
  const translated=sql.replace(/^INSERT OR IGNORE INTO /i,'INSERT INTO ')
    .replace(/json_extract\(([\w.]+),\s*'\$\.([\w.]+)'\)/g,(_match,column:string,path:string) =>
      '('+column+' #>> \'{'+path.replaceAll('.',',')+'}\')')
    .replace(/json_each\(([\w.]+),'\$\.plan'\) (\w+)/g,
      "LATERAL jsonb_array_elements(COALESCE($1->'plan','[]'::jsonb)) AS $2(value)")
    .replace(/\browid\b/g,'sequence')
    .replace(/\?/g,()=>'$'+(++index));
  return translated+(ignore?' ON CONFLICT DO NOTHING':'');
}

