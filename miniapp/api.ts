import { useEffect, useState } from "react";

export class GameError extends Error {
  code:string;
  constructor(message:string,code:string) { super(message);this.code=code; }
}

export async function api<T>(path:string,body?:object,signal?:AbortSignal):Promise<T> {
  const response=await fetch("/api/miniapp"+path,{
    method:body===undefined?"GET":"POST",
    headers:body===undefined ? undefined : {"content-type":"application/json"},
    body:body===undefined ? undefined : JSON.stringify(body),
    credentials:"same-origin",cache:"no-store",signal
  });
  const data=await response.json();
  if (!response.ok) {
    if (response.status===401 && data.error==="sign_in") window.dispatchEvent(new Event("arcade-session-expired"));
    throw new GameError(data.message || "The arcade is temporarily unavailable.",data.error);
  }
  return data as T;
}

export function useRead<T>(path:string,interval=0) {
  const [value,setValue]=useState<T|null>(null);
  const [error,setError]=useState("");
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let busy=false;
    async function load() {
      if (!path || busy || document.hidden) return;
      busy=true;
      try { const next=await api<T>(path,undefined,controller.signal); if (!controller.signal.aborted) {setValue(next);setError("");} }
      catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Connection lost."); }
      finally {busy=false;}
    }
    void load();
    const timer=interval ? window.setInterval(load,interval) : undefined;
    document.addEventListener("visibilitychange",load);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",load);};
  },[path,interval,refresh]);
  return {value,error,setValue,reload:()=>setRefresh(n=>n+1)};
}
