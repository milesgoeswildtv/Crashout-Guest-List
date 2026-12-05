import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, AudioLines, Bell, ChevronRight, CircleHelp, Coins, Crosshair, Eye, Gamepad2, Globe, IdCard, Radio, Settings2, ShieldCheck, Skull, Swords, Trophy, User, Users, Volume2, VolumeX } from "lucide-react";
import { api, useRead } from "./api";
import { FightScreen, Sprite } from "./arena";
import { ActiveScreen, CreateEventScreen, CreateScreen, EventScreen, FighterScreen, Header, JoinScreen, RosterScreen, SpectateScreen, Tournaments } from "./screens";
import type { Navigate } from "./screens";
import { telegram, withSkin } from "./types";
import type { Active, Config, Draft, Fighter, Profile, Route } from "./types";
import "./style.css";

const initialDraft:Draft={kind:"queue",mode:"manual",fighter:"",opponent:"",bot:"random",public:false};
const title="CRASHØUT GUEST ŁIST";
const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const preferences={sound:false,haptics:true,motion:!reduced,saver:false};
type Prefs=typeof preferences;

function readPrefs():Prefs {
  try {return {...preferences,...JSON.parse(localStorage.getItem("arcade-settings") ?? "{}")};}
  catch {return preferences;}
}

function Logo({onClick}:{onClick:()=>void}) {
  return <button className="logo" onClick={onClick} aria-label="Guest List lobby"><span className="logo-mark"><Skull/></span><span>CRASHØUT<span>GUEST ŁIST</span></span></button>;
}

function FighterHero({fighter,second,children}:{fighter?:Fighter;second?:Fighter;children:React.ReactNode}) {
  return <section className="hero">
    <div className="hero-gfx" aria-hidden><span className="cage"/><span className="hero-floor"/><span className="target target-1"/><span className="target target-2"/>
      <div className="hero-collage">{second && <Sprite fighter={second} className="hero-back"/>}<Sprite fighter={fighter} className="hero-figure"/></div>
    </div>
    <div className="hero-copy">{children}</div>
    {fighter && <div className="fighter-tag"><Crosshair size={14}/>{fighter.name}</div>}
  </section>;
}

function Auth({config,fighters,session,started,onStart,notice,setNotice}:{
  config:Config|null;fighters:Fighter[];session:()=>Promise<void>;started:boolean;onStart:()=>void;notice:string;setNotice:(value:string)=>void
}) {
  const [busy,setBusy]=useState(false);
  const splash=fighters.find(f=>f.id==="the-baddie") ?? fighters[0];
  const second=fighters.find(f=>f.id==="slot-07") ?? fighters[1];
  async function login(provider:string,value?:string) {
    if (busy) return;
    setBusy(true);setNotice("");
    try {
      if (provider==="telegram") {
        if (telegram()?.initData) await api("/auth/telegram",{initData:telegram()?.initData});
        else if (config?.botUsername) {window.location.assign(`https://t.me/${config.botUsername}?startapp`);return;}
        else {setNotice("Open the configured bot in Telegram to continue.");return;}
      } else if (provider==="discord") {
        const result=await api<{authorize:string}>("/auth/discord",{});window.location.assign(result.authorize);return;
      } else await api("/auth/development",{player:value});
      await session();
    } catch(e){setNotice(e instanceof Error?e.message:"Sign-in failed.");}
    finally{setBusy(false);}
  }
  return <main className="wrap intro">
    <FighterHero fighter={splash} second={second}>
      <span className="eyebrow"><span className="live-dot"/> THE UNDERGROUND ARCADE</span>
      <h1>CRASHØUT<br/><em>GUEST ŁIST</em></h1>
      <p>Everybody’s invited. Nobody’s innocent.</p>
      {!started && <button className="primary start" onClick={onStart}>START <ArrowRight/></button>}
      {started && <span className="entry-label"><Crosshair/> PLAYER ENTRY</span>}
    </FighterHero>
    {started && <section className="auth-grid" aria-label="Sign in options">
      <div><span className="eyebrow">PLAYER CHECK-IN</span><h2>GET IN THE ROOM.</h2><p>Sign in to save your fighter and enter a match.</p></div>
      <div className="auth-options">
        <button className="primary" disabled={!config?.telegram || busy} onClick={()=>login("telegram")}><Radio/> Continue with Telegram <ArrowRight/></button>
        <button disabled={!config?.discord || busy} onClick={()=>login("discord")}><Gamepad2/> Continue with Discord {!config?.discord && <small>Setup pending</small>}</button>
        <button disabled><Globe/> Continue with CRASHØUT Network <small>Setup pending</small></button>
        {config?.development && <div className="control-panel"><p className="eyebrow">LOCAL DEVELOPMENT</p><div className="action-row">
          <button disabled={busy} onClick={()=>login("development","player-one")}>Local player one</button>
          <button disabled={busy} onClick={()=>login("development","player-two")}>Local player two</button>
        </div></div>}
      </div>
    </section>}
    {notice && <p role="alert" className="notice">{notice}</p>}
  </main>;
}

function Lobby({profile,fighter,fighters,go,network}:{profile:Profile;fighter?:Fighter;fighters:Fighter[];go:Navigate;network:string}) {
  const active=useRead<Active>("/active",5000);
  const incoming=active.value?.fights.filter(f=>f.state==="pending" && f.a!==profile.id).length ?? 0;
  const live=active.value?.fights.find(f=>f.state==="active");
  const second=fighters.find(f=>f.id==="the-baddie" && f.id!==fighter?.id) ?? fighters.find(f=>f.id!==fighter?.id);
  return <>
    <div className="lobby-top"><span className="eyebrow"><span className="live-dot"/> THE UNDERGROUND ARCADE</span><span className="meta"><Coins size={16}/> {profile.credits} CREDITS</span></div>
    <div className="lobby-grid">
      <FighterHero fighter={fighter} second={second}>
        <h1>WELCOME TO<br/><em>THE BACK ROOM.</em></h1>
        <p>Everybody’s invited. Nobody’s innocent.</p>
        {live ? <button className="primary" onClick={()=>go("arena",live.id)}>Resume fight <ArrowRight/></button> :
          <button className="quiet hero-link" onClick={()=>go("roster")}>{profile.fighter?"Change fighter":"Choose your fighter"} <ArrowRight/></button>}
      </FighterHero>
      <div className="lobby-actions">
        <button className="action-card first" onClick={()=>go("create")}><div className="action-icon"><Swords/></div><span><b>CREATE MATCH</b><small>1V1, bot practice or tournament</small></span><ArrowUpRight/></button>
        <button className="action-card" onClick={()=>go("join")}><div className="action-icon"><ArrowDownLeft/></div><span><b>JOIN MATCH</b><small>Enter an invite code</small></span><ArrowUpRight/></button>
        <button className="action-card" onClick={()=>go("roster")}><div className="action-icon"><Users/></div><span><b>GUEST ŁIST</b><small>Browse and equip your fighter</small></span><ArrowUpRight/></button>
        <a className="action-card network-card" href={network} target="_blank" rel="noopener" onClick={e=>{
          if (telegram()?.openLink) {e.preventDefault();telegram()?.openLink?.(network);}
        }}><div className="action-icon"><Globe/></div><span><b>CRASHØUT NETWORK</b><small>Open the official hub</small></span><ArrowUpRight/></a>
      </div>
    </div>
    <div className="secondary-grid">
      <button onClick={()=>go("active")}><Activity/> Active matches <ChevronRight/></button>
      <button onClick={()=>go("events")}><Trophy/> Tournaments <ChevronRight/></button>
      <button onClick={()=>go("spectate")}><Eye/> Spectate <ChevronRight/></button>
      <button onClick={()=>go("inbox")}><Bell/> Inbox {incoming>0 ? <b className="badge">{incoming}</b> : <ChevronRight/>}</button>
      <button onClick={()=>go("help")}><CircleHelp/> How to play <ChevronRight/></button>
    </div>
  </>;
}

function ProfileScreen({profile,back,go,fighter,report}:{profile:Profile;back:()=>void;go:Navigate;fighter?:Fighter;report:(s:string)=>void}) {
  async function copy() {
    try {await navigator.clipboard.writeText(profile.id);report("Player ID copied.");}catch{report("Select and copy the player ID.");}
  }
  return <section className="sheet"><Header title="PLAYER PROFILE" back={back}/>
    <div className="profile-hero"><Sprite fighter={fighter} portrait/><div><h2>{profile.name}</h2><p>{fighter?.name ?? "Choose a fighter"}</p></div>
      <button onClick={()=>go("settings")}><Settings2/> Settings</button></div>
    <div className="stat-grid">{[[profile.stats.wins,"Wins"],[profile.stats.losses,"Losses"],[profile.stats.draws,"Draws"],[profile.stats.knockouts,"Knockouts"],[profile.credits,"Credits"]].map(([n,l])=>
      <article key={l}><strong>{n}</strong><span>{l}</span></article>)}</div>
    <div className="control-panel"><h2>Guest List ID</h2><code>{profile.id}</code><button onClick={copy}>Copy Player ID</button></div>
    <details className="history"><summary>Credit ledger</summary>{profile.ledger.length ? profile.ledger.map((r,i)=><p key={i}>{r.delta>0?"+":""}{r.delta} · {r.reason.replace(/_/g," ")} · {new Date(r.created_at).toLocaleDateString()}</p>):<p>No credit activity.</p>}</details>
    <details className="history"><summary>Cosmetics</summary>{profile.cosmetics.length ? profile.cosmetics.map(c=><p key={c.name}>{c.name}{c.equipped?" · Equipped":""}</p>):<p>No cosmetics yet.</p>}</details>
    <h2>Recent fights</h2><div className="list">{profile.recent.map(r=><button key={r.id} onClick={()=>go("arena",r.id)}><Swords/><span>{r.mode} · {r.reason ?? "Completed"}</span><ChevronRight/></button>)}</div>
    {!profile.recent.length && <p>Finish a fight to start your record.</p>}
  </section>;
}

function Rankings({back}:{back:()=>void}) {
  const [metric,setMetric]=useState("wins");
  const rank=useRead<{rankings:Record<string,string|number>[]}>(`/rankings?metric=${metric}`);
  return <section className="sheet"><Header title="PLAYER RANKING" back={back} tag="Mini App arcade"/>
    <p>Tiers coming soon.</p><label>Leaderboard<select value={metric} onChange={e=>setMetric(e.target.value)}>
      <option value="wins">Wins</option><option value="rate">Win rate · 5 fight minimum</option><option value="streak">Streak</option><option value="crowns">Tournament crowns</option></select></label>
    {rank.value?.rankings.map((r,i)=><div className="rank-row" key={r.discord_id}><b>#{i+1}</b><span>{r.display_name}</span><strong>{metric==="rate" ? `${Math.round(Number(r[metric]))}%` : r[metric]}</strong></div>)}
    {!rank.value?.rankings.length && <p>{rank.error || (rank.value?"No eligible ranked results yet.":"Loading leaderboard…")}</p>}
  </section>;
}

function Settings({profile,config,prefs,setPrefs,back,logout,change,report,refresh}:{
  profile:Profile;config:Config;prefs:Prefs;setPrefs:(prefs:Prefs)=>void;back:()=>void;logout:()=>void;
  change:(path:string,body:object)=>Promise<void>;report:(s:string)=>void;refresh:()=>Promise<void>
}) {
  const [name,setName]=useState(profile.name),[player,setPlayer]=useState(""),[detail,setDetail]=useState(""),[sponsorName,setSponsorName]=useState("");
  async function userAction(e:FormEvent<HTMLFormElement>,path:string,body:object,success:string) {
    e.preventDefault();
    try{await api(path,body);report(success);await refresh();}catch(e){report(e instanceof Error?e.message:"Action unavailable.");}
  }
  return <section className="sheet"><Header title="SETTINGS" back={back}/>
    <div className="settings-grid">
      <fieldset><legend>Arcade settings</legend>{([["sound","Sound"],["haptics","Haptics"],["motion","Motion"],["saver","Data saver"]] as const).map(([key,label])=>
        <label className="toggle" key={key}><input type="checkbox" checked={prefs[key]} onChange={e=>setPrefs({...prefs,[key]:e.target.checked})}/>{label}</label>)}</fieldset>
      <fieldset><legend>Player identity</legend><p>Linked login · {profile.linked.join(", ")}</p>
        {!profile.linked.includes("discord") && <form className="form-grid" onSubmit={e=>{e.preventDefault();void change("/profile",{name});}}>
          <label>Display name<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={40}/></label><button>Save name</button></form>}
        <label className="toggle"><input type="checkbox" checked={profile.discoverable}
          onChange={e=>void change("/privacy",{discoverable:e.target.checked})}/> Allow display-name search</label>
        {config.telegram && telegram()?.initData && !profile.linked.includes("telegram") && <button onClick={()=>change("/auth/telegram",{link:true,initData:telegram()?.initData})}>Link Telegram</button>}
        {config.discord && !profile.linked.includes("discord") && <button onClick={async()=>{
          try{const r=await api<{authorize:string}>("/auth/discord",{link:true});location.assign(r.authorize);}catch(e){report(String(e));}
        }}>Link Discord</button>}
        {profile.linked.length>1 && profile.linked.filter(p=>p!=="development").map(p=><button key={p} onClick={()=>void change("/links/unlink",{provider:p})}>Unlink {p}</button>)}
        <p className="muted">Network linking is pending. Sign in to a different verified account to access its separate record.</p>
      </fieldset>
      <fieldset><legend>Player safety</legend>
        {profile.blocks.map(p=><div className="action-row" key={p.id}><span>{p.name}</span><button onClick={async()=>{
          try{await api("/relationships",{action:"unblock",player:p.id});await refresh();}catch(e){report(String(e));}
        }}>Unblock</button></div>)}
        <form className="form-grid" onSubmit={e=>userAction(e,"/relationships",{action:"report",player,detail},"Report recorded.")}>
          <label>Player ID<input value={player} onChange={e=>setPlayer(e.target.value)} required/></label>
          <label>Report a player<textarea value={detail} onChange={e=>setDetail(e.target.value)} minLength={5} maxLength={500} required/></label><button>Submit report</button>
        </form>
      </fieldset>
      {profile.admin && <fieldset><legend>Sponsor verification</legend><form className="form-grid" onSubmit={e=>userAction(e,"/sponsors",{player,name:sponsorName},"Sponsor approved and audited.")}>
        <label>Verified player ID<input value={player} onChange={e=>setPlayer(e.target.value)} required/></label>
        <label>Sponsor name<input value={sponsorName} onChange={e=>setSponsorName(e.target.value)} maxLength={80} required/></label>
        <button>Approve sponsor</button>
      </form></fieldset>}
    </div>
    <button onClick={logout}>Sign out</button>
  </section>;
}

function Help({back}:{back:()=>void}) {
  return <section className="sheet"><Header title="HOW TO PLAY" back={back}/>
    <div className="control-panel"><h2>Three choices. One exchange.</h2><p>Both players lock one move privately. Both moves reveal together and damage lands at the same time.</p>
      <div className="rules-grid"><span><b>HIGH</b> Head · beats LOW</span><span><b>MED</b> Torso · beats HIGH</span><span><b>LOW</b> Legs · beats MED</span></div>
      <p>The winning move deals 50 damage and the other move deals 25. Matching picks deal zero. Fights start at 100 HP.</p></div>
    <div className="control-panel"><h2>Automatic and practice</h2><p>Automatic fights run from a committed server seed. Open Verify on the result to inspect the proof. Bot practice uses the same exchanges and stays out of ranked records.</p></div>
  </section>;
}

function App() {
  const query=new URLSearchParams(location.search);
  const startCode=query.get("code") ?? query.get("tgWebAppStartParam") ?? "";
  const sharedFight=query.get("fight") ?? "";
  const [profile,setProfile]=useState<Profile|null>(null);
  const [authLoading,setAuthLoading]=useState(true);
  const [config,setConfig]=useState<Config|null>(null);
  const [fighters,setFighters]=useState<Fighter[]>([]);
  const [started,setStarted]=useState(()=>sessionStorage.getItem("arcade-intro")==="yes" || query.has("auth"));
  const [notice,setNotice]=useState(query.has("auth")?"Discord sign-in needs another attempt.":"");
  const [pref,setPref]=useState(readPrefs);
  const [route,setRoute]=useState<Route>(sharedFight ? {screen:"arena",id:sharedFight}:startCode ? {screen:"join",code:startCode}:{screen:"lobby"});
  const [trail,setTrail]=useState<Route[]>([]);
  const [draft,setDraft]=useState<Draft>(initialDraft);
  const [starterBusy,setStarterBusy]=useState(false);
  const audio=useRef<AudioContext|null>(null);
  const available=fighters.filter(f=>f.selectable!==false);
  const activeFighter=available.find(f=>f.id===profile?.fighter) ?? available.find(f=>f.id==="slot-07") ?? available[0];
  const selected=withSkin(activeFighter,activeFighter && profile?.skins?.[activeFighter.id]);
  const prefs=(value:Prefs)=>{setPref(value);localStorage.setItem("arcade-settings",JSON.stringify(value));};
  function tap() {
    if (!pref.sound) return;
    try {
      const ctx=audio.current ??= new AudioContext();
      if (ctx.state==="suspended") void ctx.resume();
      const osc=ctx.createOscillator(), volume=ctx.createGain();
      osc.type="triangle";osc.frequency.setValueAtTime(142,ctx.currentTime);
      volume.gain.setValueAtTime(.05,ctx.currentTime);volume.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.11);
      osc.connect(volume).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.12);
    } catch {}
  }
  const go:Navigate=(screen,id)=>{
    if (screen===route.screen && id===route.id) return;
    tap();setNotice("");
    if (screen==="lobby") setTrail([]);
    else setTrail(items=>[...items,route]);
    setRoute({screen,id});scrollTo(0,0);
  };
  function back() {
    tap();setRoute(trail.at(-1) ?? {screen:"lobby"});setTrail(items=>items.slice(0,-1));setNotice("");scrollTo(0,0);
  }
  async function refresh() {
    setProfile((await api<{profile:Profile|null}>("/session")).profile);
  }
  async function change(path:string,body:object) {
    setNotice("");
    try {
      const result=await api<{profile?:Profile}>(path,body);
      if (result.profile) setProfile(result.profile); else await refresh();
    } catch(e) {setNotice(e instanceof Error?e.message:"Action unavailable.");}
  }
  useEffect(()=>{
    let open=true;
    const tg=telegram();
    tg?.ready?.();tg?.expand?.();
    function insets() {
      const current=telegram(), inset=current?.contentSafeAreaInset;
      if (inset) for(const side of ["top","bottom","left","right"] as const) document.documentElement.style.setProperty(`--tg-${side}`,`${inset[side]}px`);
      if (current?.viewportStableHeight) document.documentElement.style.setProperty("--tg-height",`${current.viewportStableHeight}px`);
    }
    insets();tg?.onEvent?.("contentSafeAreaChanged",insets);tg?.onEvent?.("viewportChanged",insets);
    const startup=async()=>{
      try {
        const [settings,roster]=await Promise.all([api<Config>("/config"),api<{fighters:Fighter[]}>("/roster")]);
        if (!open) return;
        setConfig(settings);setFighters(roster.fighters);
        if (!settings.telegram && !settings.discord && !settings.development) return;
        let response=await api<{profile:Profile|null}>("/session");
        if (!response.profile && settings.telegram && telegram()?.initData) {
          await api("/auth/telegram",{initData:telegram()?.initData});
          response=await api<{profile:Profile|null}>("/session");
        }
        if (open) setProfile(response.profile);
      } catch(e) {if(open)setNotice(e instanceof Error?e.message:"The arcade is temporarily unavailable.");}
      finally{if(open)setAuthLoading(false);}
    };
    void startup();
    return ()=>{open=false;tg?.offEvent?.("contentSafeAreaChanged",insets);tg?.offEvent?.("viewportChanged",insets);};
  },[]);
  useEffect(()=>{
    const expired=()=>{setProfile(null);setStarted(true);setNotice("Your session expired. Sign in to resume.");};
    window.addEventListener("arcade-session-expired",expired);
    return ()=>window.removeEventListener("arcade-session-expired",expired);
  },[]);
  useEffect(()=>{
    const tg=telegram()?.BackButton;
    if(route.screen==="lobby" || !profile) tg?.hide();
    else {tg?.show();tg?.onClick(back);}
    return ()=>tg?.offClick(back);
  },[route,trail,profile]);
  useEffect(()=>{
    if (!pref.saver && fighters.length) {
      const file=available.find(f=>f.id==="the-baddie")?.fullBody ?? available[0]?.fullBody;
      if(file) {const cover=new Image();cover.src=file;}
    }
  },[pref.saver,fighters]);

  async function practice(fighter:string,bot:string,mode:Draft["mode"]) {
    try{go("arena",(await api<{fight:string}>("/matches",{kind:"bot",fighter,bot,mode,key:crypto.randomUUID()})).fight);}
    catch(e){setNotice(String(e));}
  }
  const openDossier=available.find(f=>f.id===route.id);
  const motion=pref.motion && !reduced && !pref.saver;
  return <div className={`app ${pref.motion && !reduced?"":"reduce-motion"}`}>
    <header className="masthead"><div className="mast-inner"><Logo onClick={()=>profile ? go("lobby"):setStarted(false)}/>
      {profile ? <div className="mast-actions">
        <button aria-label={pref.sound?"Mute sound":"Enable sound"} className="icon-button" onClick={()=>prefs({...pref,sound:!pref.sound})}>{pref.sound?<Volume2/>:<VolumeX/>}</button>
        <div className="identity-actions"><button className="avatar-button" aria-label="Player profile" onClick={()=>go("profile")}>{profile.avatar?<img src={profile.avatar} alt=""/>:<User/>}</button>
          <button className="ranking-link" onClick={()=>go("rankings")}><Trophy/> Player ranking</button></div>
      </div>:<button className="quiet sound-toggle" onClick={()=>prefs({...pref,sound:!pref.sound})}>{pref.sound?<Volume2/>:<VolumeX/>}<span>Sound {pref.sound?"on":"off"}</span></button>}
    </div></header>
    {authLoading ? <main className="wrap intro"><div className="loading" role="status"><AudioLines/> Loading the arcade…</div></main>:
      !profile || !config ? <Auth config={config} fighters={available} session={refresh} started={started} notice={notice}
        setNotice={setNotice} onStart={()=>{tap();setStarted(true);sessionStorage.setItem("arcade-intro","yes");}}/>:
      <main className="wrap app-main">
        {route.screen==="lobby" && <Lobby profile={profile} fighter={selected} fighters={available} go={go} network={config.network}/>}
        {route.screen==="roster" && <RosterScreen fighters={available} profile={profile} pick={id=>go("fighter",id)} back={back}/>}
        {route.screen==="fighter" && openDossier && <FighterScreen key={openDossier.id} fighter={openDossier} profile={profile} change={change} back={back} go={go} motion={motion}/>}
        {route.screen==="create" && <CreateScreen draft={draft} setDraft={setDraft} fighters={available} back={back} go={go} config={config}/>}
        {route.screen==="join" && <JoinScreen key={route.code} initial={route.code} back={back} go={go}/>}
        {(route.screen==="active" || route.screen==="inbox") && <ActiveScreen profile={profile} config={config} inbox={route.screen==="inbox"} back={back} go={go}/>}
        {route.screen==="spectate" && <SpectateScreen back={back} go={go}/>}
        {route.screen==="events" && <Tournaments back={back} go={go}/>}
        {route.screen==="event-create" && <CreateEventScreen profile={profile} back={back} go={go}/>}
        {route.screen==="event" && route.id && <EventScreen key={route.id} id={route.id} profile={profile} config={config} back={back} go={go}/>}
        {route.screen==="profile" && <ProfileScreen profile={profile} fighter={selected} back={back} go={go} report={setNotice}/>}
        {route.screen==="rankings" && <Rankings back={back}/>}
        {route.screen==="settings" && <Settings profile={profile} config={config} prefs={pref} setPrefs={prefs} back={back} change={change}
          report={setNotice} refresh={refresh} logout={async()=>{try{await api("/logout",{});setProfile(null);setTrail([]);setRoute({screen:"lobby"});setNotice("");}catch(e){setNotice(String(e));}}}/>}
        {route.screen==="help" && <Help back={back}/>}
        {route.screen==="arena" && route.id && <FightScreen key={route.id} id={route.id} fighters={fighters} back={back} lobby={()=>go("lobby")}
          practice={practice} rematch={(fighter,opponent,mode)=>{setDraft({...initialDraft,fighter,opponent,mode,kind:"target"});go("create");}}
          motion={motion} haptics={pref.haptics}/>}
        {route.screen==="lobby" && !profile.starter && <div className="starter"><IdCard/><span><b>New on the list?</b> Claim your one-time starter credits.</span>
          <button disabled={starterBusy} onClick={async()=>{setStarterBusy(true);try{await api("/starter",{});await refresh();}catch(e){setNotice(String(e));}finally{setStarterBusy(false);}}}>Claim credits</button></div>}
        {notice && <p className="notice toast" role="status"><ShieldCheck/>{notice}<button onClick={()=>setNotice("")} aria-label="Dismiss notice">×</button></p>}
      </main>}
    <footer className="site-foot"><span>{title}</span><span>Turn-based fighting arcade</span></footer>
  </div>;
}

createRoot(document.getElementById("root")!).render(<App/>);
