import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { defaultRules, resolveExchange, resolveTimeout } from "../src/engine/combat.js";
import { register, getPlayer, selectCharacter } from "../src/game/players.js";
import { answerFight, offerFight, lockMove, fightById, fightRounds, runAutomated, expireFight, joinQueue, cancelFight, acceptLegacyFight, concedeFight } from "../src/game/fights.js";
import { verifyProof } from "../src/game/proof.js";
import { balance, buy, claimStarter, inventory, equip } from "../src/game/economy.js";
import { createEvent, changeEventState, enterEvent, startEvent, syncEvent, bracket, splitPrize, setPrizes, approvePayout,
  eventById, replayNode, cancelEvent } from "../src/game/tournaments.js";
import { leaderboard, history, rivalry, totals } from "../src/game/records.js";
import { roster } from "../src/game/characters.js";
import { dispatch } from "../src/discord/guest-list.js";
import { commands } from "../src/discord/commands.js";

function database(legacySetup) {
  const sql = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("../migrations/",import.meta.url)).sort()) {
    sql.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),"utf8"));
    if (file==="0000_legacy.sql") legacySetup?.(sql);
  }
  function prepare(query,params=[]) {
    const stmt = sql.prepare(query);
    return {
      bind: (...args) => prepare(query,args),
      async first(key) { const r=stmt.get(...params); return (key ? r?.[key] : r) ?? null; },
      async all() { return {results:stmt.all(...params)}; },
      async run() {
        const r=stmt.columns().length ? stmt.all(...params) : (stmt.run(...params),[]);
        return {results:r,meta:{changes:Number(sql.prepare("SELECT changes()").get()["changes()"])}};
      }
    };
  }
  return {sql,prepare,async batch(statements) {
    sql.exec("BEGIN IMMEDIATE");
    try {
      const results=[];
      for (const s of statements) results.push(await s.run());
      sql.exec("COMMIT");
      return results;
    } catch (e) { sql.exec("ROLLBACK"); throw e; }
  }};
}

const guild="111111111111111111";
const ids=["222222222222222221","222222222222222222","222222222222222223","222222222222222224","222222222222222225","222222222222222226"];
const user = id => ({ id,username:`user${id.at(-1)}` });

async function players(db,n=2) {
  const rows=[];
  for (const id of ids.slice(0,n)) {
    await register(db,user(id),`Guest ${id.at(-1)}`);
    rows.push(await getPlayer(db,id));
  }
  return rows;
}

async function challenge(db,a,b,options={}) {
  return offerFight(db,{id:crypto.randomUUID(),guild,a,b,mode:"manual",ranked:true,theme:"underground",...options});
}

test("all nine exchanges apply damage simultaneously with the declared cycle",()=>{
  const cases = [
    ["HIGH","HIGH",0,0],["HIGH","MID",25,50],["HIGH","LOW",50,25],
    ["MID","HIGH",50,25],["MID","MID",0,0],["MID","LOW",25,50],
    ["LOW","HIGH",25,50],["LOW","MID",50,25],["LOW","LOW",0,0]
  ];
  for (const [a,b,da,db] of cases) {
    const r=resolveExchange({a:100,b:100},{a,b},1);
    assert.deepEqual(r.damage,{a:da,b:db});
    assert.deepEqual(r.hp,{a:100-db,b:100-da});
  }
  assert.throws(()=>resolveExchange({a:100,b:100},{a:"UP",b:"LOW"},1),RangeError);
  assert.equal(resolveExchange({a:100,b:40},{a:"HIGH",b:"LOW"},1).reason,"knockout");
  const double=resolveExchange({a:25,b:50},{a:"HIGH",b:"LOW"},1);
  assert.deepEqual([double.reason,double.winner,double.hp],["simultaneous_knockout",null,{a:0,b:0}]);
  assert.equal(resolveExchange({a:25,b:50},{a:"HIGH",b:"LOW"},1,{...defaultRules,tiePolicy:"round_winner"}).winner,"a");
  assert.equal(resolveExchange({a:100,b:100},{a:"LOW",b:"LOW"},12).reason,"draw");
  assert.equal(resolveExchange({a:100,b:100},{a:"HIGH",b:"LOW"},12).reason,"decision");
  const custom=resolveExchange({a:80,b:80},{a:"LOW",b:"MID"},1,{...defaultRules,winningDamage:17,losingDamage:9});
  assert.deepEqual(custom.hp,{a:71,b:63});
  assert.deepEqual(resolveTimeout({pick_a:"HIGH",a:"x"}, {...defaultRules,timeoutPolicy:"draw"}),{reason:"timeout",winner:null});
});

test("the full roster is free and registration preserves legacy slot selections",async()=>{
  const db=database();
  const [a]=await players(db);
  assert.equal(roster.length,21);
  assert.equal(new Set(roster.map(f=>f.id)).size,21);
  assert.deepEqual(roster.slice(0,10).map(f=>f.id),Array.from({length:10},(_,i)=>`slot-${String(i+1).padStart(2,"0")}`));
  for (const f of roster) {
    assert.equal(f.availability,"free");
    assert.equal(f.placeholder,false);
    assert.deepEqual(Object.keys(f.moves),["HIGH","MID","LOW"]);
    for (const [category,move] of Object.entries(f.moves)) {
      assert.equal(move.category,category);
      assert.ok(move.name.length>category.length);
      assert.ok(move.description);
    }
    assert.equal((await selectCharacter(db,a.discord_id,f.id)).character_id,f.id);
  }
  await selectCharacter(db,a.discord_id,"slot-10");
  assert.equal(await selectCharacter(db,a.discord_id,"missing"),null);
  await register(db,user(a.discord_id),"New name");
  const updated=await getPlayer(db,a.discord_id);
  assert.equal(updated.character_id,"slot-10");
  assert.equal(updated.display_name,"New name");
});

test("manual moves lock once; stale, late and spectator submissions never affect an exchange",async()=>{
  const db=database(),[a,b]=await players(db);
  const pending=await challenge(db,a,b,{now:1000});
  assert.equal(await answerFight(db,pending,a.discord_id,true,1001),null);
  const fight=await answerFight(db,pending,b.discord_id,true,1001);
  assert.equal(await lockMove(db,fight,ids[2],1,"HIGH",1002),null);
  assert.equal((await lockMove(db,fight,a.discord_id,1,"HIGH",1002)).pick_a,"HIGH");
  assert.equal((await fightRounds(db,fight.id)).length,0);
  assert.equal(await lockMove(db,fight,a.discord_id,1,"MID",1003),null);
  let next=await lockMove(db,fight,b.discord_id,1,"LOW",1004);
  assert.deepEqual([next.hp_a,next.hp_b,next.round,next.pick_a],[75,50,2,null]);
  assert.equal(await lockMove(db,next,b.discord_id,1,"LOW",1005),null);
  await lockMove(db,next,a.discord_id,2,"HIGH",1006);
  assert.equal(await lockMove(db,next,b.discord_id,2,"LOW",next.deadline),null);
  next=await expireFight(db,await fightById(db,fight.id,guild),next.deadline);
  assert.equal(next.reason,"forfeit");
  assert.equal(next.winner,a.discord_id);
  assert.equal(await lockMove(db,next,b.discord_id,2,"LOW",next.deadline),null);
  assert.equal((await totals(db,guild,a.discord_id)).wins,1);
  assert.equal((await history(db,guild,a.discord_id))[0].id,fight.id);
  assert.equal((await rivalry(db,guild,a.discord_id,b.discord_id)).streak,1);
  assert.equal((await leaderboard(db,guild,"wins"))[0].discord_id,a.discord_id);
  assert.equal((await leaderboard(db,guild,"rate")).length,0);
});

test("automated results replay from their published commitment and reject modified records",async()=>{
  const db=database(),[a,b]=await players(db);
  const challengeOne=await challenge(db,a,b,{mode:"automated"});
  const active=await answerFight(db,challengeOne,b.discord_id,true);
  const [result,duplicate]=await Promise.all([runAutomated(db,active,a.discord_id),runAutomated(db,active,b.discord_id)]);
  assert.equal(result.state,"finished");
  assert.equal(result.winner,duplicate.winner);
  const rounds=await fightRounds(db,result.id);
  assert.equal(await verifyProof(result,rounds),true);
  assert.equal(await verifyProof(result,[{...rounds[0],damage_a:99},...rounds.slice(1)]),false);
  assert.equal(await verifyProof(result,rounds.slice(0,-1)),false);
  const second=await challenge(db,a,b,{mode:"automated"});
  assert.notEqual(second.commitment,result.commitment);
  assert.notEqual(second.secret_seed,result.secret_seed);
});

test("economy posts starter credits, purchases, equipment and wager settlement or refund once",async()=>{
  const db=database(),[a,b]=await players(db);
  assert.ok(await claimStarter(db,a.discord_id));
  assert.equal(await claimStarter(db,a.discord_id),null);
  assert.ok(await claimStarter(db,b.discord_id));
  const [first,second]=await Promise.all([
    buy(db,a.discord_id,"last-call","first"),buy(db,a.discord_id,"door-list","second")
  ]);
  assert.ok(first);
  assert.equal(second,null);
  assert.equal(await buy(db,a.discord_id,"last-call","third"),null);
  assert.equal(await balance(db,a.discord_id),25);
  assert.equal(await equip(db,a.discord_id,"last-call"),true);
  assert.equal((await inventory(db,a.discord_id))[0].equipped,1);
  await assert.rejects(db.prepare("INSERT INTO currency_transactions VALUES ('reject',?,-100,'test','x',1)").bind(a.discord_id).run());
  assert.equal(await db.prepare("SELECT id FROM currency_transactions WHERE id='reject'").first(),null);
  let fight = await challenge(db,a,b,{wager:26});
  assert.equal(await answerFight(db,fight,b.discord_id,true),null);
  await answerFight(db,fight,b.discord_id,false);
  fight=await challenge(db,a,b,{wager:20});
  fight=await answerFight(db,fight,b.discord_id,true);
  assert.equal(await balance(db,a.discord_id),5);
  assert.equal(await balance(db,b.discord_id),80);
  await cancelFight(db,fight.id,guild);
  assert.equal(await cancelFight(db,fight.id,guild),null);
  assert.equal(await balance(db,a.discord_id),25);
  assert.equal(await balance(db,b.discord_id),100);
  fight=await challenge(db,a,b,{wager:20});
  fight=await answerFight(db,fight,b.discord_id,true);
  await lockMove(db,fight,a.discord_id,1,"HIGH");
  await expireFight(db,await fightById(db,fight.id,guild),fight.deadline);
  assert.equal(await balance(db,a.discord_id),45);
  assert.equal(await balance(db,b.discord_id),80);
});

test("quick matchmaking pairs opted-in players by mode and consumes both queue entries",async()=>{
  const db=database(),[a,b,c]=await players(db,3);
  const options={guild,theme:"underground",mode:"manual"};
  assert.equal(await joinQueue(db,{...options,id:"a",player:a}),null);
  assert.equal(await joinQueue(db,{...options,id:"c",player:c,mode:"automated"}),null);
  const match=await joinQueue(db,{...options,id:"b",player:b});
  assert.deepEqual([match.a,match.b,match.mode,match.state],[a.discord_id,b.discord_id,"manual","active"]);
  assert.equal(await db.prepare("SELECT count(*) AS n FROM quick_queue").first("n"),1);
});

test("odd bracket resolves byes, third place, replay and exactly-once payouts",async()=>{
  const db=database();
  await players(db,6);
  let event=await createEvent(db,{id:"event",guild,owner:ids[0],name:"Doors",description:"Back room",sponsor:"Door Crew",
    mode:"manual",capacity:5,hours:24,third:true});
  assert.deepEqual(splitPrize(101,[60,25,15]),[61,25,15]);
  assert.throws(()=>splitPrize(100,[50,40]),RangeError);
  assert.equal(await setPrizes(db,event,ids[0],[{kind:"credits",amount:60,label:"credits"}],"prize"),true);
  assert.equal(await changeEventState(db,event,ids[0],"open","unfunded"),false);
  await claimStarter(db,ids[0]);
  assert.equal(await changeEventState(db,event,ids[0],"open","open"),true);
  assert.equal(await balance(db,ids[0]),40);
  for (const id of ids.slice(0,5)) assert.ok(await enterEvent(db,event,id));
  assert.equal(await enterEvent(db,event,ids[0]),null);
  assert.equal(await enterEvent(db,event,ids[5]),null);
  assert.equal(await changeEventState(db,event,ids[0],"close","close"),true);
  event=await eventById(db,guild,event.id);
  assert.equal(await startEvent(db,event,ids[0],"start"),true);
  assert.equal(await startEvent(db,event,ids[0],"start-again"),false);
  event=await eventById(db,guild,event.id);
  await syncEvent(db,event);
  let nodes=await bracket(db,event.id);
  assert.equal(nodes.filter(n=>n.round===1 && n.state==="finished").length,3);
  const initial=nodes.find(n=>n.fight_id);
  await cancelFight(db,initial.fight_id,guild);
  assert.equal(await replayNode(db,event,initial.id,ids[0],"replay"),true);
  assert.equal(await replayNode(db,event,initial.id,ids[0],"replay"),false);
  for (let pass=0;pass<6;pass++) {
    await syncEvent(db,event);
    nodes=await bracket(db,event.id);
    for (const node of nodes.filter(n=>n.fight_state==="active")) {
      let fight=await fightById(db,node.fight_id,guild);
      for (let round=1;round<=2;round++) {
        await lockMove(db,fight,fight.a,round,"HIGH");
        fight=await lockMove(db,fight,fight.b,round,"LOW");
      }
    }
  }
  event=await eventById(db,guild,event.id);
  assert.equal(event.state,"finished");
  const podium=(await db.prepare("SELECT * FROM tournament_placements ORDER BY place").all()).results;
  assert.equal(podium.length,3);
  assert.equal(new Set(podium.map(n=>n.player_id)).size,3);
  assert.equal(await approvePayout(db,event,1,ids[0],"pay"),true);
  assert.equal(await approvePayout(db,event,1,ids[0],"pay-again"),false);
  assert.equal(await balance(db,podium[0].player_id),podium[0].player_id===ids[0] ? 100 : 60);
  assert.equal(await cancelEvent(db,event,ids[0],"cancel"),false);
  assert.equal(await enterEvent(db,event,ids[5]),null);
});

test("Discord interaction presentation keeps picks and live seeds private",async()=>{
  const db=database(),[a,b]=await players(db);
  const make=(id,type,data,permissions="0")=>({db,user:user(id),guild,operators:[],defer:()=>{},background:()=>{},
    i:{id:"112222222222222222",type,data,member:{permissions}}});
  assert.equal(commands.length,10);
  const menu=await dispatch(make(a.discord_id,2,{name:"guestlist"}));
  assert.equal(menu.data.embeds[0].title,"CRASHØUT GUEST ŁIST");
  assert.equal(menu.data.components.length,3);
  assert.match((await dispatch(make(a.discord_id,2,{name:"theme",options:[{name:"set",options:[{name:"theme",value:"street"}]}]}))).data.content,/administrator/);
  const pending=await challenge(db,a,b);
  const accepted=await dispatch(make(b.discord_id,3,{custom_id:`answer:${pending.id}:yes`}));
  assert.equal(accepted.type,7);
  const picks=await dispatch(make(a.discord_id,3,{custom_id:`moves:${pending.id}:1`}));
  assert.equal(picks.data.flags,64);
  assert.deepEqual(picks.data.components.flatMap(row=>row.components).map(x=>x.label),[
    "HIGH · INSUFFICIENT FUNDS, BITCH!","MED · LIQUID ASSETS","LOW · TAX EVASION"
  ]);
  assert.equal(picks.data.components[1].components[0].custom_id,`lock:${pending.id}:1:MID`);
  const locked=await dispatch(make(a.discord_id,3,{custom_id:`lock:${pending.id}:1:HIGH`}));
  assert.match(locked.data.embeds[0].title,/Move locked/);
  const spectator=await dispatch(make(ids[2],2,{name:"match",options:[{name:"id",value:pending.id}]}));
  assert.ok(!JSON.stringify(spectator).includes("HIGH"));
  await dispatch(make(b.discord_id,3,{custom_id:`lock:${pending.id}:1:LOW`}));
  const revealed=await dispatch(make(ids[2],2,{name:"match",options:[{name:"id",value:pending.id}]}));
  assert.ok(JSON.stringify(revealed).includes("HIGH / LOW"));
  const auto=await challenge(db,a,b,{mode:"automated"});
  const pendingCard=await dispatch(make(ids[2],3,{custom_id:`details:${auto.id}`}));
  assert.ok(JSON.stringify(pendingCard).includes(auto.commitment));
  assert.ok(!JSON.stringify(pendingCard).includes(auto.secret_seed));
  const sealed=await dispatch(make(ids[2],3,{custom_id:`proof:${auto.id}`}));
  assert.match(sealed.data.content,/sealed/);
});

test("legacy users, match history and pending challenge buttons survive migration",async()=>{
  const db=database(sql=>{
    const add=sql.prepare("INSERT INTO fighters (discord_id,username,fighter_name) VALUES (?,?,?)");
    for (const id of ids.slice(0,2)) add.run(id,user(id).username,"Original fighter");
    sql.prepare(`INSERT INTO matches
      (id,guild_id,challenger_id,opponent_id,winner_id,loser_id,theme,narration_json)
      VALUES ('archived',?,?,?,?,?,'underground','[]')`).run(guild,ids[0],ids[1],ids[0],ids[1]);
    sql.prepare("INSERT INTO challenges (id,guild_id,challenger_id,opponent_id) VALUES ('old',?,?,?)")
      .run(guild,ids[0],ids[1]);
  });
  const [a,b,original]=await Promise.all([
    getPlayer(db,ids[0]),getPlayer(db,ids[1]),db.prepare("SELECT * FROM challenges WHERE id='old'").first()
  ]);
  assert.equal(a.fighter_name,"Original fighter");
  assert.equal((await history(db,guild,a.discord_id))[0].id,"archived");
  assert.equal((await totals(db,guild,a.discord_id)).wins,1);
  const fight=await acceptLegacyFight(db,original,a,b);
  assert.equal(fight.mode,"automated");
  assert.equal(fight.state,"active");
  assert.equal((await acceptLegacyFight(db,original,a,b)).commitment,fight.commitment);
  assert.equal((await runAutomated(db,fight,a.discord_id)).state,"finished");
});

test("a manual concession awards the opponent and cancels the ability to lock",async()=>{
  const db=database(),[a,b]=await players(db);
  const pending=await challenge(db,a,b);
  const fight=await answerFight(db,pending,b.discord_id,true);
  assert.equal(await concedeFight(db,fight.id,guild,ids[2]),null);
  const end=await concedeFight(db,fight.id,guild,a.discord_id);
  assert.equal(end.reason,"forfeit");
  assert.equal(end.winner,b.discord_id);
  assert.equal(await lockMove(db,end,b.discord_id,1,"HIGH"),null);
});

test("cancelling an active tournament refunds escrow once and closes its matches",async()=>{
  const db=database(),[a,b]=await players(db);
  await claimStarter(db,a.discord_id);
  let event=await createEvent(db,{id:"cancelled",guild,owner:a.discord_id,name:"Doors",description:"Back room",
    sponsor:"Door Crew",mode:"automated",capacity:2,hours:24,third:false,theme:"street"});
  assert.equal(await setPrizes(db,event,a.discord_id,[{kind:"credits",amount:60,label:"credits"}],"prizes"),true);
  assert.equal(await changeEventState(db,event,a.discord_id,"open","open"),true);
  await enterEvent(db,event,a.discord_id);
  await enterEvent(db,event,b.discord_id);
  await changeEventState(db,event,a.discord_id,"close","close");
  event=await eventById(db,guild,event.id);
  await startEvent(db,event,a.discord_id,"start");
  event=await eventById(db,guild,event.id);
  await syncEvent(db,event);
  const [node]=await bracket(db,event.id);
  assert.equal((await fightById(db,node.fight_id,guild)).theme,"street");
  assert.equal(await cancelEvent(db,event,a.discord_id,"cancel"),true);
  assert.equal(await cancelEvent(db,event,a.discord_id,"cancel-duplicate"),false);
  assert.equal((await fightById(db,node.fight_id,guild)).state,"cancelled");
  assert.equal(await balance(db,a.discord_id),100);
  assert.equal((await totals(db,guild,a.discord_id)).earned,100);
});

test("fighters can be browsed, inspected and equipped through the mobile roster",async()=>{
  const db=database();
  const origin="https://preview.example.com";
  const component=(custom_id,values)=>dispatch({db,user:user(ids[0]),guild,assetOrigin:origin,
    i:{id:"112222222222222222",type:3,data:{custom_id,values}}});
  const browse=await component("nav:fighter");
  assert.equal(browse.data.embeds[0].title,"THE MONEYSHOT");
  assert.ok(browse.data.embeds[0].image);
  assert.equal(browse.data.components[0].components[0].options.length,21);
  assert.match((await component("roster:show",["slot-01"])).data.embeds[0].image.url,/\/the-moneyshot\/full\./);
  const dealer=await component("roster:show",["the-dealer"]);
  assert.equal(dealer.type,7);
  assert.equal(dealer.data.embeds[0].title,"THE DEALER");
  assert.match(dealer.data.embeds[0].description,/MED.*WHOLESALE PRICING/);
  assert.match(dealer.data.embeds[0].image.url,/^https:\/\/preview\.example\.com\/roster\/the-dealer\//);
  const details=await component("fighter-moves:the-dealer");
  assert.match(details.data.embeds[0].fields[1].value,/BAGGIE BRICK/);
  assert.equal((await component("choose:the-dealer")).data.embeds[0].title,"Join the Guest List");
  const equipped=await component("register-fighter:the-dealer");
  assert.equal(equipped.data.components[1].components[0].disabled,true);
  assert.equal((await getPlayer(db,ids[0])).character_id,"the-dealer");
});

test("every roster artwork reference points to a versioned local WebP",()=>{
  const illustrated=roster.filter(f=>f.assets.fullBody);
  assert.ok(illustrated.length>=20);
  for (const fighter of illustrated) {
    for (const key of ["portrait","fullBody"]) {
      const path=fighter.assets[key];
      assert.match(path,/^\/roster\/[a-z0-9-]+\/(full|portrait)\.[a-f0-9]{12}\.webp$/);
      const bytes=readFileSync(new URL(`../public${path}`,import.meta.url));
      assert.equal(bytes.toString("ascii",0,4),"RIFF");
      assert.equal(bytes.toString("ascii",8,12),"WEBP");
    }
  }
  const animated=roster.filter(f=>f.assets.animations?.idle?.kind==="webp");
  assert.ok(animated.length>=16);
  for (const fighter of animated) {
    const {src}=fighter.assets.animations.idle;
    assert.match(src,/^\/roster\/[a-z0-9-]+\/idle\.[a-f0-9]{12}\.webp$/);
    const bytes=readFileSync(new URL(`../public${src}`,import.meta.url));
    assert.equal(bytes.toString("ascii",8,12),"WEBP");
    assert.ok(bytes.includes("ANIM") && bytes.includes("ANMF"),`${fighter.name} should have an animated idle`);
  }
});

test("Telegram Web App data authenticates once and forged or stale data is rejected",async()=>{
  const {createHmac} = await import("node:crypto");
  const {checkTelegram} = await import("../src/miniapp/auth.js");
  const {miniApp} = await import("../src/miniapp/api.js");
  const db=database();
  const origin="https://arcade.example";
  const token="telegram-local-verification-fixture";
  const secret=createHmac("sha256","WebAppData").update(token).digest();
  function init(user,seconds=Math.floor(Date.now()/1000),query="signed") {
    const values=new URLSearchParams({user:JSON.stringify(user),auth_date:String(seconds),query_id:query});
    values.sort();
    const hash=createHmac("sha256",secret).update([...values].map(x=>x.join("=")).join("\n")).digest("hex");
    values.set("hash",hash);
    return values.toString();
  }
  const fresh=init({id:901,first_name:"Riot"});
  assert.equal((await checkTelegram(fresh,token)).subject,"901");
  await assert.rejects(checkTelegram(fresh.replace("Riot","Other"),token),{code:"telegram_invalid"});
  await assert.rejects(checkTelegram(init({id:901},1),token),{code:"telegram_expired"});
  const env={MINIAPP_PUBLIC_ORIGIN:origin,TELEGRAM_BOT_TOKEN:token,DB:{withSession:()=>db}};
  const call=(route,body,cookie,from=origin)=>miniApp(new Request(origin+"/api/miniapp"+route,{
    method:body ? "POST":"GET",headers:{origin:from,...(body?{"content-type":"application/json"}:{}),...(cookie?{cookie}:{})},
    body:body ? JSON.stringify(body):undefined
  }),env);
  assert.equal((await call("/auth/telegram",{initData:fresh},null,"https://elsewhere.example")).status,403);
  const response=await call("/auth/telegram",{initData:fresh});
  assert.equal(response.status,200);
  const cookie=response.headers.get("set-cookie").split(";")[0];
  assert.match(response.headers.get("set-cookie"),/HttpOnly.*Secure/);
  assert.equal((await call("/auth/telegram",{initData:fresh})).status,409);
  const session=await (await call("/session",null,cookie)).json();
  assert.equal(session.profile.name,"Riot");
  assert.match(session.profile.id,/^mini:/);
  assert.deepEqual(session.profile.linked,["telegram"]);
  const wrong=await call("/auth/telegram",{link:true,initData:init({id:902},undefined,"different")},cookie);
  assert.equal(wrong.status,409);
});

test("hybrid tournament persists automatic opening rounds and manual championship rounds",async()=>{
  const db=database();
  const entrants=await players(db,6);
  await register(db,{id:"extra-a",username:"Extra A"},"Extra A");
  await register(db,{id:"extra-b",username:"Extra B"},"Extra B");
  const people=[...entrants.map(p=>p.discord_id),"extra-a","extra-b"];
  const id="hybrid-rounds";
  let event=await createEvent(db,{id,guild,owner:people[0],name:"Hybrid",description:"Rules",sponsor:"Guest List",
    mode:"automated",hybrid:true,capacity:8,hours:24,third:true});
  assert.equal(await changeEventState(db,event,people[0],"open","hybrid-open"),true);
  event=await eventById(db,guild,id);
  for(const id of people) assert.ok(await enterEvent(db,event,id));
  assert.equal(await changeEventState(db,event,people[0],"close","hybrid-close"),true);
  assert.equal(await startEvent(db,await eventById(db,guild,id),people[0],"hybrid-start"),true);
  const phases=(await db.prepare(`SELECT b.round,m.mode,count(*) AS quantity FROM tournament_brackets b
    JOIN mini_tournament_round_modes m ON m.bracket_id=b.id WHERE b.tournament_id=? GROUP BY b.round,m.mode ORDER BY b.round`).bind(id).all()).results;
  assert.deepEqual(phases.map(x=>[x.round,x.mode,x.quantity]),[[1,"automated",4],[2,"manual",2],[3,"manual",2]]);
  await syncEvent(db,await eventById(db,guild,id));
  const matches=(await db.prepare("SELECT mode,count(*) AS quantity FROM fights WHERE guild_id=? GROUP BY mode").bind(guild).all()).results;
  assert.deepEqual(matches.map(x=>[x.mode,x.quantity]),[["automated",4]]);
});

test("verified Discord identities can resume an arcade match without creating a second combat record",async()=>{
  const {createMatch, arena, fightAction} = await import("../src/miniapp/arena.js");
  const db=database();
  const [discord,spectator]=await players(db);
  const telegram="mini:telegram-synthetic";
  await register(db,{id:telegram,username:"Arena fighter"},"Arena fighter");
  await db.prepare("INSERT INTO mini_identities VALUES ('discord',?,?,?)").bind(discord.discord_id,discord.discord_id,1).run();
  await db.prepare("INSERT INTO mini_identities VALUES ('telegram',?,?,?)").bind("123",telegram,1).run();
  const created=await createMatch(db,await getPlayer(db,telegram),{
    kind:"target",key:crypto.randomUUID(),mode:"manual",opponent:discord.discord_id
  });
  const component=(player,custom_id)=>dispatch({db,user:user(player),guild,operators:[],defer:()=>{},background:()=>{},
    i:{id:"112222222222222222",type:3,data:{custom_id}}});
  assert.match((await component(spectator.discord_id,`moves:${created.fight}:1`)).data.content,/unavailable/);
  assert.equal((await component(discord.discord_id,`answer:${created.fight}:yes`)).type,7);
  let fight=await fightById(db,created.fight,arena);
  const pending=await fightAction(db,fight,telegram,{action:"lock",round:1,move:"LOW"});
  assert.equal(pending.ownPick,"LOW");
  assert.equal(pending.rounds.length,0);
  await component(discord.discord_id,`lock:${created.fight}:1:HIGH`);
  fight=await fightById(db,created.fight,arena);
  assert.deepEqual([fight.hp_a,fight.hp_b,fight.round],[50,75,2]);
});

test("arcade queue respects blocks and preserves the queued fighter",async()=>{
  const {createMatch, arena}=await import("../src/miniapp/arena.js");
  const db=database(),[a,b]=await players(db);
  const queue=(p,fighter)=>createMatch(db,p,{kind:"queue",key:crypto.randomUUID(),mode:"manual",fighter});
  await db.prepare("INSERT INTO mini_blocks VALUES (?,?)").bind(a.discord_id,b.discord_id).run();
  assert.equal((await queue(a,"slot-02")).queued,true);
  assert.equal((await queue(b,"slot-06")).queued,true);
  await db.prepare("DELETE FROM mini_blocks WHERE owner=?").bind(a.discord_id).run();
  const matched=await queue(b,"slot-06");
  const f=await fightById(db,matched.fight,arena);
  assert.deepEqual([f.a_character,f.b_character],["slot-02","slot-06"]);
});

test("Generation II skin selection preserves a queue, invite, and historical fight appearance",async()=>{
  const {rosterFor}=await import("../src/game/characters.js");
  const {equipSkin,playerSkins}=await import("../src/game/players.js");
  const {arena,createMatch,claimInvite,snapshot}=await import("../src/miniapp/arena.js");
  const generation=rosterFor(true);
  assert.equal(generation.length,12);
  for(const fighter of generation) {
    assert.equal(fighter.skins.killer.rig,fighter.skins.default.rig);
    for(const skin of [fighter.skins.default,fighter.skins.killer]) {
      for(const path of [skin.portrait,skin.fullBody]) {
        assert.match(path,/^\/roster\/gen2\/[\w-]+\/[\w-]+\.[a-f0-9]{14}\.webp$/);
        assert.equal(readFileSync(new URL(`../public${path}`,import.meta.url)).toString("ascii",8,12),"WEBP");
      }
    }
  }

  const db=database();
  const [a,b]=await players(db);
  const playerA=()=>getPlayer(db,a.discord_id);
  const playerB=()=>getPlayer(db,b.discord_id);
  const sam="gen2-sam", kass="gen2-kass", key=()=>crypto.randomUUID();
  for(const id of [a.discord_id,b.discord_id]) {
    await db.prepare("INSERT INTO mini_identities VALUES ('discord',?,?,?)").bind(id,id,1).run();
  }
  assert.equal(await selectCharacter(db,a.discord_id,sam),null);
  assert.ok(await selectCharacter(db,a.discord_id,sam,true));
  assert.ok(await selectCharacter(db,b.discord_id,kass,true));
  assert.equal(await equipSkin(db,a.discord_id,sam,"not-a-skin",true),null);
  assert.equal(await equipSkin(db,a.discord_id,sam,"killer",false),null);

  const interaction=await dispatch({db,user:user(a.discord_id),guild,generationTwo:true,assetOrigin:"https://staging.example.com",
    i:{id:"112222222222222222",type:3,data:{custom_id:"skin:gen2-sam",values:["killer"]}}});
  assert.equal(interaction.type,7);
  assert.match(interaction.data.embeds[0].image.url,/killer-full/);
  assert.equal((await playerSkins(db,a.discord_id))[sam],"killer");
  const invite=(await createMatch(db,await playerA(),{kind:"open",mode:"automated",key:key()},true)).invite;
  await equipSkin(db,a.discord_id,sam,"default",true);
  await equipSkin(db,b.discord_id,kass,"killer",true);
  const claimed=await claimInvite(db,invite.code,await playerB(),true);
  let fight=await fightById(db,claimed.fight,arena);
  assert.deepEqual([fight.a_skin,fight.b_skin],["killer","killer"]);
  await equipSkin(db,b.discord_id,kass,"default",true);
  fight=await runAutomated(db,fight,a.discord_id);
  const replay=await snapshot(db,fight,a.discord_id);
  assert.deepEqual([replay.a.skin,replay.b.skin],["killer","killer"]);
  assert.equal(replay.state,"finished");

  await equipSkin(db,a.discord_id,sam,"killer",true);
  const queued=await createMatch(db,await playerA(),{kind:"queue",mode:"manual",key:key()},true);
  assert.equal(queued.queued,true);
  await equipSkin(db,a.discord_id,sam,"default",true);
  const paired=await createMatch(db,await playerB(),{kind:"queue",mode:"manual",key:key()},true);
  assert.deepEqual([(await fightById(db,paired.fight,arena)).a_skin,(await playerSkins(db,a.discord_id))[sam]],["killer","default"]);
  const old=await offerFight(db,{id:key(),guild,a:{...a,character_id:"slot-02"},b,mode:"manual",ranked:false,theme:"underground"});
  assert.deepEqual([old.a_skin,old.b_skin],["default","default"]);
  await selectCharacter(db,a.discord_id,"slot-02");
  await equipSkin(db,b.discord_id,kass,"killer",true);
  const discordQueue={guild,mode:"manual",theme:"underground",generationTwo:true};
  assert.equal(await joinQueue(db,{...discordQueue,id:key(),player:await playerA()}),null);
  const nativeMatch=await joinQueue(db,{...discordQueue,id:key(),player:await playerB()});
  assert.deepEqual([nativeMatch.a_character,nativeMatch.b_character,nativeMatch.b_skin],[sam,kass,"killer"]);
});
