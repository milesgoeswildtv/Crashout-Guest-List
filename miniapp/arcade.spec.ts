import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Fighter } from "./types";

async function enter(page:Page,player=1) {
  await page.goto("/arcade/index.html");
  await page.getByRole("button",{name:"START",exact:true}).click();
  await page.getByRole("button",{name:`Local player ${player===1?"one":"two"}`}).click();
  await expect(page.getByRole("heading",{name:/WELCOME TO/})).toBeVisible();
}

async function withTestAttacks(page:Page) {
  await page.route("**/api/miniapp/roster",async route=>{
    const response=await route.fetch();
    const data:{fighters:Fighter[]}=await response.json();
    for (const fighter of data.fighters) {
      const idle=fighter.animation?.idle;
      // Reuse a loaded asset to exercise playback before attack artwork is delivered.
      if (idle?.kind==="webp") fighter.animation={...fighter.animation,
        HIGH:{...idle,durationMs:1500},LOW:{...idle,durationMs:1500}};
    }
    await route.fulfill({response,json:data});
  });
}

test("responsive intro, roster, equipment and real bot exchanges",async({page},info)=>{
  const capture=process.env.MINIAPP_SCREENSHOTS;
  if (capture) mkdirSync(capture,{recursive:true});
  await withTestAttacks(page);
  await page.goto("/arcade/index.html");
  await expect(page.getByRole("heading",{name:/CRASHØUT GUEST ŁIST/})).toBeVisible();
  if(capture) await page.screenshot({path:join(capture,`${info.project.name}-entry.png`),fullPage:true,animations:"disabled"});
  await page.getByRole("button",{name:"START",exact:true}).click();
  await expect(page.getByRole("button",{name:/Continue with CRASHØUT Network/i})).toBeDisabled();
  await page.getByRole("button",{name:"Local player one"}).click();
  await expect(page.getByRole("heading",{name:/WELCOME TO/})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(capture) await page.screenshot({path:join(capture,`${info.project.name}-lobby.png`),fullPage:true,animations:"disabled"});
  await page.getByRole("button",{name:/GUEST ŁIST Browse/}).click();
  await page.getByRole("textbox",{name:"Find a fighter"}).fill("reroxy");
  await page.getByRole("button",{name:/THE REROXY/}).click();
  await expect(page.getByText("THE RIOT BOARD",{exact:true})).toBeVisible();
  const dossier=page.locator(".dossier-art");
  await expect(dossier.locator('[data-animation="idle"]')).toBeVisible();
  if(capture) await page.screenshot({path:join(capture,`${info.project.name}-idle-dossier.png`),fullPage:true});
  await page.getByRole("button",{name:/^HIGH WHO'S A GOOD BITCH/}).click();
  await expect(dossier.locator('[data-animation="HIGH"]')).toBeVisible();
  await expect(dossier.locator('[data-animation="idle"]')).toBeVisible();
  await page.getByRole("button",{name:/^MED /}).click();
  await expect(page.getByRole("status")).toContainText("Move animation pending.");
  await expect(dossier.locator('[data-animation="idle"]')).toBeVisible();
  if(await page.getByRole("button",{name:"Choose fighter",exact:true}).count()) {
    await page.getByRole("button",{name:"Choose fighter",exact:true}).click();
  }
  await expect(page.getByRole("button",{name:"Equipped",exact:true})).toBeDisabled();
  await page.getByRole("button",{name:/Return to lobby/}).click();
  await page.getByRole("button",{name:/CREATE MATCH/}).click();
  await page.getByRole("button",{name:"Bot practice",exact:true}).click();
  await page.getByLabel("Bot guest").selectOption("the-baddie");
  await page.getByRole("button",{name:"Preview match"}).click();
  await page.getByRole("button",{name:"Start practice"}).click();
  await expect(page.getByRole("heading",{name:"GUEST VS GUEST"})).toBeVisible();
  const idle=page.locator('.stage [data-animation="idle"]:visible');
  await expect(idle).toHaveCount(2);
  if(capture) await page.screenshot({path:join(capture,`${info.project.name}-versus.png`),fullPage:true});
  await expect(page.getByRole("heading",{name:"THE ARENA",exact:true})).toBeVisible();
  await expect(idle).toHaveCount(2);
  if(capture) await page.screenshot({path:join(capture,`${info.project.name}-arena.png`),fullPage:true,animations:"disabled"});
  await page.getByRole("button",{name:/^HIGH /}).click();
  await expect(page.locator(".narration")).toContainText("WHO'S A GOOD BITCH?",{timeout:10000});
});

test("two players claim an open invite and unlock only their own picks",async({page,browser,baseURL})=>{
  await withTestAttacks(page);
  await enter(page);
  const second=await browser.newContext({baseURL});
  try {
    const other=await second.newPage();
    await withTestAttacks(other);
    await enter(other,2);
    for (const [participant,name] of [[page,"THE REROXY"],[other,"THE BADDIE"]] as const) {
      await participant.getByRole("button",{name:/GUEST ŁIST Browse/}).click();
      await participant.getByRole("button",{name:new RegExp(name)}).click();
      const choose=participant.getByRole("button",{name:"Choose fighter",exact:true});
      if (await choose.count()) await choose.click();
      await expect(participant.getByRole("button",{name:"Equipped",exact:true})).toBeDisabled();
      await participant.getByRole("button",{name:/Return to lobby/}).click();
    }
    await page.getByRole("button",{name:/CREATE MATCH/}).click();
    await page.getByRole("button",{name:"Invite code",exact:true}).click();
    await page.getByRole("button",{name:"Preview match"}).click();
    await page.getByRole("button",{name:"Create challenge"}).click();
    const code=await page.locator(".invite-code strong").innerText();
    await other.getByRole("button",{name:/JOIN MATCH/}).click();
    await other.getByLabel("Enter invite code").fill(code);
    await other.getByRole("button",{name:"Look up invite"}).click();
    await other.getByRole("button",{name:"Accept",exact:true}).click();
    await expect(other.getByRole("heading",{name:"THE ARENA",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"View active matches"}).click();
    await page.getByRole("button",{name:/Ringside Riot.*active/i}).first().click();
    await page.getByRole("button",{name:/^HIGH /}).click();
    await expect(page.getByRole("heading",{name:"HIGH locked"})).toBeVisible();
    await expect(other.getByRole("heading",{name:"Choose your move"})).toBeVisible();
    for (const participant of [page,other]) {
      await expect(participant.locator('.stage [data-animation="idle"]:visible')).toHaveCount(2);
      await expect(participant.locator('.stage [data-animation="HIGH"]')).toHaveCount(0);
    }
    await other.getByRole("button",{name:/^LOW /}).click();
    await Promise.all([page,other].map(async participant=>{
      await expect(participant.locator('.stage .left [data-animation="HIGH"]')).toBeVisible();
      await expect(participant.locator('.stage .right [data-animation="LOW"]')).toBeVisible();
      await expect(participant.locator('.stage [data-animation="idle"]:visible')).toHaveCount(2);
    }));
    await expect(other.getByText(/HIGH 50 DMG/)).toBeVisible();
    await expect(page.getByText(/HIGH 50 DMG/)).toBeVisible();
    await expect(page.getByLabel("Samoxic health")).toHaveAttribute("value","75");
    await expect(page.getByLabel("Ringside Riot health")).toHaveAttribute("value","50");
  } finally {await second.close();}
});

test("open invite allows only one simultaneous claim",async({playwright,baseURL})=>{
  const contexts=await Promise.all(Array.from({length:3},()=>playwright.request.newContext({
    baseURL,extraHTTPHeaders:{origin:baseURL!}
  })));
  try {
    const [host,one,two]=contexts;
    for(const [i,player] of ["player-one","player-two","player-three"].entries()) {
      expect((await contexts[i].post("/api/miniapp/auth/development",{data:{player}})).ok()).toBe(true);
    }
    const created=await (await host.post("/api/miniapp/matches",{data:{kind:"open",mode:"automated",key:crypto.randomUUID()}})).json();
    const code=created.invite.code;
    const attempts=await Promise.all([one,two].map(c=>c.post("/api/miniapp/invites/claim",{data:{code}})));
    const statuses=attempts.map(r=>r.status());
    expect(statuses.toSorted()).toEqual([200,404]);
    const winner=statuses[0]===200?one:two;
    const fight=(await attempts.find(r=>r.ok())!.json()).fight;
    const replay=await winner.post("/api/miniapp/invites/claim",{data:{code}});
    expect((await replay.json()).fight).toBe(fight);
    const run=await host.post(`/api/miniapp/matches/${fight}`,{data:{action:"run"}});
    expect((await run.json()).state).toBe("finished");
    const proof=await host.get(`/api/miniapp/matches/${fight}/proof`);
    expect((await proof.json()).verified).toBe(true);
  } finally {await Promise.all(contexts.map(c=>c.dispose()));}
});

test("sponsored event controls enforce privileges and expose the hybrid final",async({playwright,baseURL})=>{
  const host=await playwright.request.newContext({baseURL,extraHTTPHeaders:{origin:baseURL!}});
  const entrant=await playwright.request.newContext({baseURL,extraHTTPHeaders:{origin:baseURL!}});
  try {
    await host.post("/api/miniapp/auth/development",{data:{player:"player-one"}});
    await entrant.post("/api/miniapp/auth/development",{data:{player:"player-two"}});
    const data={key:crypto.randomUUID(),name:"Hybrid house cup",description:"Private knockout",mode:"hybrid",
      capacity:2,hours:1,public:false,exempt:true};
    expect((await entrant.post("/api/miniapp/tournaments",{data})).status()).toBe(403);
    const response=await host.post("/api/miniapp/tournaments",{data});
    expect(response.status(),await await response.text()).toBe(200);
    const event=await response.json();
    const endpoint=`/api/miniapp/tournaments/${event.id}`;
    expect((await entrant.get(endpoint)).status()).toBe(404);
    const command=(action:string)=>host.post(endpoint,{data:{action,key:crypto.randomUUID()}});
    expect((await command("open")).ok()).toBe(true);
    const access=await entrant.post("/api/miniapp/tournaments/code",{data:{code:event.code}});
    expect(access.ok()).toBe(true);
    expect((await entrant.post(endpoint,{data:{action:"join"}})).ok()).toBe(true);
    expect((await command("join")).ok()).toBe(true);
    expect((await command("close")).ok()).toBe(true);
    const started=await command("start");
    expect(started.ok()).toBe(true);
    const final=(await started.json()).bracket[0];
    expect(final.mode).toBe("manual");
    const blocked=await entrant.post("/api/miniapp/matches",{data:{kind:"queue",mode:"manual",key:crypto.randomUUID(),wager:50}});
    expect((await blocked.json()).error).toBe("wager_disabled");
  } finally {await Promise.all([host.dispose(),entrant.dispose()]);}
});

test("Generation II equips a skin and preserves it across the four animation slots and a fight",async({page},info)=>{
  test.skip(process.env.MINIAPP_TEST_GENERATION_II!=="1","Run against the isolated Generation II roster.");
  const runtime=await page.request.get("/api/miniapp/roster");
  const {fighters}:{fighters:Fighter[]}=await runtime.json();
  const active=fighters.filter(fighter=>fighter.selectable);
  expect(active).toHaveLength(12);
  for(const fighter of active) expect(Object.keys(fighter.skins)).toEqual(expect.arrayContaining(["default","killer"]));

  await page.route("**/api/miniapp/roster",async route=>{
    const response=await route.fetch();
    const data:{fighters:Fighter[]}=await response.json();
    const legacy=data.fighters.find(f=>f.id==="the-baddie")?.animation?.idle;
    const killer=data.fighters.find(f=>f.id==="gen2-sam")?.skins.killer;
    if(!legacy || legacy.kind!=="webp" || !killer) throw new Error("Missing test artwork");
    // Inject a visual fixture in the test browser. Production media is never substituted.
    const source=(category:string)=>({...legacy,src:legacy.src+"?skin-fixture="+category,durationMs:850});
    killer.animation={idle:source("idle"),HIGH:source("HIGH"),MID:source("MID"),LOW:source("LOW")};
    await route.fulfill({response,json:data});
  });
  await enter(page);
  await page.getByRole("button",{name:/GUEST ŁIST Browse/}).click();
  await page.getByRole("textbox",{name:"Find a fighter"}).fill("Sam");
  await page.getByRole("button",{name:"Sam",exact:true}).click();
  const art=page.locator(".dossier-art");
  await expect(art.locator("img")).toHaveAttribute("src",/default-full/);
  await page.getByRole("button",{name:"Killer",exact:true}).click();
  await expect(art).toHaveAttribute("data-skin","killer");
  await expect(art.locator('[data-animation="idle"]')).toHaveAttribute("src",/skin-fixture=idle/);
  for (const [label,slot] of [["HIGH","HIGH"],["MED","MID"],["LOW","LOW"]]) {
    await page.getByRole("button",{name:new RegExp("^"+label+" ")}).click();
    await expect(art.locator(`[data-animation="${slot}"]`)).toHaveAttribute("src",new RegExp("skin-fixture="+slot));
    await expect(art.locator('[data-animation="idle"]')).toBeVisible();
  }
  await page.getByRole("button",{name:"Equip Killer",exact:true}).click();
  await expect(page.getByRole("button",{name:"Killer equipped",exact:true})).toBeDisabled();
  const choose=page.getByRole("button",{name:"Choose fighter",exact:true});
  if (await choose.count()) await choose.click();
  await expect(page.getByRole("button",{name:"Equipped",exact:true})).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("heading",{name:/WELCOME TO/})).toBeVisible();
  const state=await (await page.request.get("/api/miniapp/session")).json();
  expect(state.profile.skins["gen2-sam"]).toBe("killer");
  await page.getByRole("button",{name:/CREATE MATCH/}).click();
  await page.getByRole("button",{name:"Bot practice",exact:true}).click();
  await page.getByLabel("Bot guest").selectOption("gen2-kass");
  await page.getByRole("button",{name:"Preview match"}).click();
  await page.getByRole("button",{name:"Start practice"}).click();
  await expect(page.getByRole("heading",{name:"GUEST VS GUEST"})).toBeVisible();
  const left=page.locator(".stage-fighter.left");
  await expect(left).toHaveAttribute("data-skin","killer");
  const reset=await page.request.post("/api/miniapp/skin",{headers:{origin:new URL(page.url()).origin},data:{fighter:"gen2-sam",skin:"default"}});
  expect(reset.ok()).toBe(true);
  await expect(page.locator(".stage-fighter.right")).toHaveAttribute("data-skin","default");
  await page.getByRole("button",{name:/^LOW /}).click();
  await expect(left.locator('[data-animation="LOW"]')).toHaveAttribute("src",/skin-fixture=LOW/);
  await expect(left.locator('[data-animation="idle"]')).toBeVisible();
  await expect(left).toHaveAttribute("data-skin","killer");
  if(process.env.MINIAPP_SCREENSHOTS) {
    mkdirSync(process.env.MINIAPP_SCREENSHOTS,{recursive:true});
    await page.unroute("**/api/miniapp/roster");
    await page.goto("/arcade/index.html");
    await expect(page.getByRole("heading",{name:/WELCOME TO/})).toBeVisible();
    await page.getByRole("button",{name:/GUEST ŁIST Browse/}).click();
    await page.getByRole("textbox",{name:"Find a fighter"}).fill("Sam");
    await page.getByRole("button",{name:/^Sam/}).click();
    await page.getByRole("button",{name:"Killer",exact:true}).click();
    await expect(page.locator(".dossier-art img")).toHaveAttribute("src",/killer-full/);
    await page.screenshot({path:join(process.env.MINIAPP_SCREENSHOTS,`${info.project.name}-killer-picker.png`),fullPage:true});
  }
});

test("armory interruption clears the previous equipment frame and restores idle",async({page})=>{
  test.skip(process.env.MINIAPP_TEST_GENERATION_II!=="1");
  const image="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><path fill="magenta" d="M0 0h2v2H0z"/></svg>');
  const pose={frame:0,sockets:{command:[.5,.5,0,1]},pieces:[{role:"companion",socket:"command",local:[0,0,0,1],width:.2,height:.2}]};
  const idle=[{...pose,pieces:[]}],attack=[pose,{...pose,frame:23,pieces:[]}];
  const clips={idle,HIGH:attack,MID:attack,LOW:attack};
  await page.route("**/api/miniapp/armory?rig=gen2-wescoastin",r=>r.fulfill({json:{weapon:{id:"dev_tags",name:"Development-only tags",manifest:{images:{companion:image},tracks:{default:clips,killer:clips}}}}}));
  await enter(page);
  await page.getByRole("button",{name:/GUEST ŁIST Browse/}).click();
  await page.getByRole("textbox",{name:"Find a fighter"}).fill("Wescoastin");
  await page.getByRole("button",{name:"Wescoastin",exact:true}).click();
  const art=page.locator(".dossier-art");
  const pixel=()=>art.locator("canvas:visible").evaluate((node:HTMLCanvasElement)=>{
    const p=node.getContext("2d")!.getImageData(Math.floor(node.width/2),Math.floor(node.height/2),1,1).data;
    return Array.from(p.slice(0,3)).join(",");
  });
  await page.getByRole("button",{name:/^HIGH /}).click();
  await expect.poll(pixel).toBe("255,0,255");
  await page.getByRole("button",{name:/^LOW /}).click();
  await expect(art.locator('[data-animation="HIGH"]')).toHaveCount(0);
  await expect(art.locator('canvas[data-animation="idle"]')).toBeVisible();
  await expect.poll(pixel).not.toBe("255,0,255");
  await expect(art.locator("canvas")).toHaveCount(1);
});
