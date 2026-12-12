import assert from "node:assert/strict";
import { test } from "node:test";
import { installWorldRuntimeFlow } from "../src/features/world/world-runtime-flow.js";
import { getWorldRouteViewState, resetWorldRouteViewState, setWorldRouteViewState } from "../src/features/world/world-route-view-state.js";
import { reviewTravelQuote } from "../src/features/world/travel-quote-review.js";
import { createTravelReceiptRecovery } from "../src/features/world/travel-receipt-recovery.js";
import { renderWorldPage } from "../src/pages/world-page.js";
import { renderPlayerRoute } from "../src/core/route-renderer.js";
import { PreviewTransport } from "../src/api/preview-transport.js";
const tick = () => new Promise(setImmediate);
const quote = () => ({ publicQuoteId: "trq_" + "1".repeat(32), fromLocationId: "loc_start", toLocationId: "loc_finish", currencyCode: "ELD", totalCostMinor: 0, totalDurationMinutes: 12, routeStateRevision: 7, status: "created", expiresAt: new Date(Date.now()+120000).toISOString(), legs: [{ publicRouteId: "rte_test", fromLocationId: "loc_start", toLocationId: "loc_finish", mode: "land", costMinor: 0, durationMinutes: 12, routeRevision: 3 }] });
async function model() {
  const runtime = await new PreviewTransport({simulateWrites:true}).request({endpointKey:"worldRuntime",method:"GET"});
  runtime.travel = { state: {status:"available",currentLocationId:"loc_start"}, activeJourney:null };
  runtime.world = {revision:7,locations:[{publicLocationId:"loc_start",availability:"normal"},{publicLocationId:"loc_finish",availability:"normal"}],routes:[{publicRouteId:"rte_test",status:"open",revision:3}]};
  return runtime;
}
class Element extends EventTarget {
  dataset = {}; textContent = ""; disabled = false;
  setAttribute() {} removeAttribute() {} contains(node) { return node?.owner === this; }
  querySelector() { return null; } querySelectorAll() { return []; }
}
const residencyRow = (revision = 3, pendingCountryId = null) => ({
  currentCountryId: "eldoran", currencyCode: "ELD", eligibleCountryIds: ["valerion", "meridian"], pendingCountryId, revision
});
async function fixture(t, { residency = false, countries = [] } = {}) {
  const runtime = await model();
  if (residency) runtime.residency = residencyRow();
  const keys = ["HTMLElement","FormData","addEventListener","removeEventListener","setInterval","clearInterval","setTimeout"];
  const saved = keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]), events = new EventTarget();
  const realTimeout = globalThis.setTimeout;
  Object.assign(globalThis,{HTMLElement:Element,FormData:class { constructor(form){this.form=form;} get(key){return this.form.values[key]??null;} },addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),setInterval:()=>0,clearInterval:()=>{},setTimeout:(fn,ms,...args)=>{const timer=realTimeout(fn,ms,...args);timer.unref?.();return timer;}});
  const mount = new Element(), calls = [], holds = [], readHolds = [], sessionRefreshHolds = [];
  const capabilities = {routes:{world:true},actions:{travelQuote:true,travelExecute:true,residencyRequest:true}};
  let state = {status:"ready",route:"world",data:{worldRuntime:runtime,capabilities,session:{playerId:"fixture-player",gameSessionId:"fixture-one"},resourceStatus:{worldRuntime:{state:"ready"}}}}, subscriber;
  if (countries.length) {
    state.data.countries = countries;
    state.data.resourceStatus.countries = { state: "ready" };
  }
  const config = { authenticated:true,csrfToken:"A".repeat(43),gameSessionId:"fixture-one",requestTimeoutMs:5000,writeCooldownMs:0,capabilities,allowedImageHosts:[],apiCall:async context=>{
    calls.push(context);
    if (context.method === "GET") return readHolds.length ? await readHolds.shift() : runtime;
    const hold = holds.shift(); if(hold) return await hold;
    return context.endpointKey === "travelQuote" ? {quote:quote()} : {journey:{publicJourneyId:"trj_"+"2".repeat(32),status:"in_transit"}};
  }};
  const terminal = {getState:()=>state,subscribe(fn){subscriber=fn;return()=>{subscriber=null;};},requestRender(){mount.html=residency
    ? renderPlayerRoute({route:"world",data:state.data,ui:{},config})
    : renderWorldPage(runtime,{...getWorldRouteViewState(),capabilities});},async refresh(){return sessionRefreshHolds.shift()?.();}};
  const flow = installWorldRuntimeFlow({mount,terminal,config});
  t.after(()=>{flow.destroy();for(const [key,value] of saved) value?Object.defineProperty(globalThis,key,value):delete globalThis[key];});
  function submit(operation,values={}) {
    const form = new Element(); form.owner=mount; form.dataset.worldForm=operation; form.values=values; form.checkValidity=()=>true; form.closest=()=>form;
    form.querySelectorAll=()=>operation === "travelQuote"?[{value:"land"}]:[];
    const event = new Event("submit",{cancelable:true});Object.defineProperty(event,"target",{value:form});mount.dispatchEvent(event);return form;
  }
  async function until(predicate) {for(let i=0;i<100;i++){if(predicate())return;await tick();}assert.fail("World installer did not settle");}
  return {
    flow,mount,config,runtime,calls,holds,readHolds,sessionRefreshHolds,submit,until,capabilities,
    currentRouteHtml:(overrides = {})=>renderPlayerRoute({route:"world",data:{ ...state.data, ...overrides },ui:{},config}),
    setRoute(route){state={...state,route};subscriber?.(state);},
    setModel(worldRuntime, resourceState="ready"){state={...state,data:{...state.data,worldRuntime,resourceStatus:{...state.data.resourceStatus,worldRuntime:{state:resourceState}}}};subscriber?.(state);},
    changePlayer(){state={...state,data:{...state.data,session:{...state.data.session,playerId:"fixture-another"}}};subscriber?.(state);},
    changeSession(){config.csrfToken="B".repeat(43);config.gameSessionId="fixture-two";subscriber?.(state);},
    refreshResidency(){
      const action = new Element(); action.owner=mount; action.dataset.worldAction="residency-refresh";action.closest=()=>action;
      const event=new Event("click");Object.defineProperty(event,"target",{value:action});mount.dispatchEvent(event);
    },
  };
}

test("actual World installer creates, reviews and executes only the owned quote with unchanged payload", async t=>{
 const f=await fixture(t);f.submit("travelQuote",{toLocationId:"loc_finish"});await f.until(()=>f.flow.getState().quote);
 const q=f.flow.getState().quote, html=renderWorldPage(f.runtime,{quote:q,capabilities:f.capabilities});
 assert.match(html,/<small>AUTHORITATIVE QUOTE<\/small>/);
 assert.match(html,/Expires/);assert.match(html,/Start → Finish/);assert.match(html,/Quoted cost/);assert.match(html,/0\.00/);
 assert.doesNotMatch(html,/>[^<>]*(?:loc_|rte_|world revision|route revision)/iu);
 f.submit("travelExecute",{quoteId:"trq_"+"3".repeat(32)});await tick();assert.equal(f.calls.filter(c=>c.endpointKey==="travelExecute").length,0);
 f.submit("travelExecute",{quoteId:q.publicQuoteId});await f.until(()=>f.calls.some(c=>c.endpointKey==="travelExecute"));
 assert.deepEqual(f.calls.find(c=>c.endpointKey==="travelExecute").payload,{quoteId:q.publicQuoteId});
 await f.until(()=>f.flow.getState().quote===null);
});

test("World travel labels exact names, readable public suffixes and localized recorded times", async () => {
  const runtime = await model();
  const current = "loc_start";
  const destination = "loc_west_market_v2";
  const arrivalAt = "2026-12-15T16:12:38.123456+09:00";
  const named = "엘도란 연구관 & Market Hall";
  runtime.world.locations = [{ publicLocationId: current, name: named, availability: "normal" }, { publicLocationId: destination, availability: "normal" }];
  const reviewed = quote();
  reviewed.toLocationId = destination;
  reviewed.legs[0].toLocationId = destination;
  assert.equal(reviewTravelQuote(reviewed, runtime).usable, true);
  const preview = renderWorldPage(runtime, { quote: reviewed });
  assert.match(preview, /엘도란 연구관 &amp; Market Hall → West Market/u);
  assert.ok(preview.includes(`<time datetime="${reviewed.expiresAt}">`));
  assert.match(preview, / UTC<\/time>/u);
  assert.doesNotMatch(preview, />[^<>]*loc_west_market_v2/u);
  runtime.travel.state = { ...runtime.travel.state, status: "in_transit", arrivalAt };
  const arrived = renderWorldPage(runtime);
  assert.ok(arrived.includes(`<time datetime="${arrivalAt}">`));
  assert.doesNotMatch(arrived, />2026-12-15T16:12:38/u);
  assert.match(renderWorldPage({ ...runtime, travel: { state: { ...runtime.travel.state, arrivalAt: "unknown" } } }), /Arrival time unavailable/u);
});

test("World separates location availability, residency record time, and an actual expected arrival", async () => {
  const runtime = await model();
  const arrivalAt = "2026-12-15T16:12:38.123456+09:00";
  const updatedAt = "2026-12-16T03:04:05.234567-05:00";
  const travel = { state: { ...runtime.travel.state, arrivalAt }, activeJourney: null };
  const residency = { ...residencyRow(0), eligibleCountryIds: [], updatedAt };
  const html = renderWorldPage({ ...runtime, travel, residency, world: null });
  assert.match(html, /Locations <span>Unavailable<\/span>/u);
  assert.match(html, /Locations unavailable/u);
  assert.match(html, /<dt>Expected arrival<\/dt><dd>Not in transit<\/dd>/u);
  assert.ok(!html.includes(arrivalAt));
  assert.ok(html.includes(`<dt>Record updated</dt><dd><time datetime="${updatedAt}">`));
  assert.match(html, /No eligible destinations/u);
  assert.match(html, /disabled>Request residency review/u);
  assert.doesNotMatch(html, /<dt>Revision<\/dt>/u);

  const empty = renderWorldPage({ ...runtime, residency: null, world: { ...runtime.world, locations: [] } });
  assert.match(empty, /Locations <span>0<\/span>/u);
  assert.match(empty, /No locations available/u);
  assert.match(empty, /No residency record/u);
  assert.doesNotMatch(empty, /data-world-form="residencyRequest"/u);

  const current = renderWorldPage({ ...runtime, travel: { ...travel, state: { ...travel.state, status: "in_transit" } },
    residency: { ...residency, eligibleCountryIds: undefined, updatedAt: "2026-11-31T00:00:00Z" } });
  assert.ok(current.includes(`<dt>Expected arrival</dt><dd><time datetime="${arrivalAt}">`));
  assert.match(current, /<dt>Record updated<\/dt><dd>Time unavailable<\/dd>/u);
  assert.match(current, /Eligible destinations unavailable/u);
});

test("World route terms preserve exact factors without inventing a neutral modifier or a reason", async () => {
  const runtime = await model();
  runtime.world.routes = [
    { ...runtime.world.routes[0], reason: "normal", costMultiplierBasisPoints: 12345, durationMultiplierBasisPoints: 10000 },
    { publicRouteId: "rte_legacy", status: "restricted", reason: null, costMultiplierBasisPoints: 0 },
    { publicRouteId: "rte_malformed", status: "internal_status", reason: "internal_reason", costMultiplierBasisPoints: "10000", durationMultiplierBasisPoints: -1 },
    { publicRouteId: "rte_range", status: "closed", reason: "war", costMultiplierBasisPoints: 1000, durationMultiplierBasisPoints: 50_000 },
  ];
  const html = renderWorldPage(runtime, { quote: quote(), capabilities: { actions: { travelExecute: true } } });
  const [exact, legacy, malformed, limits] = [...html.matchAll(/<article class="player-world-route-card">([\s\S]*?)<\/article>/gu)].map((match) => match[1]);
  assert.match(exact, /<dt>Restriction reason<\/dt><dd>Normal conditions<\/dd>/u);
  assert.match(exact, /<dt>Fare modifier<\/dt><dd>×1\.2345<\/dd>/u);
  assert.match(exact, /<dt>Duration modifier<\/dt><dd>×1 \(no change\)<\/dd>/u);
  assert.match(legacy, /<dt>Restriction reason<\/dt><dd>No reason recorded<\/dd>/u);
  assert.match(legacy, /<dt>Fare modifier<\/dt><dd>×0 \(outside current range\)<\/dd>/u);
  assert.match(legacy, /<dt>Duration modifier<\/dt><dd>Unavailable<\/dd>/u);
  assert.match(malformed, /Status unavailable/u);
  assert.equal((malformed.match(/<dd>Unavailable<\/dd>/gu) || []).length, 3);
  assert.doesNotMatch(malformed, /internal_|×/u);
  assert.match(limits, /<dt>Fare modifier<\/dt><dd>×0\.1<\/dd>/u);
  assert.match(limits, /<dt>Duration modifier<\/dt><dd>×5<\/dd>/u);
  assert.equal(reviewTravelQuote(quote(), runtime).usable, true);
  assert.doesNotMatch(html, /disabled>Confirm travel/u);
});

test("expiry and changed loaded routes require a new quote without execute",async t=>{
 const f=await fixture(t);const q=quote();q.expiresAt=new Date(Date.now()-1).toISOString();f.holds.push(Promise.resolve({quote:q}));f.submit("travelQuote",{toLocationId:"loc_finish"});await f.until(()=>f.flow.getState().quote);
 f.submit("travelExecute",{quoteId:q.publicQuoteId});await tick();assert.match(f.flow.getState().message,/expired/);assert.equal(f.calls.length,1);
 const html=renderWorldPage(f.runtime,{quote:q,capabilities:f.capabilities});assert.match(html,/disabled>Confirm travel/);assert.match(html,/Get a new travel quote/);
 assert.equal(reviewTravelQuote(quote(),{...f.runtime,world:{...f.runtime.world,routes:[{publicRouteId:"rte_test",status:"closed",revision:3}]}}).usable,false);
 for(const bad of [{...quote(),totalCostMinor:null},{...quote(),expiresAt:"missing"},{...quote(),currencyCode:""},{...quote(),status:"consumed"}])assert.equal(reviewTravelQuote(bad,f.runtime).usable,false);
});

for(const retirement of ["away-back","session","destroy"])test(`actual World installer retires late quote display after ${retirement}`,async t=>{
 const f=await fixture(t);let resolve;f.holds.push(new Promise(r=>{resolve=r;}));f.submit("travelQuote",{toLocationId:"loc_finish"});await f.until(()=>f.calls.length===1);
 if(retirement==="away-back"){f.setRoute("dashboard");f.setRoute("world");}else if(retirement==="session")f.changeSession();else f.flow.destroy();
 resolve({quote:quote()});for(let i=0;i<8;i++)await tick();assert.equal(f.flow.getState().quote,null);assert.doesNotMatch(f.flow.getState().message,/quote created/);
});

for (const outcome of ["committed","failed"]) test(`retired travel execute ${outcome} cannot repaint or refresh the returned route`,async t=>{
 const f=await fixture(t);f.submit("travelQuote",{toLocationId:"loc_finish"});await f.until(()=>f.flow.getState().quote);const q=f.flow.getState().quote;
 let resolve,reject;f.holds.push(new Promise((yes,no)=>{resolve=yes;reject=no;}));f.submit("travelExecute",{quoteId:q.publicQuoteId});await f.until(()=>f.calls.length===2);
 f.setRoute("dashboard");f.setRoute("world");
 if(outcome==="committed")resolve({journey:{publicJourneyId:"trj_"+"2".repeat(32),status:"in_transit"}});else reject(Object.assign(new Error("Response lost"),{code:"NETWORK_ERROR",status:0}));
 for(let i=0;i<8;i++)await tick();assert.equal(f.flow.getState().quote,null);assert.equal(f.calls.filter(c=>c.method==="GET").length,0);assert.equal(f.flow.getState().message,"");
 if(outcome==="committed"){
   assert.match(f.mount.html,/Departure confirmed. Check your trip/);
   f.submit("travelQuote",{toLocationId:"loc_finish"});await tick();assert.equal(f.calls.length,2);
   await f.flow.refresh();assert.equal(f.flow.getState().departureStatus,null);assert.equal(f.calls.filter(c=>c.method==="GET").length,1);
 } else {assert.match(f.mount.html,/We couldn’t confirm your departure/);assert.match(f.mount.html,/Recover departure result/);assert.doesNotMatch(f.mount.html,/disabled>Recover departure result/);}
 if(outcome==="failed"){
   // Canonical PlayerApi, not the display owner, retains the uncertain command key.
   const original=f.calls[1];assert.equal(f.flow.getState().departureStatus,"uncertain");
   f.submit("travelQuote",{toLocationId:"loc_finish"});await tick();assert.equal(f.calls.length,2);
   f.submit("travelExecute",{quoteId:q.publicQuoteId});await f.until(()=>f.calls.filter(c=>c.endpointKey==="travelExecute").length===2);
   const retry=f.calls.filter(c=>c.endpointKey==="travelExecute")[1];assert.equal(retry.idempotencyKey,original.idempotencyKey);assert.deepEqual(retry.payload,original.payload);
 }
});

test("ordinary World renders preserve the reviewed quote while changed session retires it",async t=>{
 const f=await fixture(t);f.submit("travelQuote",{toLocationId:"loc_finish"});await f.until(()=>f.flow.getState().quote);
 const original=f.flow.getState().quote;f.setRoute("world");await tick();assert.equal(f.flow.getState().quote,original);
 f.changeSession();await tick();assert.equal(f.flow.getState().quote,null);
});

test("World draft events preserve an empty mode selection and retire an invalid destination before reopening", async t => {
  const f = await fixture(t);
  f.setRoute("world");
  await f.until(() => getWorldRouteViewState().travelDraft);
  function dispatch(type, target) {
    const event = new Event(type);
    Object.defineProperty(event, "target", { value: { ...target, owner: f.mount } });
    f.mount.dispatchEvent(event);
  }
  const selection = { hidden: true, textContent: "" };
  const form = { owner: f.mount, querySelector: () => selection, querySelectorAll: () => [] };
  function edit(control, value) {
    dispatch("change", { value, selectedOptions: [{ textContent: "Finish port · Normal" }],
      closest: () => form, matches: (selector) => selector.split(", ").includes(control) });
  }
  edit('select[name="toLocationId"]', "loc_finish");
  assert.deepEqual(selection, { hidden: false, textContent: "Finish port · Normal" });
  edit('select[name="toLocationId"]', "");
  assert.deepEqual(selection, { hidden: true, textContent: "" });
  edit('select[name="toLocationId"]', "loc_finish");
  edit('input[name="allowedModes"]', "land");
  dispatch("toggle", { matches: () => true, dataset: { worldDisclosure: "routes" }, open: true });
  await f.flow.refresh();
  await tick();
  assert.deepEqual(getWorldRouteViewState().travelDraft, {
    destination: "loc_finish", modes: [], locations: false, routes: true,
  });

  const closed = { ...f.runtime, world: { ...f.runtime.world, locations: [
    f.runtime.world.locations[0], { ...f.runtime.world.locations[1], availability: "closed" },
  ] } };
  f.setModel(closed);
  await f.until(() => getWorldRouteViewState().travelDraft.destination === "");
  f.setModel(f.runtime);
  await tick();
  assert.equal(getWorldRouteViewState().travelDraft.destination, "");
  edit('select[name="toLocationId"]', "loc_finish");
  f.changePlayer();
  await tick();
  assert.deepEqual(getWorldRouteViewState().travelDraft, {
    destination: "", modes: ["land", "sea", "air", "meridian"], locations: false, routes: false,
  });
  assert.ok(f.calls.every(({ method }) => method === "GET"));
});


test("quote review rejects malformed calendars, discontinuous legs and closed intermediate stops",async()=>{
 const runtime=await model(), q=quote();
 for(const expiry of ["2027-02-30T00:00:00Z","2027-13-01T00:00:00Z","not-a-date"])assert.equal(reviewTravelQuote({...q,expiresAt:expiry},runtime).usable,false);
 assert.equal(reviewTravelQuote({...q,legs:[{...q.legs[0],fromLocationId:"loc_elsewhere"}]},runtime).usable,false);
 assert.equal(reviewTravelQuote(q,{...runtime,world:{locations:{},routes:[]}}).usable,false);
 const chain={...q,legs:[{...q.legs[0],toLocationId:"loc_mid"},{...q.legs[0],publicRouteId:"rte_second",fromLocationId:"loc_mid"}]};
 const connected={...runtime,world:{...runtime.world,locations:[...runtime.world.locations,{publicLocationId:"loc_mid",availability:"closed"}],routes:[...runtime.world.routes,{publicRouteId:"rte_second",status:"open",revision:3}]}};
 assert.equal(reviewTravelQuote(chain,connected).usable,false);
 connected.world.locations.at(-1).availability="normal";assert.equal(reviewTravelQuote(chain,connected).usable,true);
});


for(const second of ["success","conflict"])test(`uncertain departure survives expiry and ${second} recovery without a new identity`,async t=>{
 const f=await fixture(t);const q=quote();q.expiresAt=new Date(Date.now()+60000).toISOString();f.holds.push(Promise.resolve({quote:q}));f.submit("travelQuote",{toLocationId:"loc_finish"});await f.until(()=>f.flow.getState().quote);
 const lost=Object.assign(new Error("timeout"),{code:"REQUEST_TIMEOUT",status:0});
 f.holds.push(Promise.reject(lost));f.submit("travelExecute",{quoteId:q.publicQuoteId});await f.until(()=>f.flow.getState().departureStatus==="uncertain");
 // Device clock passes expiry and loaded origin changes after the original command.
 const originalNow=Date.now;Date.now=()=>originalNow()+120000;t.after(()=>{Date.now=originalNow;});f.runtime.travel.state.currentLocationId="loc_finish";
 if(second==="conflict")f.holds.push(Promise.reject(Object.assign(new Error("conflict"),{status:409,code:"CONFLICT"})));
 f.submit("travelExecute",{quoteId:q.publicQuoteId});await f.until(()=>f.calls.filter(c=>c.endpointKey==="travelExecute").length===2);await tick();
 const writes=f.calls.filter(c=>c.endpointKey==="travelExecute");assert.equal(writes[0].idempotencyKey,writes[1].idempotencyKey);assert.deepEqual(writes[0].payload,writes[1].payload);
 if(second==="success")await f.until(()=>f.flow.getState().departureStatus===null);
 else {await f.until(()=>f.flow.getState().departureStatus==="blocked");f.submit("travelExecute",{quoteId:q.publicQuoteId});f.submit("travelQuote",{toLocationId:"loc_finish"});await tick();assert.equal(f.calls.filter(c=>c.endpointKey==="travelExecute").length,2);assert.equal(f.calls.filter(c=>c.endpointKey==="travelQuote").length,1);}
});


test("revoked execute capability preserves uncertainty without dispatch or false pending",async t=>{
 const f=await fixture(t);f.submit("travelQuote",{toLocationId:"loc_finish"});await f.until(()=>f.flow.getState().quote);const q=f.flow.getState().quote;
 f.holds.push(Promise.reject(Object.assign(new Error("timeout"),{code:"REQUEST_TIMEOUT",status:0})));f.submit("travelExecute",{quoteId:q.publicQuoteId});await f.until(()=>f.flow.getState().departureStatus==="uncertain");
 f.capabilities.actions.travelExecute=false;f.submit("travelExecute",{quoteId:q.publicQuoteId});await tick();
 assert.equal(f.calls.filter(c=>c.endpointKey==="travelExecute").length,1);assert.equal(f.flow.getState().departureStatus,"uncertain");assert.match(f.mount.html,/We couldn’t confirm your departure/);assert.doesNotMatch(f.mount.html,/We’re waiting to confirm your departure/);assert.match(f.mount.html,/disabled>Recover departure result/);
});


test("a refresh begun before late commitment cannot clear the committed reconciliation hold",async t=>{
 const f=await fixture(t);f.submit("travelQuote",{toLocationId:"loc_finish"});await f.until(()=>f.flow.getState().quote);const q=f.flow.getState().quote;
 let finish;f.holds.push(new Promise(r=>{finish=r;}));f.submit("travelExecute",{quoteId:q.publicQuoteId});await f.until(()=>f.calls.length===2);
 f.setRoute("dashboard");f.setRoute("world");let releaseRead;f.readHolds.push(new Promise(r=>{releaseRead=r;}));const oldRefresh=f.flow.refresh();await f.until(()=>f.calls.some(c=>c.method==="GET"));
 finish({journey:{publicJourneyId:"trj_"+"2".repeat(32),status:"in_transit"}});await f.until(()=>f.flow.getState().departureStatus==="committed");releaseRead(f.runtime);await oldRefresh;
 assert.equal(f.flow.getState().departureStatus,"committed");assert.match(f.mount.html,/Departure confirmed. Check your trip/);
 await f.flow.refresh();assert.equal(f.flow.getState().departureStatus,null);
});

test("a post-loss check requires a fresh active journey selected by the original quote", async t => {
  const f = await fixture(t);
  f.submit("travelQuote", { toLocationId: "loc_finish" });
  await f.until(() => Boolean(f.flow.getState().quote));
  const reviewed = f.flow.getState().quote;
  const journey = {
    ...reviewed, publicJourneyId: `trj_${"2".repeat(32)}`, status: "in_transit", departedAt: "2026-12-11T03:00:00Z", arrivalAt: "2026-12-11T03:12:00Z", completedAt: null,
  };
  const matched = { ...f.runtime, travel: {
    state: { ...f.runtime.travel.state, status: "in_transit", activeJourneyId: journey.publicJourneyId }, activeJourney: journey,
  } };
  let resolveOlderRead;
  f.readHolds.push(new Promise(resolve => { resolveOlderRead = resolve; }));
  const olderRead = f.flow.refresh();
  await f.until(() => f.calls.filter(({ method }) => method === "GET").length === 1);
  f.holds.push(Promise.reject(Object.assign(new Error("Departure receipt unavailable"), { status: 503, code: "world_travel_departure_unconfirmed" })));
  f.submit("travelExecute", { quoteId: reviewed.publicQuoteId });
  await f.until(() => f.flow.getState().departureStatus === "uncertain");
  assert.match(f.currentRouteHtml(), /Check your trip/);
  const wrongPointer = { ...matched, travel: { ...matched.travel, state: { ...matched.travel.state, activeJourneyId: `trj_${"3".repeat(32)}` } } };
  f.readHolds.push(Promise.resolve(wrongPointer));
  const postLossRead = f.flow.refresh();
  await tick();
  assert.equal(f.calls.filter(({ method }) => method === "GET").length, 1);
  resolveOlderRead(matched);
  await Promise.all([olderRead, postLossRead]);
  assert.equal(f.calls.filter(({ method }) => method === "GET").length, 2);
  assert.equal(f.flow.getState().departureStatus, "uncertain");
  assert.doesNotMatch(f.currentRouteHtml(), /Departure confirmed/);

  f.readHolds.push(Promise.resolve(matched));
  await f.flow.refresh();
  assert.equal(f.flow.getState().departureStatus, null);
  assert.equal(f.flow.getState().quote, null);
  assert.match(f.currentRouteHtml(), /Departure confirmed. Your trip is in progress/);
  assert.match(f.currentRouteHtml(), /name="toLocationId" required disabled/);
  assert.doesNotMatch(f.currentRouteHtml({ session: { playerId: "other-player", gameSessionId: "other-class" } }), /Departure confirmed|ACTIVE JOURNEY/);
  f.submit("travelQuote", { toLocationId: "loc_finish" });
  await tick();
  assert.deepEqual(f.calls.filter(({ method }) => method === "POST").map(({ endpointKey }) => endpointKey), ["travelQuote", "travelExecute"]);
});

test("installed World route drops retired departure messages, loading and freshness", () => {
  const previousIdentity = JSON.stringify(["previous-class", "previous-player", null]);
  const route = (resourceStatus) => renderPlayerRoute({ route: "world", data: {
    session: { gameSessionId: "current-class", playerId: "current-player" }, resourceStatus,
    capabilities: { routes: { world: true }, actions: {} },
  }, ui: {}, config: {} });
  try {
    setWorldRouteViewState({ residencyIdentity: previousIdentity, state: "loading", updatedAt: 1, message: "Previous departure notice" });
    assert.doesNotMatch(route({}), /Previous departure notice|Loading World|Showing last known conditions|Last checked/);
    assert.match(route({ worldRuntime: { state: "loading" } }), /Loading World/);
    setWorldRouteViewState({ residencyIdentity: previousIdentity, state: "unavailable", message: "Previous departure notice" });
    assert.doesNotMatch(route({}), /Previous departure notice|World and travel could not be loaded/);
  } finally {
    resetWorldRouteViewState();
  }
});

test("World retains the last checked time through a held and failed refresh", async (t) => {
  let time = Date.parse("2026-12-12T10:00:00.000Z");
  t.mock.method(Date, "now", () => time);
  const f = await fixture(t);
  await f.until(() => /Current conditions/.test(f.currentRouteHtml()));
  const initialTime = f.flow.getState().updatedAt;
  assert.equal(initialTime, time);

  f.setRoute("dashboard");
  time += 5_000;
  f.setRoute("world");
  await f.until(() => /Last checked/.test(f.currentRouteHtml()));
  assert.equal(f.flow.getState().updatedAt, initialTime);

  let rejectRead;
  f.readHolds.push(new Promise((_, reject) => { rejectRead = reject; }));
  time += 5_000;
  const heldRead = f.flow.refresh();
  await f.until(() => /Refreshing World…/.test(f.currentRouteHtml()));
  assert.match(f.currentRouteHtml(), /datetime="2026-12-12T10:00:00\.000Z"/);

  f.setModel({ ...f.runtime, world: { ...f.runtime.world, revision: 8 } });
  rejectRead(Object.assign(new Error("Invalid World response"), { status: 422 }));
  await heldRead;
  await f.until(() => /Showing last known conditions/.test(f.currentRouteHtml()));
  assert.equal(f.flow.getState().updatedAt, initialTime);
  assert.equal(f.flow.getState().model.world.revision, 7);
  assert.match(f.currentRouteHtml(), /Use Refresh to check current conditions/);

  time += 10_000;
  await f.flow.refresh();
  await f.until(() => /Current conditions/.test(f.currentRouteHtml()));
  assert.match(f.currentRouteHtml(), /datetime="2026-12-12T10:00:20\.000Z"/);
  time += 61_000;
  assert.match(f.currentRouteHtml(), /Showing last known conditions/);
  assert.match(f.currentRouteHtml(), /datetime="2026-12-12T10:00:20\.000Z"/);
  assert.equal(f.calls.filter(({ method }) => method === "POST").length, 0);
});

test("a definitive World fallback cannot show an earlier terminal snapshot as current", async (t) => {
  const f = await fixture(t, { countries: [{ id: "eldoran", name: "Eldoran" }] });
  await f.until(() => /Current conditions/.test(f.currentRouteHtml()));
  f.readHolds.push(Promise.reject(Object.assign(new Error("World travel unavailable"), { status: 404 })));
  await f.flow.refresh();
  await f.until(() => /Country data only/.test(f.currentRouteHtml()));
  const fallback = f.currentRouteHtml();
  assert.match(fallback, /Country data only/);
  assert.doesNotMatch(fallback, /Current conditions|Last checked|Calculate authoritative quote/);

  let resolveRead;
  f.readHolds.push(new Promise((resolve) => { resolveRead = resolve; }));
  const checking = f.flow.refresh();
  await f.until(() => f.flow.getState().state === "loading");
  f.setModel({ ...f.runtime, world: { ...f.runtime.world, revision: 9 } });
  assert.match(f.currentRouteHtml(), /Country data only/);
  assert.doesNotMatch(f.currentRouteHtml(), /Current conditions|Last checked|Calculate authoritative quote/);
  resolveRead(f.runtime);
  await checking;
  await f.until(() => /Current conditions/.test(f.currentRouteHtml()));
});

test("the scoped travel journal restores only an opaque quote and requires terminal confirmation for dismissal", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage"), values = new Map();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key),
  } });
  t.after(() => previous ? Object.defineProperty(globalThis, "sessionStorage", previous) : delete globalThis.sessionStorage);
  const ref = `trs_${"a".repeat(32)}`, switchedRef = `trs_${"b".repeat(32)}`;
  const initialQuote = quote();
  const activeJourney = { ...initialQuote, publicJourneyId: `trj_${"2".repeat(32)}`, status: "in_transit",
    departedAt: "2026-12-11T03:00:00Z", arrivalAt: "2026-12-11T03:12:00Z", completedAt: null };
  const terminalJourney = { ...activeJourney, status: "completed", completedAt: "2026-12-11T03:12:04.123456Z" };
  const calls = [];
  let resolveRetired;
  let response = { receipt: null };
  const api = { async request(endpoint, options) { calls.push({ endpoint, ...options }); return response; } };
  const write = createTravelReceiptRecovery(api);
  write.bind(ref, true);
  write.remember(initialQuote.publicQuoteId);
  write.remember(`trq_${"3".repeat(32)}`);
  assert.deepEqual([...values], [[`econovaria.player.travel-recovery.v1.${ref}`, initialQuote.publicQuoteId]]);

  const restored = createTravelReceiptRecovery(api);
  restored.bind(switchedRef, true);
  assert.equal(restored.held(), false);
  restored.bind(ref, false);
  assert.equal(restored.held(), true);
  assert.equal(await restored.check(), false);
  assert.equal(restored.view().status, "unavailable");
  assert.equal(calls.length, 0);
  restored.bind(ref, true);
  assert.equal(await restored.check(), false);
  assert.equal(restored.view().status, "missing");
  assert.equal(restored.dismiss(), false);

  response = new Promise(resolve => { resolveRetired = resolve; });
  const retired = restored.check();
  restored.retireRequests();
  assert.equal(calls.at(-1).signal.aborted, true);
  resolveRetired({ receipt: terminalJourney });
  assert.equal(await retired, false);
  assert.equal(restored.dismiss(), false);

  response = { receipt: { ...terminalJourney, publicQuoteId: `trq_${"9".repeat(32)}` } };
  assert.equal(await restored.check(), false);
  assert.equal(restored.view().status, "unavailable");
  response = { receipt: { ...terminalJourney, completedAt: activeJourney.departedAt } };
  assert.equal(await restored.check(), false);
  response = { receipt: activeJourney };
  assert.equal(await restored.check(), true);
  assert.equal(restored.dismiss(), false);
  response = { receipt: terminalJourney };
  assert.equal(await restored.check(), true);
  assert.equal(restored.view().receipt.completedAt, terminalJourney.completedAt);
  response = { receipt: activeJourney };
  assert.equal(await restored.check(), false);
  assert.equal(restored.view().receipt.status, "completed");
  assert.equal(restored.dismiss(), true);
  assert.equal(restored.held(), false);
  assert.equal(values.size, 0);
  for (const { endpoint, params, force } of calls) assert.deepEqual({ endpoint, params, force }, { endpoint: "travelReceipt", params: { quoteId: initialQuote.publicQuoteId }, force: true });
});

test("existing preview onboarding travel contract retains the authoritative quote landmark and usable confirmation",async()=>{
 const transport=new PreviewTransport({simulateWrites:true});
 const runtime=await transport.request({endpointKey:"worldRuntime",method:"GET"});
 const {quote:reviewed}=await transport.request({endpointKey:"travelQuote",method:"POST",payload:{toLocationId:"loc_valerion_capital_v1",allowedModes:["land"]}});
 assert.equal(reviewTravelQuote(reviewed,runtime).usable,true);
 const html=renderWorldPage(runtime,{quote:reviewed,capabilities:{actions:{travelExecute:true,travelQuote:true}}});
 assert.match(html,/<small>AUTHORITATIVE QUOTE<\/small>/);
 assert.match(html,/<h3>Review travel quote<\/h3>/);
 assert.doesNotMatch(html,/disabled>Confirm travel/);
 const {journey}=await transport.request({endpointKey:"travelExecute",method:"POST",payload:{quoteId:reviewed.publicQuoteId}});
 assert.equal(journey.status,"in_transit");
});

const residencyAttempt = {countryId:"valerion",expectedRevision:"3"};
const residencyError = (message = "Response lost") => Object.assign(new Error(message), {code:"NETWORK_ERROR",status:0});
const residencyPosts = f => f.calls.filter(c=>c.endpointKey==="residencyRequest");
const residencyForm = f => f.mount.html?.match(/<form data-world-form="residencyRequest"[\s\S]*?<\/form>/u)?.[0] || "";

test("confirmed residency survives failed refresh, stale authority, and away/back without a replacement POST", async t => {
  const f=await fixture(t,{residency:true});
  f.holds.push(Promise.resolve({ok:true,residency:residencyRow(4,"valerion")}));
  f.readHolds.push(Promise.reject(residencyError()));
  f.submit("residencyRequest",residencyAttempt);
  await f.until(()=>/Valerion/.test(residencyForm(f)) && f.calls.some(c=>c.method==="GET"));
  assert.match(residencyForm(f),/Pending: Valerion/);
  assert.match(residencyForm(f),/value="4"/);
  assert.match(residencyForm(f),/disabled>Request residency review/);
  f.setRoute("dashboard");f.setRoute("world");f.setModel({...f.runtime,residency:residencyRow()});
  f.submit("residencyRequest",{countryId:"meridian",expectedRevision:"3"});
  await tick();
  assert.equal(residencyPosts(f).length,1);
  assert.match(residencyForm(f),/Pending: Valerion/);
  assert.match(f.mount.html,/Settlement currency<\/dt><dd>ELD/);
  assert.match(f.mount.html,/Current location/);
  f.readHolds.push(Promise.resolve({...f.runtime,residency:residencyRow(5)}));
  f.refreshResidency();await f.until(()=>residencyForm(f).includes('value="5"'));
  f.setModel({...f.runtime,residency:residencyRow(4,"valerion")});await tick();
  assert.match(residencyForm(f),/value="5"/);
  assert.doesNotMatch(residencyForm(f),/disabled>Request residency review/);
});

test("lost residency response requires an explicit authoritative GET and never automatically resends", async t => {
  const f=await fixture(t,{residency:true});
  f.holds.push(Promise.reject(residencyError()));
  f.submit("residencyRequest",residencyAttempt);
  await f.until(()=>/Residency request outcome unconfirmed/.test(f.mount.html));
  assert.match(residencyForm(f),/disabled>Request residency review/);
  assert.match(f.mount.html,/data-world-action="residency-refresh"/);
  assert.equal(f.calls.filter(c=>c.method==="GET").length,0);
  f.refreshResidency();await f.until(()=>f.calls.filter(c=>c.method==="GET").length===1);await tick();
  assert.match(f.mount.html,/Residency request outcome unconfirmed/);
  f.submit("residencyRequest",residencyAttempt);await tick();
  assert.equal(residencyPosts(f).length,1);
  f.readHolds.push(Promise.resolve({...f.runtime,residency:residencyRow(4,"valerion")}));
  f.refreshResidency();await f.until(()=>/Pending: Valerion/.test(residencyForm(f)));
  assert.doesNotMatch(f.mount.html,/Residency request outcome unconfirmed|request committed for review/i);
  assert.match(residencyForm(f),/disabled>Request residency review/);
});

test("malformed success and same-revision conflicting snapshots stay unresolved", async t => {
  const f=await fixture(t,{residency:true});
  f.holds.push(Promise.resolve({ok:true,residency:residencyRow(4,"meridian")}));
  f.submit("residencyRequest",residencyAttempt);
  await f.until(()=>/Residency request outcome unconfirmed/.test(f.mount.html));
  assert.doesNotMatch(f.mount.html,/request committed for review/i);
  f.setModel({...f.runtime,residency:{...residencyRow(),updatedAt:new Date().toISOString()}});
  f.refreshResidency();await tick();
  assert.match(f.mount.html,/Residency request outcome unconfirmed/);
});

test("residency lock starts before the POST settles and rejects stale or unrelated scope", async t => {
  const f=await fixture(t,{residency:true});
  for(const payload of [ {countryId:"meridian",expectedRevision:"2"}, {countryId:"eldoran",expectedRevision:"3"}, {countryId:"unknown",expectedRevision:"3"} ]) f.submit("residencyRequest",payload);
  await tick();assert.equal(residencyPosts(f).length,0);
  let resolve;f.holds.push(new Promise(r=>{resolve=r;}));
  f.submit("residencyRequest",residencyAttempt);
  f.submit("residencyRequest",{countryId:"meridian",expectedRevision:"3"});
  await f.until(()=>residencyPosts(f).length===1);
  assert.match(residencyForm(f),/disabled>Request residency review/);
  f.changePlayer();
  f.setModel({...f.runtime,residency:residencyRow(1)});
  resolve({ok:true,residency:residencyRow(4,"valerion")});
  await f.until(()=>residencyForm(f).includes('value="1"'));
  assert.doesNotMatch(f.mount.html,/Pending: Valerion|Residency request committed/);
  assert.equal(residencyPosts(f).length,1);
});


test("equal contradictory residency does not replace the confirmed pending receipt", async t => {
  const f=await fixture(t,{residency:true});
  f.holds.push(Promise.resolve({ok:true,residency:residencyRow(4,"valerion")}));
  f.readHolds.push(Promise.resolve({...f.runtime,residency:residencyRow(4)}));
  f.submit("residencyRequest",residencyAttempt);
  await f.until(()=>f.calls.some(c=>c.method==="GET"));await tick();
  assert.match(residencyForm(f),/Pending: Valerion/);
  assert.match(residencyForm(f),/disabled>Request residency review/);
  f.changePlayer();
  assert.doesNotMatch(f.currentRouteHtml(),/Pending: Valerion|residency request was confirmed|committed for review/i);
});

test("only an explicit post-loss read can fence the superseded revision without claiming historical outcome", async t => {
  const f=await fixture(t,{residency:true});
  let settle;
  f.holds.push(new Promise((_,reject)=>{settle=()=>reject(residencyError());}));
  f.submit("residencyRequest",residencyAttempt);
  await f.until(()=>residencyPosts(f).length===1);
  let releaseOlderRead;
  f.readHolds.push(new Promise(resolve=>{releaseOlderRead=resolve;}));
  const preLossRead=f.flow.refresh();
  await f.until(()=>f.calls.filter(c=>c.method==="GET").length===1);
  settle();
  await f.until(()=>/Residency request outcome unconfirmed/.test(f.mount.html));
  const replacement={...f.runtime,residency:residencyRow(5)};
  releaseOlderRead(replacement);await preLossRead;await tick();
  assert.match(f.mount.html,/Residency request outcome unconfirmed/);
  f.readHolds.push(Promise.resolve(replacement));
  f.refreshResidency();
  await f.until(()=>!/Residency request outcome unconfirmed/.test(f.mount.html));
  assert.match(residencyForm(f),/value="5"/);
  assert.doesNotMatch(residencyForm(f),/disabled>Request residency review/);
  assert.doesNotMatch(f.mount.html,/request committed for review|request (?:approved|rejected)/i);
  assert.equal(residencyPosts(f).length,1);
});


test("unusable refresh or stale terminal resource keeps the last residency read-only", async t => {
  const f=await fixture(t,{residency:true});
  f.setModel({...f.runtime});
  await f.until(()=>residencyForm(f).includes('value="3"'));
  f.readHolds.push(Promise.resolve({...f.runtime,residency:null}));
  f.refreshResidency();
  await f.until(()=>/Current residency is unavailable/.test(f.mount.html));
  f.setModel({...f.runtime,residency:residencyRow(6)},"unavailable");await tick();
  assert.match(residencyForm(f),/value="3"/);
  assert.match(residencyForm(f),/disabled>Request residency review/);
  f.submit("residencyRequest",residencyAttempt);await tick();
  assert.equal(residencyPosts(f).length,0);
  f.readHolds.push(Promise.resolve({...f.runtime,residency:residencyRow(4)}));
  f.refreshResidency();
  await f.until(()=>residencyForm(f).includes('value="4"'));
  assert.doesNotMatch(residencyForm(f),/disabled>Request residency review/);
});


test("a same-revision contradictory GET that settles first is not overwritten by POST success", async t => {
  const f=await fixture(t,{residency:true});
  let finish;f.holds.push(new Promise(resolve=>{finish=resolve;}));
  f.submit("residencyRequest",residencyAttempt);
  await f.until(()=>residencyPosts(f).length===1);
  f.readHolds.push(Promise.resolve({...f.runtime,residency:residencyRow(4)}));
  await f.flow.refresh();await tick();
  finish({ok:true,residency:residencyRow(4,"valerion")});
  await f.until(()=>/Residency snapshots disagree/.test(f.mount.html));
  assert.doesNotMatch(f.mount.html,/Pending: Valerion|committed for review/);
  assert.match(residencyForm(f),/value="4"/);
  assert.match(residencyForm(f),/disabled>Request residency review/);
});

test("same-revision eligibility disagreement locks the form but reorder alone does not", async t => {
  const f=await fixture(t,{residency:true});
  f.readHolds.push(Promise.resolve({...f.runtime,residency:{...residencyRow(),eligibleCountryIds:["meridian","valerion"]}}));
  await f.flow.refresh();await tick();
  assert.doesNotMatch(f.mount.html,/Residency snapshots disagree/);
  f.setModel({...f.runtime,residency:{...residencyRow(),eligibleCountryIds:["meridian"]}});await tick();
  assert.match(f.mount.html,/Residency snapshots disagree/);
  assert.match(residencyForm(f),/disabled>Request residency review/);
  f.submit("residencyRequest",residencyAttempt);
  await tick();assert.equal(residencyPosts(f).length,0);
});

test("failed session refresh after a confirmed POST cannot downgrade its receipt", async t => {
  const f=await fixture(t,{residency:true});
  f.holds.push(Promise.resolve({ok:true,residency:residencyRow(4,"valerion")}));
  f.readHolds.push(Promise.reject(Object.assign(new Error("Expired"),{status:401,code:"UNAUTHENTICATED"})));
  f.sessionRefreshHolds.push(async()=>{throw residencyError("Session refresh unavailable");});
  f.submit("residencyRequest",residencyAttempt);
  await f.until(()=>f.calls.some(c=>c.method==="GET"));await tick();
  assert.match(residencyForm(f),/Pending: Valerion/);
  assert.doesNotMatch(f.mount.html,/Residency request outcome unconfirmed/);
  assert.match(residencyForm(f),/disabled>Request residency review/);
});

test("an explicit failure envelope cannot become a confirmed request even with a plausible row", async t => {
  const f=await fixture(t,{residency:true});
  f.holds.push(Promise.resolve({ok:false,residency:residencyRow(4,"valerion")}));
  f.submit("residencyRequest",residencyAttempt);
  await f.until(()=>/Residency request outcome unconfirmed/.test(f.mount.html));
  assert.doesNotMatch(f.mount.html,/Pending: Valerion|committed for review/);
  assert.equal(f.calls.filter(c=>c.method==="GET").length,0);
});
