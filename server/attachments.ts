import { randomUUID } from 'node:crypto';
import { CatalogError, type Catalog } from './catalog.ts';
import type { Database } from './db/database.ts';
import type { Identity } from './store.ts';

export type Attachment = { id:string; name:string; text:string };
export const attachmentSummary=({id,name}:Attachment)=>({id,name});

export async function saveAttachment(db:Database,catalog:Catalog,identity:Identity,conversationId:string,raw:Record<string,unknown>) {
  const {name,content}=raw ?? {};
  if (typeof name!=='string' || !/^[\p{L}\p{N}][\p{L}\p{N} _.()-]{0,96}\.(txt|md)$/iu.test(name)
      || typeof content!=='string' || !content.trim() || content.length>2400 || Buffer.byteLength(content)>9600
      || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(content)) {
    throw new CatalogError(400,'Choose a UTF-8 text or Markdown attachment up to 2,400 characters.');
  }
  return db.transaction(async()=>{
    await identity.refresh?.();
    const record=(await catalog.conversation(identity,conversationId));
    if (!record) throw new CatalogError(404,'Conversation not found.');
    if (record.archived) throw new CatalogError(409,'Restore the conversation before attaching a file.');
    const attachments=record.attachments ??= [];
    if (attachments.length>=12) throw new CatalogError(409,'This conversation has reached its attachment limit.');
    const attachment={id:randomUUID(),name,text:content};
    attachments.push(attachment);
    (await db.prepare('UPDATE conversations SET value=? WHERE tenant=? AND actor=? AND id=?')
      .run(JSON.stringify(record),identity.tenant,identity.user,conversationId));
    return attachmentSummary(attachment);
  },{tenant:identity.tenant});
}
