import type {Appearance} from "./armory";
import { useState } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Clipboard, Flag, Heart, Play, Radio, Search, Swords, Trophy, Users } from "lucide-react";
import { api, useRead } from "./api";
import { FighterMotion, Sprite } from "./arena";
import { label,modeLabel,telegram,withSkin } from "./types";
import type { Active, Config, Draft, Event, Fighter, Invite, Move, Profile, Route } from "./types";

export type Navigate = (screen:Route["screen"],id?:string)=>void;

export function Header({title,back,tag}:{title:string;back:()=>void;tag?:string}) {
  return <><div className="page-kicker"><button className="quiet" onClick={back}><ArrowLeft/> Back</button>{tag && <span>{tag}</span>}</div><h1>{title}</h1></>;
}

function CopyCode({code,config}:{code:string;config:Config}) {
  const [notice,setNotice]=useState("");
  const url=config.botUsername && /^[A-Za-z0-9_]{5,32}$/.test(config.botUsername)
    ? `https://t.me/${config.botUsername}?startapp=${code}` : `${location.origin}${location.pathname}?code=${code}`;
  return <div className="invite-code"><strong>{code}</strong><div className="action-row">
    <button onClick={async()=>{try {await navigator.clipboard.writeText(code);setNotice("Code copied.");} catch {setNotice("Select and copy the code.");}}}><Clipboard/> Copy code</button>
    <button onClick={async()=>{try {if (telegram()?.openTelegramLink) telegram()?.openTelegramLink?.(`https://t.me/share/url?url=${encodeURIComponent(url)}`);else if (navigator.share) await navigator.share({url});else await navigator.clipboard.writeText(url);setNotice("Invite ready to share.");}catch{setNotice("");}}}>Share invite</button>
  </div>{notice && <p role="status">{notice}</p>}</div>;
}

export function RosterScreen({fighters,profile,pick,back}:{fighters:Fighter[];profile:Profile;pick:(id:string)=>void;back:()=>void}) {
  const [query,setQuery]=useState("");
  const shown=fighters.filter(f=>f.name.toLowerCase().includes(query.toLowerCase()));
  return <section className="sheet roster-screen"><Header title="GUEST ŁIST" back={back} tag={`${fighters.length} free fighters`}/>
    <label className="search"><Search/><input placeholder="Find a fighter" aria-label="Find a fighter" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <div className="roster-grid">{shown.map(f=><button key={f.id} className={`roster-cell ${profile.fighter===f.id?"selected":""}`}
      aria-label={f.name} aria-description={profile.fighter===f.id?"Equipped fighter":undefined} onClick={()=>pick(f.id)}>
      <Sprite fighter={withSkin(f,profile.skins?.[f.id])} lazy/><strong>{f.name}</strong>{profile.fighter===f.id && <span className="picked"><Check/> Equipped</span>}
      {profile.favorites.includes(f.id) && <Heart className="favorite-mark" size={16}/>}
    </button>)}</div>{!shown.length && <p>No fighters match that name.</p>}
  </section>;
}

export function FighterScreen({fighter,profile,change,back,go,motion}:{fighter:Fighter;profile:Profile;change:(path:string,body:object)=>Promise<void>;back:()=>void;go:Navigate;motion:boolean}) {
  const favorite=profile.favorites.includes(fighter.id);
  const [preview,setPreview]=useState<{move:Move["category"];sequence:number}>();
  const equipped=profile.skins?.[fighter.id] ?? "default";
  const [previewSkin,setSkin]=useState<string|null>(null),[saving,setSaving]=useState(false);
  const appearance=useRead<Appearance>(fighter.family ? "/armory?rig="+encodeURIComponent(fighter.id) : "");
  const [link,setLink]=useState(""),[linkStatus,setLinkStatus]=useState("");
  const networkSkin=appearance.value?.character?.manifest.outfit;
  const skin=previewSkin??networkSkin??equipped;
  const look={...withSkin(fighter,skin),armory:appearance.value??undefined};
  const skinOptions=Object.entries(fighter.skins ?? {});
  const selectedMove=fighter.moves.find(move=>move.category===preview?.move);
  const pendingMove=skinOptions.length>1 ? "Move animation pending for this skin." : "Move animation pending.";
  const notice=preview && (!look.animation?.[preview.move] ? pendingMove : !motion ? "Motion is off." : "");
  async function saveSkin() {
    setSaving(true);
    try { await change("/skin",{fighter:fighter.id,skin}); }
    finally { setSaving(false); }
  }
  return <section className="sheet"><Header title={fighter.name} back={back} tag="Fighter dossier"/>
    <div className="dossier"><div className="dossier-art" data-skin={look.skinId ?? "default"}>
      <FighterMotion key={look.skinId} fighter={look} motion={motion} playback={preview}/></div><div>
      {skinOptions.length>1 && <fieldset className="skin-picker"><legend>Skin</legend><div className="action-row">
        {skinOptions.map(([id,option])=><button type="button" key={id} aria-pressed={look.skinId===id}
          disabled={saving} onClick={()=>{setSkin(id);setPreview(undefined);}}>{option.label}</button>)}
        </div><button type="button" className="quiet" disabled={saving || !!networkSkin || look.skinId===equipped} onClick={()=>void saveSkin()}>
          {networkSkin ? "Outfit equipped through Network" : saving ? "Equipping…" : look.skinId===equipped ? `${look.skinLabel} equipped` : `Equip ${look.skinLabel}`}
        </button></fieldset>}
      <div className="move-list">{fighter.moves.map(move=><button key={move.category} className="dossier-move"
        aria-pressed={selectedMove?.category===move.category}
        onClick={()=>setPreview(last=>({move:move.category,sequence:(last?.sequence ?? 0)+1}))}>
        <span className="move-height">{label(move.category)}</span><strong>{move.name}</strong>
        {look.animation?.[move.category] && motion && <Play aria-hidden/>}
      </button>)}</div>
      {selectedMove && <p className="small">{selectedMove.description}</p>}
      {notice && <p className="muted small" role="status">{notice}</p>}
      {fighter.family&&<fieldset><legend>Signature Armøry</legend>
        <p>Outfit · {appearance.value?.character?.name??look.skinLabel??"DEFAULT"}</p>
        <p>Weapon · {appearance.value?.weapon?.name??fighter.family.display_name+" · DEFAULT"}</p>
        <p>Combat VFX · {appearance.value?.vfx?.name??"DEFAULT"}</p>
        {fighter.family.fighter_id==="wescoastin"&&<p>Companion · {appearance.value?.weapon?.name??"DEFAULT"}</p>}
        <a href="https://crashout-network.pages.dev/#shop/guest-list" target="_blank" rel="noreferrer">Preview and equip in the Network store</a>
        <details><summary>Link Network account</summary><label>Network link code<input value={link} onChange={e=>setLink(e.target.value)} /></label>
        <button disabled={!/^[a-f0-9]{64}$/.test(link)} onClick={async()=>{try{await api("/armory/link",{token:link});setLink("");setLinkStatus("Linked");appearance.reload();}catch(e){setLinkStatus(String(e));}}}>Link account</button><p role="status">{linkStatus}</p></details></fieldset>}
      {fighter.weapon && <p className="eyebrow">{fighter.weapon}</p>}{fighter.biography && <p>{fighter.biography}</p>}
      <div className="action-row"><button className="primary" disabled={profile.fighter===fighter.id}
        onClick={()=>void change("/fighter",{fighter:fighter.id})}>{profile.fighter===fighter.id ? "Equipped" : "Choose fighter"} <Check/></button>
        <button aria-pressed={favorite} onClick={()=>void change("/favorite",{fighter:fighter.id,enabled:!favorite})}><Heart fill={favorite?"currentColor":"none"}/> {favorite?"Favorited":"Favorite"}</button></div>
      <button onClick={()=>go("lobby")}>Return to lobby <ArrowRight/></button>
    </div></div>
  </section>;
}

export function CreateScreen({draft,setDraft,fighters,back,go,config}:{draft:Draft;setDraft:Dispatch<SetStateAction<Draft>>;
  fighters:Fighter[];back:()=>void;go:Navigate;config:Config}) {
  const [query,setQuery]=useState("");
  const [players,setPlayers]=useState<{id:string;name:string}[]>([]);
  const [picked,setPicked]=useState("");
  const [invite,setInvite]=useState<Invite|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [step,setStep]=useState(0);
  const [key]=useState(()=>crypto.randomUUID());
  const change=(patch:Partial<Draft>)=>setDraft(d=>({...d,...patch}));
  async function search() {
    try {setPlayers((await api<{players:{id:string;name:string}[]}>(`/players?q=${encodeURIComponent(query)}`)).players);setError("");}
    catch(e) {setError(String(e));}
  }
  async function submit() {
    setBusy(true);setError("");
    try {
      const data=await api<{fight?:string;invite?:Invite;queued?:boolean}>("/matches",{...draft,key});
      if (data.fight) go("arena",data.fight);
      else if (data.invite) setInvite(data.invite);
      else go("active");
    } catch(e) {setError(e instanceof Error?e.message:"Match couldn't be created.");}
    finally {setBusy(false);}
  }
  const fighterName=fighters.find(f=>f.id===draft.fighter)?.name ?? "Your selected fighter";
  return <section className="sheet create-screen"><Header title="CREATE MATCH" back={step && !invite ? ()=>setStep(0):back} tag={step ? "Confirm match" : "Match setup"}/>
    {invite?.code ? <div className="control-panel"><h2>Invite created</h2><p>Share the code with the opponent you want in the arena.</p>
      <CopyCode code={invite.code} config={config}/><button onClick={()=>go("active")}>View active matches</button></div> :
      <><div className="action-row segmented">
        <button className={draft.kind!=="bot"?"chosen":""} onClick={()=>{change({kind:"queue"});setStep(0);}}><Swords/> 1V1</button>
        <button onClick={()=>go("event-create")}><Trophy/> Tournament</button>
        <button className={draft.kind==="bot"?"chosen":""} onClick={()=>{change({kind:"bot"});setStep(0);}}>Bot practice</button>
      </div>
      {!step ? <div className="form-grid">
        <fieldset><legend>Exchange style</legend><div className="action-row segmented">{(["manual","automated"] as const).map(mode=>
          <button key={mode} className={draft.mode===mode?"chosen":""} onClick={()=>change({mode})}>{modeLabel(mode)}</button>)}</div>
          <p>{draft.mode==="manual"?"Lock your move in secret each round.":"Watch the server resolve a seeded fight and verify it afterward."}</p></fieldset>
        <label>Choose your fighter<select value={draft.fighter} onChange={e=>change({fighter:e.target.value})}><option value="">Use equipped fighter</option>{fighters.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        {draft.kind==="bot" ? <label>Bot guest<select value={draft.bot} onChange={e=>change({bot:e.target.value})}><option value="random">Random</option>{fighters.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label> :
          <fieldset><legend>Opponents</legend><div className="action-row segmented">{([["queue","Quick match"],["target","Got an opp?"],["open","Invite code"]] as const).map(([kind,name])=>
            <button key={kind} className={draft.kind===kind?"chosen":""} onClick={()=>change({kind})}>{name}</button>)}</div>
            {draft.kind==="target" && <>
              <label className="search"><Search/><input aria-label="Opponent name or ID" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void search();}}/><button onClick={search}>Search</button></label>
              <div className="select-results">{players.map(p=><button key={p.id} className={draft.opponent===p.id?"chosen":""} onClick={()=>{change({opponent:p.id});setPicked(p.name);}}>{p.name}</button>)}</div>
              {draft.opponent && <p>Selected opponent · {picked || draft.opponent}</p>}
            </>}
            {draft.kind==="open" && <p>The first eligible opponent with your code claims the match.</p>}
          </fieldset>}
        {["open","target"].includes(draft.kind) && <label className="toggle"><input type="checkbox" checked={draft.public} onChange={e=>change({public:e.target.checked})}/> Allow spectators</label>}
        {draft.kind!=="bot" && <div className="gate-row"><span>Bet you won't? <small>Credit wagers disabled</small></span><span>Want a show? <small>Network feed pending</small></span></div>}
        <button className="primary" disabled={draft.kind==="target" && !draft.opponent} onClick={()=>setStep(1)}>Preview match <ArrowRight/></button>
      </div> : <div className="control-panel"><h2>{draft.kind==="bot"?"Practice setup":"Ready to call it"}</h2>
        <p>{modeLabel(draft.mode)} · {fighterName} · {draft.kind==="target" ? picked || "Selected opponent" : draft.kind==="open" ? "Shareable invite" : draft.kind==="queue" ? "Matchmaking queue" : "Practice bot"}</p>
        <button className="primary" disabled={busy} onClick={submit}>{busy?"Creating…":draft.kind==="bot"?"Start practice":draft.kind==="queue"?"Join queue":"Create challenge"} <ArrowRight/></button>
      </div>}</>}
    {error && <p role="alert" className="notice">{error}</p>}
  </section>;
}

export function JoinScreen({initial,back,go}:{initial?:string;back:()=>void;go:Navigate}) {
  const [code,setCode]=useState(initial ?? ""),[kind,setKind]=useState("match"),[invite,setInvite]=useState<Invite|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  async function resolve(e:FormEvent) {
    e.preventDefault();setError("");setBusy(true);
    try {
      if (kind==="event") {const event=await api<Event>("/tournaments/code",{code});go("event",event.id);}
      else setInvite((await api<{invite:Invite}>("/invites/resolve",{code})).invite);
    } catch(e){setError(e instanceof Error?e.message:"The code was unavailable.");}
    finally{setBusy(false);}
  }
  return <section className="sheet"><Header title="JOIN MATCH" back={back}/>
    <form onSubmit={resolve} className="form-grid">
      <label>Invite type<select value={kind} onChange={e=>{setKind(e.target.value);setInvite(null);}}><option value="match">1V1 match</option><option value="event">Tournament</option></select></label>
      <label>Enter invite code<input className="code-field" value={code} onChange={e=>{setCode(e.target.value);setInvite(null);}} autoCapitalize="characters" spellCheck={false} maxLength={32} required/></label>
      <button className="primary" disabled={busy || !code.trim()}>Look up invite <ArrowRight/></button>
    </form>
    {invite && <div className="control-panel"><h2>{invite.name} invited you</h2><p>{modeLabel(invite.mode)} · Expires {new Date(invite.expires).toLocaleTimeString()}</p>
      <div className="action-row"><button disabled={busy} className="primary" onClick={async()=>{
        setBusy(true);try{go("arena",(await api<{fight:string}>("/invites/claim",{code})).fight);}catch(e){setError(String(e));}finally{setBusy(false);}
      }}>Accept</button><button onClick={()=>setInvite(null)}>Dismiss</button></div></div>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}

export function ActiveScreen({profile,config,inbox,back,go}:{profile:Profile;config:Config;inbox:boolean;back:()=>void;go:Navigate}) {
  const list=useRead<Active>("/active",3000);
  const [notice,setNotice]=useState("");
  const matches=list.value?.fights.filter(f=>!inbox || f.state==="pending" && f.a!==profile.id) ?? [];
  const action=async (path:string)=>{try{await api(path,{});list.reload();}catch(e){setNotice(String(e));}};
  return <section className="sheet"><Header title={inbox?"INBOX":"ACTIVE MATCHES"} back={back}/>
    {list.value?.queue && !inbox && <div className="control-panel"><h2>Finding an opponent</h2><p>{modeLabel(list.value.queue.mode)} queue</p><button onClick={()=>action("/queue/leave")}>Leave queue</button></div>}
    {!inbox && list.value?.invites.map(i=><div className="control-panel" key={i.id}><h2>Open invite</h2>
      {i.code && <CopyCode code={i.code} config={config}/>}<button onClick={()=>action(`/invites/${i.id}/cancel`)}>Cancel invite</button></div>)}
    <div className="list">{matches.map(f=><button key={f.id} onClick={()=>go("arena",f.id)}><Swords/><span><b>{f.opponent}</b>
      <small>{modeLabel(f.mode)} · {f.state}</small></span><ChevronRight/></button>)}</div>
    {!matches.length && <p>{list.value ? inbox?"No incoming challenges.":"No matches on your card yet.":"Loading matches…"}</p>}
    {(list.error || notice) && <p role="alert" className="notice">{list.error || notice}</p>}
  </section>;
}

export function SpectateScreen({back,go}:{back:()=>void;go:Navigate}) {
  const list=useRead<{matches:{id:string;a:string;b:string;mode:string;round:number}[]}>("/spectate",4000);
  return <section className="sheet"><Header title="SPECTATE" back={back}/><div className="list">{list.value?.matches.map(f=>
    <button key={f.id} onClick={()=>go("arena",f.id)}><Radio/><span><b>{f.a} vs {f.b}</b><small>{modeLabel(f.mode)} · Exchange {f.round}</small></span><ChevronRight/></button>)}</div>
    {!list.value?.matches.length && <p>{list.error || (list.value?"No public fights are live.":"Looking for public fights…")}</p>}
  </section>;
}

export function Tournaments({back,go}:{back:()=>void;go:Navigate}) {
  const list=useRead<{events:{id:string;name:string;state:string;sponsor:string;entrants:number}[]}>("/tournaments",5000);
  return <section className="sheet"><Header title="TOURNAMENTS" back={back}/>
    <button className="primary" onClick={()=>go("event-create")}>Create tournament <ArrowRight/></button>
    <div className="list">{list.value?.events.map(event=><button key={event.id} onClick={()=>go("event",event.id)}>
      <Trophy/><span><b>{event.name}</b><small>{event.sponsor} · {event.entrants} entered · {event.state}</small></span><ChevronRight/></button>)}</div>
    {!list.value?.events.length && <p>{list.error || (list.value?"No listed tournaments yet.":"Loading the bracket board…")}</p>}
  </section>;
}

export function CreateEventScreen({profile,back,go}:{profile:Profile;back:()=>void;go:Navigate}) {
  const sponsors=useRead<{sponsors:{id:string;name:string}[]}>("/sponsors");
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [key]=useState(()=>crypto.randomUUID());
  async function create(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();setBusy(true);setError("");
    const f=new FormData(e.currentTarget);
    try {
      const event=await api<Event>("/tournaments",{key,name:f.get("name"),description:f.get("description"),mode:f.get("mode"),
        capacity:Number(f.get("capacity")),hours:Number(f.get("hours")),minimum:Number(f.get("minimum")),sponsor:f.get("sponsor") || null,
        public:f.get("public")==="on",third:f.get("third")==="on",exempt:f.get("exempt")==="on"});
      go("event",event.id);
    } finally {setBusy(false);}
  }
  return <section className="sheet"><Header title="CREATE TOURNAMENT" back={back}/>
    <form className="form-grid" onSubmit={e=>void create(e).catch(err=>setError(err instanceof Error?err.message:"Could not create tournament."))}>
      <label>Tournament name<input name="name" maxLength={80} required/></label><label>Description<textarea name="description" maxLength={360} required/></label>
      <label>Mode<select name="mode"><option value="manual">Manual</option><option value="automated">Automatic</option><option value="hybrid">Automatic until semifinals and finals</option></select></label>
      <div className="form-pair"><label>Participant cap<input name="capacity" type="number" min="2" max="32" defaultValue="8" required/></label>
        <label>Registration hours<input name="hours" type="number" min="1" max="168" defaultValue="24" required/></label></div>
      <label>Minimum ranked matches<input name="minimum" type="number" min="0" max="50" defaultValue="0" required/></label>
      <label>Sponsor the Violence<select name="sponsor"><option value="">Choose an approved sponsor</option>{sponsors.value?.sponsors.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {profile.admin && <label className="toggle"><input type="checkbox" name="exempt"/> Use audited arcade admin exemption</label>}
      <label className="toggle"><input type="checkbox" name="public" defaultChecked/> Discoverable tournament</label>
      <label className="toggle"><input type="checkbox" name="third"/> Third-place match</label>
      <p className="muted">Manual matches have a 24-hour window per exchange. The hybrid format uses manual semifinals, final and third-place match.</p>
      <div className="gate-row"><span>Need Clout? <small>Network feed pending</small></span></div>
      <button className="primary" disabled={busy}>{busy?"Creating…":"Create tournament draft"} <ArrowRight/></button>
      {(error || sponsors.error) && <p role="alert" className="notice">{error || sponsors.error}</p>}
    </form>
  </section>;
}

export function EventScreen({id,profile,config,back,go}:{id:string;profile:Profile;config:Config;back:()=>void;go:Navigate}) {
  const data=useRead<Event>(`/tournaments/${id}`,4500);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false),[prize,setPrize]=useState(""),[evidence,setEvidence]=useState("");
  const e=data.value;
  async function action(action:string,params:object={}) {
    setBusy(true);setError("");
    try {data.setValue(await api<Event>(`/tournaments/${id}`,{action,key:crypto.randomUUID(),...params}));}
    catch(err){setError(err instanceof Error?err.message:"Event action failed.");}
    finally{setBusy(false);}
  }
  const player=(playerId:string|null)=>e?.entries.find(p=>p.id===playerId)?.name ?? "TBD";
  if(!e) return <section className="sheet"><Header title="TOURNAMENT" back={back}/><p>{data.error || "Loading tournament…"}</p></section>;
  return <section className="sheet"><Header title={e.name} back={back} tag={e.status}/>
    <p>{e.description}</p><p className="event-meta"><Users/> {e.entries.length}/{e.capacity} · {e.sponsor} · {e.hybrid?"Hybrid":modeLabel(e.mode)}</p>
    <p className="muted">Registration closes {new Date(e.ends).toLocaleString()}</p>
    {e.code && <CopyCode code={e.code} config={config}/>}
    <div className="action-row">
      {e.status==="open" && <button className="primary" disabled={busy} onClick={()=>action(e.entered?"withdraw":"join")}>{e.entered?"Withdraw":"Join tournament"}</button>}
      {e.manage && e.status==="draft" && <button disabled={busy} onClick={()=>action("open")}>Open registration</button>}
      {e.manage && e.status==="open" && <button disabled={busy} onClick={()=>action("close")}>Close registration</button>}
      {e.manage && e.status==="closed" && <button className="primary" disabled={busy} onClick={()=>action("start")}>Start bracket</button>}
      {e.manage && !["finished","cancelled"].includes(e.status) && <details><summary>Host options</summary><button disabled={busy} onClick={()=>action("cancel")}><Flag/> Confirm cancellation</button></details>}
    </div>
    {e.manage && e.status==="draft" && <form className="action-row" onSubmit={ev=>{ev.preventDefault();void action("prizes",{label:prize});}}>
      <label>Sponsor prize<input required value={prize} maxLength={100} onChange={ev=>setPrize(ev.target.value)} placeholder="Non-cash prize"/></label><button disabled={busy}>Save prize</button>
    </form>}
    {e.prizes.map(p=><p key={p.place}>{p.label} · {p.approved_at ? "Fulfillment approved" : "Awaiting fulfillment"}
      {profile.admin && e.status==="finished" && !p.approved_at && <span className="action-row">
        <input aria-label="Fulfillment evidence" placeholder="Reference or verification note" value={evidence} onChange={ev=>setEvidence(ev.target.value)} maxLength={240}/>
        <button disabled={busy || evidence.trim().length<10} onClick={()=>action("approve",{place:p.place,evidence})}>Approve fulfillment</button>
      </span>}</p>)}
    <h2>Bracket</h2><div className="bracket">{e.bracket.map(n=><article key={n.id}>
      <small>Round {n.round} · {modeLabel(n.mode)}</small><b>{player(n.a)} vs {player(n.b)}</b><span>{n.winner ? `${player(n.winner)} advances` : n.reason ?? n.status}</span>
      {n.fight && <button onClick={()=>go("arena",n.fight!)}>View fight</button>}
      {e.manage && n.fight && !n.winner && n.status==="active" && ["finished","cancelled"].includes(n.fightState ?? "") && <button disabled={busy}
        onClick={()=>action("replay",{node:n.id})}>Replay unresolved match</button>}
    </article>)}</div>{!e.bracket.length && <p>Bracket opens when the host starts the event.</p>}
    {e.placements.length>0 && <div className="control-panel"><h2><Trophy/> Results</h2>{e.placements.map(p=><p key={p.place}>#{p.place} {p.name}</p>)}</div>}
    <details className="history"><summary>Entrants · {e.entries.length}</summary>{e.entries.map(p=><p key={p.id}>{p.name}</p>)}</details>
    {(error || data.error) && <p role="alert" className="notice">{error || data.error}</p>}
  </section>;
}
