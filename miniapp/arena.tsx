import { drawLayers,loadLayers } from "./armory";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, Crosshair, Eye, Flag, Gauge, Pause, Play, RotateCcw, ScanLine, Share2, ShieldCheck, SkipForward, Swords, Timer, Trophy } from "lucide-react";
import { api, useRead } from "./api";
import { label, modeLabel, telegram, withSkin } from "./types";
import type { Clip, Fight, Fighter, Move, Round } from "./types";

const results:Record<string,string> = {
  knockout:"Knockout",simultaneous_knockout:"Double knockout",decision:"Decision",draw:"Draw",
  forfeit:"Forfeit",timeout:"Timed out",declined:"Challenge declined",challenge_expired:"Challenge expired",
  automation_expired:"Fight expired",creator_cancelled:"Challenge cancelled"
};

export function Sprite({fighter,className="",portrait=false,lazy=false}:{fighter?:Fighter;className?:string;portrait?:boolean;lazy?:boolean}) {
  const [failed,setFailed]=useState(false);
  const image=portrait ? fighter?.portrait : fighter?.fullBody;
  useEffect(()=>setFailed(false),[image]);
  return image && !failed ? <img src={image} className={className} alt={fighter?.name ?? "Fighter"}
    draggable={false} decoding="async" loading={lazy?"lazy":undefined} onError={()=>setFailed(true)}/> :
    <span className={`missing-art ${className}`} title={fighter?.name} aria-label={`${fighter?.name ?? "Fighter"} artwork pending`}>
      <ScanLine aria-hidden/><small>ART PENDING</small>
    </span>;
}

type Playback = { move:Move["category"]; sequence:number };

function ClipPlayer({name,clip,category,fallback,fighter,frozen=false}:{frozen?:boolean;fighter:Fighter;name:string;clip:Clip;category:"idle"|Move["category"];fallback:ReactNode}) {
  const appearanceKey=JSON.stringify(fighter.armory);
  const canvas=useRef<HTMLCanvasElement|null>(null);
  const [ready,setReady]=useState(false);
  const [finished,setFinished]=useState(false);
  const repeat=category==="idle";
  useEffect(()=>{
    if (clip.kind!=="sheet" && clip.kind!=="plate") return;
    const {frames,fps}=clip;
    const columns=clip.kind==="sheet"?clip.columns:1;
    let width=clip.kind==="sheet"?clip.width:1,height=clip.kind==="sheet"?clip.height:1;
    if (![frames,columns,width,height,fps].every(Number.isInteger) || frames<1 || frames>240 ||
        columns<1 || width<1 || height<1 || width>1024 || height>1024 || fps<1 || fps>60) {setFinished(true);return;}
    const context=canvas.current?.getContext("2d");
    if (!context) {setFinished(true);return;}
    const layers=loadLayers(appearanceKey ? JSON.parse(appearanceKey) : undefined,fighter.skinId??"default",category);
    const image=new Image();
    let animation=0,cancelled=false,previous=-1;
    image.onload=async()=>{
      try {
        await Promise.all(layers.flatMap(layer=>[...layer.images.values()].map(asset=>asset.decode())));
      } catch {if(!cancelled)setFinished(true);return;}
      if (cancelled) return;
      if(clip.kind==="plate"&&canvas.current){width=canvas.current.width=image.naturalWidth;height=canvas.current.height=image.naturalHeight;}
      if (clip.kind==="sheet" && (image.naturalWidth<columns*width || image.naturalHeight<Math.ceil(frames/columns)*height)) {setFinished(true);return;}
      const start=performance.now();
      function draw(now:number) {
        const count=frozen?0:Math.max(0,Math.floor((now-start)*fps/1000));
        const frame=repeat ? count%frames : Math.min(count,frames-1);
        if (frame!==previous) {
          context?.clearRect(0,0,width,height);
          if(clip.kind==="plate")context?.drawImage(image,0,0,width,height);
          else context?.drawImage(image,frame%columns*width,Math.floor(frame/columns)*height,width,height,0,0,width,height);
          if(context) drawLayers(context,layers,frame,width,height);
          previous=frame;
        }
        if (!frozen && (repeat || count<frames-1)) animation=requestAnimationFrame(draw);
      }
      draw(start);
      setReady(true);
    };
    image.onerror=()=>{if (!cancelled) setFinished(true);};
    image.src=clip.src;
    return ()=>{cancelled=true;image.onload=null;image.onerror=null;cancelAnimationFrame(animation);};
  },[clip,repeat,category,appearanceKey,fighter.skinId,frozen]);
  useEffect(()=>{
    if (repeat || !ready || finished) return;
    const duration="frames" in clip ? 1000*clip.frames/clip.fps : clip.durationMs ?? 750;
    const timer=setTimeout(()=>setFinished(true),duration);
    return()=>clearTimeout(timer);
  },[clip,finished,ready,repeat]);
  if (finished) return fallback;
  return <>{!ready && fallback}
    {"frames" in clip ? <canvas ref={canvas} width={clip.kind==="sheet"?clip.width:1} height={clip.kind==="sheet"?clip.height:1} hidden={!ready}
      role="img" aria-label={name} data-animation={category}/> :
      <img src={clip.src} alt={name} hidden={!ready} draggable={false} data-animation={category}
        onLoad={()=>setReady(true)} onError={()=>setFinished(true)}/>}</>;
}

export function FighterMotion({fighter,motion,playback}:{fighter?:Fighter;motion:boolean;playback?:Playback}) {
  const still=<Sprite fighter={fighter}/>;
  const skin=fighter?.skinId??"default";
  const weapon=fighter?.armory?.weapon?.manifest;
  const clean=weapon?.images["base_"+skin];
  const source=clean??fighter?.fullBody;
  const tracks=JSON.stringify([weapon?.tracks?.[skin],fighter?.armory?.vfx?.manifest.tracks?.[skin]]);
  const stillClips=useMemo(()=>{
    const result:Partial<Record<"idle"|Move["category"],Clip>>={};
    if(!source)return result;
    const layers=JSON.parse(tracks) as (Record<string,{frame:number}[]>|null)[];
    for(const category of ["idle","HIGH","MID","LOW"] as const){
      const frames=Math.max(0,...layers.flatMap(layer=>layer?.[category]?.map(p=>p.frame+1)??[]));
      if(frames)result[category]={kind:"plate",src:source,frames,fps:24};
    }
    return result;
  },[source,tracks]);
  if (!fighter) return still;
  const idle=fighter.animation?.idle??stillClips.idle;
  const resting=idle && (motion||idle.kind==="plate") ? <ClipPlayer fighter={fighter} frozen={!motion} key={idle.src+":"+fighter.armory?.weapon?.id+":"+fighter.armory?.vfx?.id} name={fighter.name} clip={idle} category="idle" fallback={still}/> : still;
  const attack=playback && (fighter.animation?.[playback.move]??stillClips[playback.move]);
  return motion && attack && playback ? <ClipPlayer fighter={fighter} key={`${playback.move}:${playback.sequence}:${attack.src}`} name={fighter.name}
    clip={attack} category={playback.move} fallback={resting}/> : resting;
}

export function Stage({left,right,round,motion=true,versus=false}:{left?:Fighter;right?:Fighter;round?:Round;motion?:boolean;versus?:boolean}) {
  const resolved=motion && !versus ? round : undefined;
  return <div className={`stage${versus ? " stage-versus" : ""}`}>
    <div className="stage-grid" aria-hidden/>
    <span className="stage-sign" aria-hidden>{versus ? "VS" : "GUEST ŁIST"}</span>
    <div className="stage-fighter left" data-skin={left?.skinId ?? "default"}>
      <FighterMotion fighter={left} motion={motion} playback={resolved && {move:resolved.pick_a,sequence:resolved.round}}/>
    </div>
    <div className={`stage-fighter right ${right?.mirrorSafe ? "mirror" : ""}`} data-skin={right?.skinId ?? "default"}>
      <FighterMotion fighter={right} motion={motion} playback={resolved && {move:resolved.pick_b,sequence:resolved.round}}/>
    </div>
    {resolved && <div key={`impact:${resolved.round}`} aria-hidden className="impacts">
      {resolved.damage_a>0 && <i className={`impact right ${resolved.pick_a.toLowerCase()}`}/>}
      {resolved.damage_b>0 && <i className={`impact left ${resolved.pick_b.toLowerCase()}`}/>}
    </div>}
  </div>;
}

async function share(title:string,text:string,url:string) {
  if (navigator.share) {
    try { await navigator.share({title,text,url});return; }
    catch (e) { if (e instanceof DOMException && e.name==="AbortError") return; }
  }
  await navigator.clipboard.writeText(`${text}\n${url}`);
}

export function FightScreen({id,fighters,back,lobby,practice,rematch,motion,haptics}:{
  id:string;fighters:Fighter[];back:()=>void;lobby:()=>void;practice:(fighter:string,opponent:string,mode:Fight["mode"])=>void;
  rematch:(fighter:string,opponent:string,mode:Fight["mode"])=>void;motion:boolean;haptics:boolean;
}) {
  const {value:fight,error,setValue,reload} = useRead<Fight>(`/matches/${id}`,2000);
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback] = useState("");
  const [proof,setProof] = useState<object|null>(null);
  const [playing,setPlaying] = useState(false);
  const [replay,setReplay] = useState<number|null>(null);
  const [speed,setSpeed] = useState(1);
  const [now,setNow]=useState(Date.now());
  const [entered,setEntered]=useState(false);
  const count=fight?.rounds.length ?? 0;
  const last=count ? fight?.rounds[count-1] : undefined;
  const display=replay===null ? last : replay===0 ? undefined : fight?.rounds[replay-1];
  const done=Boolean(fight && !["active","pending"].includes(fight.state));
  const active=fight?.state==="active", manual=fight?.mode==="manual";
  const intro=Boolean(active && fight?.viewer && fight.round===1 && !fight.ownPick && !count && !entered);
  const versus=fight?.state==="pending" || intro;
  const waiting=Boolean(active && manual && fight?.viewer && !fight.ownPick);
  useEffect(()=>{
    if (!intro) return;
    const timer=setTimeout(()=>setEntered(true),2500);
    return()=>clearTimeout(timer);
  },[intro]);
  useEffect(()=>{
    if (waiting) telegram()?.enableClosingConfirmation?.();
    else telegram()?.disableClosingConfirmation?.();
    return ()=>telegram()?.disableClosingConfirmation?.();
  },[waiting]);
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
  useEffect(()=>{
    if (!playing || replay===null) return;
    const t=setTimeout(()=>{if (replay<count) setReplay(replay+1); else setPlaying(false);},950/speed);
    return ()=>clearTimeout(t);
  },[playing,replay,speed,count]);

  async function action(data:object) {
    if (busy) return;
    setBusy(true);setFeedback("");
    try {
      const next=await api<Fight>(`/matches/${id}`,data);
      setValue(next);
      if (haptics) telegram()?.HapticFeedback?.impactOccurred("light");
      if (next.rounds.length && next.mode==="automated" && motion) {setReplay(0);setPlaying(true);}
    } catch(e) {setFeedback(e instanceof Error ? e.message : "Action failed.");}
    finally {setBusy(false);}
  }

  async function verify() {
    try {setProof(await api<object>(`/matches/${id}/proof`));}
    catch(e) {setFeedback(e instanceof Error ? e.message : "Verification unavailable.");}
  }

  if (!fight) return <section className="sheet"><button className="quiet" onClick={back}><ArrowLeft/> Back</button>
    <h1>THE ARENA</h1><p>{error || "Loading the live fight…"}</p>{error && <button onClick={reload}>Reconnect</button>}</section>;
  const sideLook=(side:Fight["a"])=>{
    const base=fighters.find(f=>f.id===side.character);
    const look=withSkin(base,side.armory?.character?.manifest.outfit ?? side.skin);
    return look && {...look,armory:side.armory};
  };
  const left=sideLook(fight.a),right=sideLook(fight.b);
  const self=fight.viewer ? fight[fight.viewer] : null;
  const opponent=fight.viewer==="a" ? fight.b : fight.a;
  const acts=fight.viewer==="b" ? right?.moves : left?.moves;
  const shownA=replay===null ? fight.a.hp : display?.hp_a ?? fight.startingHealth;
  const shownB=replay===null ? fight.b.hp : display?.hp_b ?? fight.startingHealth;
  const time=Math.max(0,Math.ceil((fight.deadline-now)/1000));
  const title=versus ? "GUEST VS GUEST" : done ? results[fight.reason ?? ""] ?? "Fight complete" : "THE ARENA";
  const resultName=fight.winner===fight.a.id ? fight.a.name : fight.winner===fight.b.id ? fight.b.name : null;
  const matchUrl=new URL(window.location.pathname,window.location.origin);
  matchUrl.searchParams.set("fight",fight.id);
  async function shareResult() {
    try {await share("CRASHØUT GUEST ŁIST",`${resultName ? `${resultName} won` : title} · ${left?.name ?? "Side A"} vs ${right?.name ?? "Side B"}`,matchUrl.href);setFeedback("Result shared or copied.");}
    catch {setFeedback("Sharing is unavailable on this device.");}
  }
  const health = (side:Fight["a"],hp:number,fighter:Fighter|undefined,css:string) => <div className={`health ${css}`}>
    <Sprite fighter={fighter} portrait className="tiny-portrait"/>
    <div><strong>{side.name}</strong><span>{fighter?.name}{fighter?.skinLabel && ` · ${fighter.skinLabel}`}</span>
      <progress aria-label={`${side.name} health`} max={fight.startingHealth} value={hp}/><b>{hp} HP</b></div>
  </div>;
  return <section className="fight-layout">
    <div className="page-kicker"><button className="quiet" onClick={back}><ArrowLeft/> Back</button>
      <span><Swords/> {fight.practice ? "Unranked practice" : modeLabel(fight.mode)}</span>
      <span>{!done && <><Timer/> {Math.floor(time/60)}:{String(time%60).padStart(2,"0")}</>}</span></div>
    <h1>{title}</h1>
    <div className="health-row">{health(fight.a,shownA,left,"a")}<span className="versus">VS</span>{health(fight.b,shownB,right,"b")}</div>
    <Stage left={left} right={right} round={display} motion={motion} versus={versus}/>
    {!versus && <div className="arena-caption">
      <span><Crosshair/> {replay===0 ? "Ready" : active && manual ? `Exchange ${fight.round}` : display ? `Exchange ${display.round}` : `Exchange ${fight.round}`}</span>
      {!fight.viewer && <span><Eye/> Spectating</span>}
      {display && <span>{label(display.pick_a)} {display.damage_a} DMG <ChevronRight/> {label(display.pick_b)} {display.damage_b} DMG</span>}
    </div>}
    {(error || feedback) && <p role={error ? "alert":"status"} className="notice">{error || feedback} {error && <button onClick={reload}>Reconnect</button>}</p>}
    {fight.state==="pending" && <div className="control-panel">
      <div><h2>{fight.viewer==="b" ? "You’ve been called out" : "Waiting for your opponent"}</h2>
      <p>{modeLabel(fight.mode)} · {left?.name} vs {right?.name}</p></div>
      {fight.viewer==="b" && <div className="action-row"><button className="primary" disabled={busy} onClick={()=>action({action:"answer",accept:true})}>Accept <ArrowRight/></button>
        <button disabled={busy} onClick={()=>action({action:"answer",accept:false})}>Decline</button></div>}
      {fight.viewer==="a" && <button disabled={busy} onClick={()=>action({action:"cancel"})}>Cancel challenge</button>}
    </div>}
    {intro && <div className="action-row"><button className="primary" onClick={()=>setEntered(true)}>Enter arena <ArrowRight/></button></div>}
    {active && !intro && manual && fight.viewer && <div className="control-panel">
      <div><h2>{fight.ownPick ? `${label(fight.ownPick)} locked` : "Choose your move"}</h2><p>{fight.ownPick ? "Waiting for the other fighter." : "Both moves reveal together."}</p></div>
      {!fight.ownPick && <div className="move-buttons">{acts?.map((move:Move,index)=> <button key={move.category}
        disabled={busy || time===0} onClick={()=>action({action:"lock",move:move.category,round:fight.round})}>
        <b>{label(move.category)}</b><span>{move.name}</span><i className={`height-mark h${index}`}/></button>)}</div>}
      <details><summary>Fight options</summary><button disabled={busy} onClick={()=>action({action:"forfeit"})}><Flag/> Confirm forfeit</button>
        {!fight.practice && <div className="action-row">
          <button disabled={busy} onClick={async()=>{try {await api("/relationships",{action:"block",player:opponent.id});setFeedback("Fighter blocked for future matchups.");} catch(e){setFeedback(String(e));}}}>Block opponent</button>
          <button onClick={()=>setFeedback("Report this player from Settings → Report a player using ID "+opponent.id)}>Report options</button>
        </div>}
      </details>
    </div>}
    {active && !intro && !manual && <div className="control-panel"><h2>Ready to simulate</h2>{fight.commitment && <details><summary>Seed commitment</summary><code>{fight.commitment}</code></details>}
      {fight.viewer && <button className="primary" disabled={busy} onClick={()=>action({action:"run"})}><Play/> Run fight</button>}</div>}
    {display && <p className="narration">{display.narration}</p>}
    {done && <div className="control-panel results">
      <div className="mark"><Trophy/></div><div><h2>{resultName ? `${resultName} wins` : title}</h2><p>{fight.a.hp} / {fight.b.hp} final HP · {count} exchanges</p></div>
      {count>0 && <div className="action-row">
        <button onClick={()=>{setReplay(replay===null || replay===count ? 0 : replay);setPlaying(!playing);}}>{playing ? <Pause/> : <Play/>} {playing ? "Pause" : "Replay"}</button>
        <button onClick={()=>{setPlaying(false);setReplay(null);}}><SkipForward/> Skip</button>
        <label className="speed"><Gauge/><select value={speed} onChange={e=>setSpeed(Number(e.target.value))} aria-label="Replay speed"><option value={1}>1×</option><option value={2}>2×</option></select></label>
      </div>}
      <div className="action-row">
        {fight.viewer && self && <button className="primary" onClick={()=>fight.practice ? practice(self.character,opponent.character,fight.mode) : rematch(self.character,opponent.id,fight.mode)}><RotateCcw/> Rematch</button>}
        <button onClick={shareResult}><Share2/> Share result</button>
        {fight.mode==="automated" && <button onClick={verify}><ShieldCheck/> Verify</button>}
        <button onClick={lobby}>Lobby</button>
      </div>
      {proof && <details open><summary>Fairness record</summary><pre>{JSON.stringify(proof,null,2)}</pre></details>}
    </div>}
    {count>0 && <details className="history"><summary>Exchange history · {count}</summary>{fight.rounds.map(r=><p key={r.round}>
      <b>#{r.round} · {label(r.pick_a)} / {label(r.pick_b)}</b> {r.narration}</p>)}</details>}
  </section>;
}
