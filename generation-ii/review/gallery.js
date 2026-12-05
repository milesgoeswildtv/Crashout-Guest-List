const get = selector => document.querySelector(selector);
const roster = JSON.parse(get("#rosterData").textContent);
const labels = {pending:"Pending","revision-required":"Revision required",approved:"Approved",rejected:"Rejected"};
const sourceLabels = {standard:"Standard",killer:"Killer",equipment:"Equipment",graphic:"Dossier"};
const terms = {
  apparentAge:"Apparent age",face:"Facial identity",hair:"Hair",bodyType:"Body type",clothing:"Clothing",
  accessories:"Accessories",tattoosAndPiercings:"Tattoos and piercings",personality:"Personality"
};
const storageKey = "crashout.gen2.gate-a.reviews.v1";
const zoom = get("#zoom");
const allRevisions = fighter => [...fighter.revisions,...Object.values(fighter.skinRevisions ?? {}).flatMap(skin=>skin.revisions)];
let selected = roster.fighters[0];
let revision = selected.revisions.at(-1) ?? null;
let sourceRole = "standard";
let showGrid = true;
let zoomSize = null;
let saved = [];

function say(message) {
  const notice = get("#message");
  notice.hidden = !message;
  notice.textContent = message;
}

function node(tag, value, cls) {
  const element = document.createElement(tag);
  if (value != null) element.textContent = value;
  if (cls) element.className = cls;
  return element;
}

function eligible(candidate) {
  return candidate && !candidate.approvalBlock && Object.values(candidate.checks).every(Boolean);
}

function safeLog(events) {
  if (!Array.isArray(events) || events.length > 4000) throw Error("Expected a valid review history.");
  const ids = new Set();
  return events.map(event => {
    if (!event || !Object.hasOwn(labels, event.status) || typeof event.id !== "string" ||
        event.id.length < 1 || event.id.length > 100 || typeof event.note !== "string" ||
        event.note.length > 4000 || typeof event.at !== "string" || !Number.isFinite(Date.parse(event.at))) {
      throw Error("An entry has invalid review data.");
    }
    const fighter = roster.fighters.find(item => item.id === event.fighter);
    const candidate = fighter && allRevisions(fighter).find(item => item.id === event.revision);
    if (!fighter || (event.revision !== null && (!candidate || candidate.sha256 !== event.hash)) ||
        (event.status === "approved" && !eligible(candidate)) || ids.has(event.id)) {
      throw Error("Review history contains an unknown or changed artwork revision.");
    }
    ids.add(event.id);
    return {
      id:event.id, at:event.at, fighter:event.fighter, revision:event.revision, hash:event.hash,
      status:event.status, note:event.note
    };
  }).sort((a,b) => Date.parse(a.at) - Date.parse(b.at));
}

try {
  saved = safeLog(JSON.parse(localStorage.getItem(storageKey) ?? "[]"));
} catch {
  say("Saved review history could not be read. You can import a review file.");
}

function persist(history) {
  saved = safeLog(history);
  try {
    localStorage.setItem(storageKey, JSON.stringify(saved));
    say("Review saved in this browser.");
  } catch {
    say("Review saved for this session. Export it to keep your notes.");
  }
}

function historyFor(fighter, candidate) {
  return saved.filter(event => event.fighter === fighter.id && event.revision === (candidate?.id ?? null));
}

function statusOf(fighter, candidate) {
  return historyFor(fighter, candidate).at(-1)?.status ?? candidate?.status ?? "pending";
}

function updateRoster() {
  const q = get("#search").value.trim().toLocaleLowerCase();
  const results = roster.fighters.filter(fighter => (fighter.name+" "+fighter.archetype).toLocaleLowerCase().includes(q));
  const list = get("#roster");
  list.replaceChildren();
  get("#count").textContent = results.length === roster.fighters.length
    ? roster.fighters.length+" fighters" : results.length+" of "+roster.fighters.length;
  for (const fighter of results) {
    const button = node("button");
    button.type = "button";
    button.value = fighter.id;
    button.setAttribute("aria-current", String(selected.id === fighter.id));
    button.append(node("span", fighter.name), node("small", labels[statusOf(fighter,fighter.revisions.at(-1))]));
    button.addEventListener("click", () => {
      selected = fighter;
      revision = fighter.revisions.at(-1) ?? null;
      sourceRole = "standard";
      updateRoster();
      renderDetail();
      list.querySelector("[aria-current=true]")?.focus({preventScroll:true});
    });
    list.append(button);
  }
  if (results.length === 0) list.append(node("p", "No fighters match."));
}

function addField(list, term, value) {
  list.append(node("dt", term), node("dd", Array.isArray(value)
    ? value.length ? value.join(" ") : "None recorded." : value ?? "Unconfirmed."));
}

function openZoom(asset, title) {
  get("#zoomTitle").textContent = title;
  const img = get("#zoomImg");
  zoomSize = null;
  img.removeAttribute("style");
  img.src = asset.preview;
  img.alt = title;
  get("#zoomScale").value = "100";
  zoom.showModal();
  get("#zoomBody").scrollTo(0,0);
}

function artwork(view, asset, title) {
  view.replaceChildren();
  if (!asset) {
    view.append(node("p", title));
    return;
  }
  const button = node("button");
  button.type = "button";
  button.setAttribute("aria-label", "Zoom "+title);
  const img = node("img");
  img.src = asset.preview;
  img.alt = title;
  button.append(img);
  button.addEventListener("click", () => openZoom(asset,title));
  view.append(button);
}

function showSources(lookup) {
  const source = selected.references[sourceRole];
  const link = lookup(".source-link");
  link.hidden = !source;
  if (source) link.href = source.original;
  artwork(lookup(".source-art"),source,source ? selected.name+" "+sourceLabels[sourceRole].toLowerCase()+" reference"
    : "No standalone dossier graphic was supplied.");
  for (const button of lookup(".sources").children) {
    button.setAttribute("aria-pressed", String(button.value === sourceRole));
  }
}

function showFindings(section) {
  if (!revision) {
    section.append(node("p","Technical and artistic checks are pending the first artwork revision."));
    return;
  }
  section.append(node("p",revision.canvasSize.join(" × ")+" master canvas · "+revision.transparentPct+"% transparent pixels"));
  section.append(node("p","Native artwork · "+revision.nativeResolution));
  if (revision.approvalBlock) section.append(node("p",revision.approvalBlock,"approval-block"));
  const checks = node("ul");
  for (const [check, passed] of Object.entries(revision.checks)) {
    checks.append(node("li",(passed ? "Pass · " : "Review · ")+check));
  }
  section.append(checks);
  const notes = node("ul");
  for (const note of revision.notes) notes.append(node("li",note));
  section.append(notes);
  if (revision.artisticChecks?.length) {
    const details = node("details");
    const criteria = node("dl");
    for (const check of revision.artisticChecks) addField(criteria,check.criterion,check.finding);
    details.append(node("summary","Artistic checks · "+revision.artisticChecks.length),criteria);
    section.append(details);
  }
}

function renderDetail() {
  const frame = get("#sheet").content.cloneNode(true);
  const query = selector => frame.querySelector(selector);
  query(".archetype").textContent = selected.archetype;
  query(".name").textContent = selected.name;
  query(".status").textContent = labels[statusOf(selected,revision)];
  const sources = query(".sources");
  for (const [key,label] of Object.entries(sourceLabels)) {
    const button = node("button",label);
    button.value = key;
    button.type = "button";
    button.addEventListener("click", () => {
      sourceRole = key;
      showSources(selector => get("#detail "+selector));
    });
    sources.append(button);
  }
  showSources(query);

  const revisions = query(".revision select");
  const options=allRevisions(selected);
  revisions.hidden = options.length === 0;
  for (const item of options) {
    const option = node("option",(item.skinLabel ?? "Default")+" · "+item.id);
    option.value = item.id;
    revisions.append(option);
  }
  revisions.value = revision?.id ?? "";
  revisions.addEventListener("change",() => {
    revision = options.find(item => item.id === revisions.value);
    if (sourceRole==="standard" || sourceRole==="killer") sourceRole=revision?.skinId==="killer" ? "killer" : "standard";
    renderDetail();
    get(".revision select").focus();
  });
  const master = query(".master-art");
  master.classList.toggle("checker",showGrid);
  artwork(master,revision,revision ? selected.name+" master "+revision.id : "Awaiting a Gate A artwork candidate.");
  const toggle = query(".toggle");
  toggle.disabled = !revision;
  toggle.setAttribute("aria-pressed",String(showGrid));
  toggle.addEventListener("click", () => {
    showGrid = !showGrid;
    toggle.setAttribute("aria-pressed",String(showGrid));
    master.classList.toggle("checker",showGrid);
  });

  const eq = selected.equipment;
  const scales = query(".equipment dl");
  addField(scales,"Original game piece",eq.sourcePiece);
  addField(scales,"Guest Łist equipment",eq.guestListEquipment);
  addField(scales,"Physical dimensions",eq.physicalDimensions);
  addField(scales,"Basis",eq.dimensionBasis);

  const manifest = query(".manifest dl");
  for (const [key,label] of Object.entries(terms)) addField(manifest,label,selected.identity[key]);
  addField(manifest,"Standard appearance",selected.standardAppearance);
  addField(manifest,"Killer variation",selected.killerAppearance);
  addField(manifest,"Authorized exceptions",selected.authorizedExceptions);
  addField(manifest,"Creative reconstruction",selected.creativeReconstruction);
  addField(manifest,"Open source questions",selected.openSourceQuestions);
  showFindings(query(".findings div"));

  const form = query("form");
  if (revision?.approvalBlock) form.before(node("p",revision.approvalBlock,"approval-block"));
  const select = form.elements.status;
  for (const [value,label] of Object.entries(labels)) {
    const option = node("option",label);
    option.value = value;
    option.disabled = value === "approved" && !eligible(revision);
    select.append(option);
  }
  select.value = statusOf(selected,revision);
  form.addEventListener("submit", event => {
    event.preventDefault();
    try {
      persist([...saved,{
        id:crypto.randomUUID(), at:new Date().toISOString(),fighter:selected.id,
        revision:revision?.id ?? null,hash:revision?.sha256 ?? null,
        status:select.value,note:form.elements.note.value.trim().slice(0,4000)
      }]);
      updateRoster();
      renderDetail();
      get(".approval h3").tabIndex = -1;
      get(".approval h3").focus({preventScroll:true});
    } catch (error) {
      say(error.message);
    }
  });
  const history = query(".history");
  const existing = historyFor(selected,revision);
  if (!existing.length) history.append(node("li","No review decisions recorded."));
  for (const event of existing.toReversed()) {
    const item = node("li");
    const time = node("time",new Date(event.at).toLocaleString());
    time.dateTime = event.at;
    item.append(node("b",labels[event.status]),node("span"," · "),time);
    if (event.note) item.append(node("p",event.note));
    history.append(item);
  }
  get("#detail").replaceChildren(frame);
}

get("#search").addEventListener("input",updateRoster);
get("#zoomClose").addEventListener("click",() => zoom.close());
get("#zoomScale").addEventListener("input", event => {
  const img = get("#zoomImg");
  if (!zoomSize) zoomSize = [img.clientWidth,img.clientHeight];
  const scale = Number(event.target.value)/100;
  img.style.width = zoomSize[0]*scale+"px";
  img.style.height = zoomSize[1]*scale+"px";
  img.style.maxWidth = "none";
  img.style.maxHeight = "none";
});
zoom.addEventListener("close",() => get("#zoomImg").removeAttribute("src"));

get("#export").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({schemaVersion:1,reviews:saved},null,2)],{type:"application/json"}));
  const a = node("a");
  a.href = url;
  a.download = "guest-list-gen2-gate-a-reviews.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url),5000);
});
get("#import").addEventListener("click",() => get("#importFile").click());
get("#importFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size>8*1024*1024) throw Error("Review file is too large.");
    const data = JSON.parse(await file.text());
    if (data.schemaVersion !== 1) throw Error("Unsupported review file version.");
    const incoming = safeLog(data.reviews);
    const merged = new Map(saved.map(item => [item.id,item]));
    for (const item of incoming) if (!merged.has(item.id)) merged.set(item.id,item);
    persist([...merged.values()]);
    updateRoster();
    renderDetail();
  } catch (error) {
    say(error.message);
  } finally {
    event.target.value = "";
  }
});
updateRoster();
renderDetail();
