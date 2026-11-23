import assert from "node:assert/strict";
import {createPrivateKey, sign} from "node:crypto";
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import art from "../assets/manifest.json" with { type: "json" };

const [endpoint,keyPath] = process.argv.slice(2);
if (!endpoint || !keyPath) throw new Error("Pass the preview endpoint and a temporary Ed25519 signing-key file.");
const key = createPrivateKey(readFileSync(keyPath));
const base = BigInt(Date.now()) << 22n;
const guild = String(base+1n), a=String(base+2n), b=String(base+3n), spectator=String(base+4n);
const channel_id=String(base+10n), publicMessage={id:String(base+11n),flags:0};
const privateMessage={id:String(base+12n),flags:64};
let sequence=100n;
let slowest=0;

async function send(type,user,data={},permissions="0",message) {
  const id=String(base+sequence++);
  const payload=JSON.stringify({type,id,guild_id:guild,channel_id,message,data,member:{user:{id:user,username:`guest-${user.slice(-4)}`},permissions}});
  const timestamp=String(Math.floor(Date.now()/1000));
  const signature=sign(null,Buffer.from(timestamp+payload),key).toString("hex");
  const start=performance.now();
  const response=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json",
    "x-signature-ed25519":signature,"x-signature-timestamp":timestamp},body:payload,signal:AbortSignal.timeout(10000)});
  slowest=Math.max(slowest,performance.now()-start);
  assert.equal(response.status,200,await response.clone().text());
  const json=await response.json();
  assert.ok(!/could not be confirmed|settings is invalid/.test(json.data?.content ?? ""),JSON.stringify(json));
  assert.ok((json.data?.content?.length ?? 0)<=2000);
  assert.ok((json.data?.embeds?.reduce((sum,e)=>sum+(e.title?.length ?? 0)+(e.description?.length ?? 0)+(e.footer?.text?.length ?? 0),0) ?? 0)<=6000);
  assert.ok((json.data?.components?.length ?? 0)<=5);
  for (const row of json.data?.components ?? []) {
    assert.ok(row.components.length<=5);
    for (const c of row.components) {
      assert.ok((c.custom_id?.length ?? 0)<=100);
      assert.ok((c.options?.length ?? 0)<=25);
    }
  }
  return {id,...json};
}

const opt=(name,value)=>({name,value});
const command=(user,name,options=[],permissions="0")=>send(2,user,{name,options},permissions);
const press=(user,custom_id,values,message)=>send(3,user,{custom_id,values},"0",message);
const organizer=(action,...options)=>command(a,"giveaway",[{name:action,options}],"32");
const view=x=>x.data.embeds[0].description;

const health=await fetch(endpoint);
assert.equal(health.status,200);
assert.match(await health.text(),/GUEST ŁIST/);
const image=await fetch(new URL(art.characters["the-dealer"].fullBody,endpoint));
assert.equal(image.status,200);
assert.match(image.headers.get("content-type"),/^image\/webp/);
assert.match(image.headers.get("cache-control"),/immutable/);
assert.equal(Buffer.from(await image.arrayBuffer()).toString("ascii",8,12),"WEBP");
assert.equal((await fetch(new URL("/roster/missing.webp",endpoint))).status,404);
assert.equal((await fetch(endpoint,{method:"POST",body:"{}"})).status,401);
assert.equal((await send(1,a)).type,1);
assert.equal((await command(a,"guestlist")).data.components.length,3);
const roster=await press(a,"nav:fighter");
assert.equal(roster.data.components[0].components[0].options.length,21);
assert.match(view(await press(a,"roster:show",["the-dealer"])),/WHOLESALE PRICING/);
await command(a,"register");
await command(b,"register");
await press(a,"choose:slot-10");
assert.match(view(await command(a,"profile")),/THE PRETTY BOY/);

for (const user of [a,b]) await press(user,"starter:now");
await press(a,"purchase:backroom-regular");
await press(a,"equip:select",["backroom-regular"]);
assert.match(view(await command(a,"profile")),/Backroom Regular/);

const challenge=await command(a,"challenge",[opt("opponent",b),opt("mode","manual"),opt("wager",20)]);
const manual=challenge.id;
assert.match(view(challenge),/20 credits/);
const lineup=await press(spectator,`matchup:${manual}`);
assert.deepEqual(lineup.data.embeds.map(e=>e.title),["THE PRETTY BOY","THE MONEYSHOT"]);
assert.equal((await press(b,`answer:${manual}:yes`,undefined,publicMessage)).type,7);
for (let round=1;round<=2;round++) {
  assert.equal((await press(a,`moves:${manual}:${round}`,undefined,publicMessage)).data.flags,64);
  await press(a,`lock:${manual}:${round}:HIGH`,undefined,privateMessage);
  if (round===1) assert.doesNotMatch(view(await command(spectator,"match",[opt("id",manual)])),/HIGH/);
  const last=await press(b,`lock:${manual}:${round}:LOW`,undefined,privateMessage);
  assert.match(view(last),round===2 ? /Knockout/ : /HIGH \/ LOW/);
}
assert.match(view(await command(a,"profile")),/95 credits/);

const auto=await command(a,"challenge",[opt("opponent",b),opt("mode","automated"),opt("friendly",true)]);
assert.match(view(auto),/Seed commitment/);
await press(b,`answer:${auto.id}:yes`);
assert.match((await press(spectator,`proof:${auto.id}`)).data.content,/sealed/);
await press(a,`auto:${auto.id}`);
assert.match(view(await press(spectator,`proof:${auto.id}`)),/replay correctly/);

const giveaway=await organizer("create",opt("name","Preview cup"),opt("description","Synthetic smoke test"),
  opt("sponsor","Preview crew"),opt("mode","manual"),opt("limit",2));
await organizer("prizes",opt("id",giveaway.id),opt("credits",10));
await organizer("open",opt("id",giveaway.id));
for (const user of [a,b]) assert.match((await press(user,`enter:${giveaway.id}`)).data.content,/entered/);
await organizer("close",opt("id",giveaway.id));
await organizer("start",opt("id",giveaway.id));
const fight=`${giveaway.id}-1-0-1`;
for (let attempt=0;attempt<15;attempt++) {
  const detail=await command(a,"match",[opt("id",fight)]);
  if (detail.data.embeds) break;
  await new Promise(resolve=>setTimeout(resolve,300));
}
assert.match(view(await command(a,"match",[opt("id",fight)])),/Exchange 1/);
for (let round=1;round<=2;round++) {
  await press(a,`lock:${fight}:${round}:HIGH`);
  await press(b,`lock:${fight}:${round}:LOW`);
}
for (let attempt=0;attempt<15;attempt++) {
  const detail=await press(b,`event:${giveaway.id}`);
  if (/finished/.test(view(detail))) break;
  await new Promise(resolve=>setTimeout(resolve,300));
}
assert.match(view(await press(b,`event:${giveaway.id}`)),/finished/);
await organizer("payout",opt("id",giveaway.id),opt("place",1));
assert.match(view(await press(b,`event:${giveaway.id}`)),/approved/);
assert.match(view(await command(a,"profile")),/95 credits/);
console.log(`Signed Worker smoke passed for menu, roster art, registration, fighter selection, shop, wagered manual match, automated proof, and a giveaway through payout. Peak response ${Math.round(slowest)} ms.`);
