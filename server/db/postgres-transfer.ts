import { DatabaseSync } from 'node:sqlite';
import type { Pool } from 'pg';
import { pgTransaction } from './postgres.ts';

const tables = [
  { name:'institutions',columns:['id','value'] },
  { name:'lifecycle_policies',columns:['tenant','value'] },
  { name:'institution_members',columns:['tenant','id','value'] },
  { name:'assistant_profiles',columns:['tenant','id','value'] },
  { name:'marketing_workflows',columns:['tenant','id','revision','value'] },
  { name:'executions',columns:['tenant','actor','id','started','payload'] },
  { name:'usage_rate_cards',columns:['id','provider','model','effective_date','input_rate_micros_per_mtok','output_rate_micros_per_mtok','created_at'] },
  { name:'usage_ledger',columns:['tenant','subject_hash','execution','event_key','kind','amount_micros','currency','model','rate_card_id','input_tokens','output_tokens','cached_tokens','rate_date','occurred_at','reason'] },
  { name:'execution_cancellations',columns:['tenant','actor','id'] },
  { name:'knowledge',columns:['tenant','id','title','kind','body'] },
  { name:'studio_skills',columns:['tenant','id','value'] },
  { name:'studio_references',columns:['tenant','id','version','value'] },
  { name:'conversations',columns:['tenant','actor','id','value'] },
  { name:'studio_audit',columns:['tenant','value'] },
  { name:'evaluation_scenarios',columns:['tenant','id','value'] },
  { name:'evaluation_results',columns:['tenant','id','scenario','value'] }
] as const;

export async function transferSqliteFixtures(sourcePath:string,pool:Pool) {
  const source = new DatabaseSync(sourcePath,{ readOnly:true });
  try {
    source.exec('BEGIN');
    const names = source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()
      .map(row => String(row.name)).filter(name => name !== 'acuity_schema_migrations');
    const unknown = names.filter(name => name!=='request_quotas' && !tables.some(table => table.name === name));
    if (unknown.length) throw new Error('Source has tables without a PostgreSQL transfer mapping: '+unknown.join(', '));
    return await pgTransaction(pool,async client => {
      await client.query('SET ROLE acuity_db_owner');
      // Lock every mapped target table before checking that the destination is empty.
      await client.query('LOCK TABLE '+tables.map(table => table.name).join(', ')+' IN EXCLUSIVE MODE');
      for (const { name } of tables) {
        const result = await client.query('SELECT 1 FROM '+name+' LIMIT 1');
        if (result.rowCount) throw new Error('Fixture transfer requires an empty target database.');
      }

      const copied:Record<string,number> = {};
      for (const { name,columns } of tables) {
        copied[name] = 0;
        if (!names.includes(name)) continue;
        const actual = source.prepare('PRAGMA table_info('+name+')').all().map(column => String(column.name));
        if (actual.length !== columns.length || actual.some(column => !columns.some(known => known === column))) {
          throw new Error('Source columns differ from the transfer mapping for '+name+'.');
        }
        const fields = columns.join(', ');
        const rows = source.prepare('SELECT '+fields+' FROM '+name+' ORDER BY rowid');
        const insert = 'INSERT INTO '+name+' ('+fields+') VALUES ('+columns.map((_,index) => '$'+(index+1)).join(', ')+')';
        for (const row of rows.iterate()) {
          await client.query(insert,columns.map(column => row[column]));
          copied[name]++;
        }
      }
      await client.query('RESET ROLE');
      return copied;
    });
  } finally { source.close(); }
}
