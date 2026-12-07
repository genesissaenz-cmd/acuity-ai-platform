import { useEffect, useState } from 'react';
import type { Page } from '../server/pagination.ts';
import { api, message } from './client.ts';

export function useCollectionPage<T>(path:string,enabled=true,delay=0) {
  const [position,setPosition]=useState<{path:string;cursor:string}>({path:'',cursor:''});
  const [version,setVersion]=useState(0);
  const [state,setState]=useState<{key:string;position:string;page?:Page<T>;error?:string}>({key:'',position:''});
  const cursor=position.path===path ? position.cursor : '';
  const currentPosition=JSON.stringify([path,cursor]);
  const key=JSON.stringify([currentPosition,version]);
  useEffect(()=>{
    if (!enabled) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      const separator=path.includes('?')?'&':'?';
      const url=cursor ? path+separator+'cursor='+encodeURIComponent(cursor) : path;
      void api<Page<T>>(url,{signal:controller.signal}).then(page=>{
        if (!controller.signal.aborted) setState({key,position:currentPosition,page});
      }).catch(error=>{
        if (!controller.signal.aborted) setState({key,position:currentPosition,error:message(error)});
      });
    },delay);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[path,enabled,delay,cursor,key,currentPosition]);

  const result=enabled && state.position===currentPosition ? state : undefined;
  function first() {
    setPosition({path,cursor:''});
    setVersion(value=>value+1);
  }
  return {items:result?.page?.items,hasNext:Boolean(result?.page?.nextCursor),firstPage:!cursor,
    pending:enabled&&result?.key!==key,error:result?.key===key?result.error:undefined,first,
    next:()=>{ if (result?.page?.nextCursor) setPosition({path,cursor:result.page.nextCursor}); }};
}

export function CollectionNavigation({firstPage,hasNext,pending,error,first,next,firstLabel='First page',nextLabel='Next page'}:{
  firstPage:boolean; hasNext:boolean; pending:boolean; error?:string; first:()=>void; next:()=>void;
  firstLabel?:string; nextLabel?:string;
}) {
  return <>{error&&<p className="error" role="alert">{error}</p>}
    {(!firstPage || hasNext || error) && <div className="actions section-pad">
      {(!firstPage || error)&&<button className="secondary" type="button" onClick={first} disabled={pending}>{error?'Retry':firstLabel}</button>}
      {hasNext&&<button className="secondary" type="button" onClick={next} disabled={pending}>{nextLabel}</button>}
    </div>}</>;
}
