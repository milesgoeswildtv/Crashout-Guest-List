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
  assert.equal(browse.data.embeds[0].title,"THE BABYDOLL");
  assert.ok(browse.data.embeds[0].image);
  assert.equal(browse.data.components[0].components[0].options.length,21);
  assert.equal((await component("roster:show",["slot-01"])).data.embeds[0].image,undefined);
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
  assert.ok(illustrated.length>=18);
  for (const fighter of illustrated) {
    for (const key of ["portrait","fullBody"]) {
      const path=fighter.assets[key];
      assert.match(path,/^\/roster\/[a-z0-9-]+\/(full|portrait)\.[a-f0-9]{12}\.webp$/);
      const bytes=readFileSync(new URL(`../public${path}`,import.meta.url));
      assert.equal(bytes.toString("ascii",0,4),"RIFF");
      assert.equal(bytes.toString("ascii",8,12),"WEBP");
    }
  }
});
