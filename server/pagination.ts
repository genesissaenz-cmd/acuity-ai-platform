import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { CatalogError } from './catalog.ts';
import type { Row } from './db/database.ts';

export type Page<T> = { items:T[]; nextCursor:string|null };
export type PageQuery = { limit?:unknown; cursor?:unknown };
export type Anchor = readonly string[];
type Selection = { limit:number; anchor:Anchor|null };
const MAX_TOKEN_LENGTH=850;
const nonceBytes=12;
const tagBytes=16;

export class Pagination {
  private readonly key:Buffer;

  constructor(secret?:string) {
    if (secret!==undefined && Buffer.byteLength(secret)<32) throw new Error('The pagination secret requires at least 32 bytes.');
    this.key=secret===undefined ? randomBytes(32) : createHash('sha256').update(secret).digest();
  }

  select(query:PageQuery,scope:readonly string[],maximum=100,defaultLimit=30):Selection {
    const value=query.limit;
    if (value!==undefined && (typeof value!=='string' || !/^[1-9][0-9]{0,2}$/.test(value) || Number(value)>maximum)) {
      throw new CatalogError(400,'Choose a page size from 1 to '+maximum+'.');
    }
    return {limit:value===undefined ? defaultLimit : Number(value),anchor:query.cursor===undefined ? null : this.open(query.cursor,scope)};
  }

  seal(anchor:Anchor,scope:readonly string[]) {
    const nonce=randomBytes(nonceBytes);
    const cipher=createCipheriv('aes-256-gcm',this.key,nonce);
    cipher.setAAD(Buffer.from(JSON.stringify(scope)));
    const encrypted=Buffer.concat([cipher.update(JSON.stringify(anchor),'utf8'),cipher.final()]);
    return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64url');
  }

  async read<T>(
    query:PageQuery, scope:readonly string[],
    loadRows:(anchor:Anchor|null,limit:number)=>Promise<Row[]>,
    anchorFor:(row:Row)=>Anchor,
    view:(row:Row)=>T|null|Promise<T|null>,
    options:{ maximum?:number; defaultLimit?:number; scanFactor?:number }={}
  ):Promise<Page<T>> {
    const {limit,anchor}=this.select(query,scope,options.maximum,options.defaultLimit);
    const budget=limit*(options.scanFactor ?? 1);
    const rows=await loadRows(anchor,budget+1);
    const items:T[]=[];
    let consumed=0;
    while (consumed<Math.min(rows.length,budget) && items.length<limit) {
      const item=await view(rows[consumed++]);
      if (item!==null) items.push(item);
    }
    return {items,nextCursor:consumed<rows.length ? this.seal(anchorFor(rows[consumed-1]),scope) : null};
  }

  private open(value:unknown,scope:readonly string[]):Anchor {
    try {
      // nosemgrep: security.semgrep.gitlab-nodejs.rules_lgpl_javascript_dos_rule-regex-dos -- input is capped at MAX_TOKEN_LENGTH before the anchored character-class check.
      if (typeof value!=='string' || value.length>MAX_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error();
      const token=Buffer.from(value,'base64url');
      if (token.length<=nonceBytes+tagBytes || token.toString('base64url')!==value) throw new Error();
      const decipher=createDecipheriv('aes-256-gcm',this.key,token.subarray(0,nonceBytes));
      decipher.setAAD(Buffer.from(JSON.stringify(scope)));
      decipher.setAuthTag(token.subarray(nonceBytes,nonceBytes+tagBytes));
      const decoded:unknown=JSON.parse(Buffer.concat([decipher.update(token.subarray(nonceBytes+tagBytes)),decipher.final()]).toString('utf8'));
      if (!Array.isArray(decoded) || !decoded.length || decoded.length>3 || !decoded.every(part=>typeof part==='string' && part.length<=320)) {
        throw new Error();
      }
      return decoded;
    } catch {
      throw new CatalogError(400,'Invalid or expired page cursor. Start from the first page.');
    }
  }
}
