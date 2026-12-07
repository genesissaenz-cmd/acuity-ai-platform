import yauzl from 'yauzl';
import { ZipFile } from 'yazl';
import { CatalogError } from './catalog.ts';

const LIMIT=48_000;
const fail=()=>new CatalogError(400,'Use a ZIP up to 48 KB containing one UTF-8 SKILL.md at its root or under a single skill directory.');

export async function readSkillArchive(value:unknown) {
  if (typeof value!=='string' || value.length>64_000 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(value)) throw fail();
  const bytes=Buffer.from(value,'base64');
  if (bytes.length>LIMIT) throw fail();
  return new Promise<{markdown:string;folder?:string}>((resolve,reject)=>{
    yauzl.fromBuffer(bytes,{lazyEntries:true,strictFileNames:true,validateEntrySizes:true},(error,zip)=>{
      if (error || !zip) { reject(fail());return; }
      const stop=()=>{zip.close();reject(fail());};
      zip.on('error',stop);
      if (zip.entryCount<1 || zip.entryCount>2) { stop();return; }
      let markdown:string|undefined;
      let folder:string|undefined;
      let pathRoot:string|undefined;
      zip.on('entry',entry=>{
        const mode=(entry.externalFileAttributes >>> 16) & 0o170000;
        if (entry.generalPurposeBitFlag & 1) { stop();return; }
        if (/^[a-z0-9-]{1,64}\/$/.test(entry.fileName) && mode!==0o120000 && entry.uncompressedSize===0 && !folder) {
          folder=entry.fileName.slice(0,-1);zip.readEntry();return;
        }
        if (!/^(?:[a-z0-9-]{1,64}\/)?SKILL\.md$/.test(entry.fileName)
          || markdown!==undefined || mode===0o120000 || entry.uncompressedSize>LIMIT) { stop();return; }
        pathRoot=entry.fileName.includes('/') ? entry.fileName.split('/')[0] : undefined;
        zip.openReadStream(entry,(streamError,stream)=>{
          if (streamError || !stream) { stop();return; }
          let size=0;
          const chunks:Buffer[]=[];
          stream.on('error',stop);
          stream.on('data',(chunk:Buffer)=>{
            size+=chunk.length;
            if (size>LIMIT) {stream.destroy();stop();return;}
            chunks.push(chunk);
          });
          stream.on('end',()=>{
            try {markdown=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));zip.readEntry();}
            catch {stop();}
          });
        });
      });
      zip.on('end',()=>markdown!==undefined && (!folder || folder===pathRoot) ? resolve({markdown,folder:pathRoot}):reject(fail()));
      zip.readEntry();
    });
  });
}

export async function writeSkillArchive(markdown:string) {
  const archive=new ZipFile();
  archive.addBuffer(Buffer.from(markdown),'SKILL.md');
  archive.end();
  const chunks:Buffer[]=[];
  for await (const chunk of archive.outputStream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
