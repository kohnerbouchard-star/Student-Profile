import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { ADMIN_V2_FIXTURE_ADMIN_ID as ADMIN, ADMIN_V2_FIXTURE_GAME_ID as GAME, ADMIN_V2_FIXTURE_PERMISSIONS as PERMISSIONS, createAdminV2FixtureSession, startAdminV2FixtureServer } from "./admin-v2-browser-fixture-server.mjs";
import { BUSINESS_SUPERVISION_FIELDS as FIELDS, BUSINESS_SUPERVISION_LABELS as LABELS } from "../admin/v2/src/routes/business/BusinessSupervisionModel.js";
const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = process.env.ADMIN_V2_EVIDENCE_DIR || "/tmp/admin-business-supervision-evidence";
const KEY = "biz_" + "a".repeat(32);
const PRIVATE = "30000000-0000-4000-8000-000000000003";
const EXACT_SALES_ROWS = [
  {
    public_key: `spr_${"a".repeat(32)}`, offer_key: "Current offer", canonical_item_key: "NRC precision component", quantity: "1",
    unit_price: "99999999999999.9900", gross_revenue: "99999999999999.9900", cost_of_goods_sold: "99999999999999.9999",
    gross_margin: "-0.0099", currency_code: "NRC", cost_currency_code: "NRC", completed_at: "2026-09-17T21:59:59.123456Z",
  },
  {
    public_key: `spr_${"b".repeat(32)}`, offer_key: "Recorded comparison", canonical_item_key: "NRC comparison component", quantity: "1",
    unit_price: "99999999999999.9800", gross_revenue: "99999999999999.9800", cost_of_goods_sold: "0.0000",
    gross_margin: "99999999999999.9800", currency_code: "NRC", cost_currency_code: "NRC", completed_at: "2026-09-17T21:59:58.123456Z",
  },
  {
    public_key: `spr_${"c".repeat(32)}`, offer_key: "Compatibility evidence", canonical_item_key: "LUM precision component", quantity: "1",
    unit_price: null, gross_revenue: "5.0000", cost_of_goods_sold: null, gross_margin: "0.0000",
    currency_code: "LUM", cost_currency_code: "LUM", completed_at: "2026-09-17T21:59:58.123456Z",
  },
];
mkdirSync(OUT,{recursive:true});
const business = { public_key:KEY, legal_name:"한강 Robotic Manufacturing Cooperative — "+ "Long name ".repeat(8), entity_type:"llc", country_code:"TST", currency_code:"ECO", status:"active", capitalization:"9007199254740993.123456789123456789", reputation_score:80, failure_count:0, operational_readiness:"unknown", owner_player_id:PRIVATE };
function payload(empty=false, exactSales=false) {
  const result = { business, supervision: { schemaVersion:1, readOnly:true, businessKey:KEY, generatedAt:"2026-09-17T22:00:00Z", healthFlags:["unpaid-tax-evidence"],
    sections:Object.fromEntries(Object.entries(FIELDS).map(([name,fields])=>[name, {
      status:empty?"empty":"ready", truncated:name==="activity",
      rows:empty?[]:[{...Object.fromEntries(fields.map(key=>[key,key==="status"?"active":key.includes("amount")?"9007199254740993.123456789123456789":key.includes("currency")||key==="currencyCode"?"ECO":key.includes("name")||key.includes("Name")?"精密 "+ "Evidence ".repeat(12):"1"])),
        player_id:PRIVATE, metadata:{secret:"POISON"}, held_amount:PRIVATE,
      }],
    }])),
  } };
  if (exactSales) result.supervision.sections.sales.rows = EXACT_SALES_ROWS;
  return result;
}
const fixture = await startAdminV2FixtureServer({repositoryRoot:ROOT});
const browser = await chromium.launch({headless:true,...(process.env.PHASE13_CHROMIUM_PATH ? {executablePath:process.env.PHASE13_CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]}: {})});
const checks=[];
async function runtime(viewport,scenario) {
  const context=await browser.newContext({viewport,reducedMotion:"reduce",colorScheme:"dark"});
  await context.addCookies([{name:"admin-v2-scenario",value:"ready",url:fixture.origin},{name:"admin-v2-run",value:randomUUID(),url:fixture.origin}]);
  const session=createAdminV2FixtureSession("ready");
  if(scenario==="permission") session.permissions=PERMISSIONS.filter(p=>p!=="business.manage");
  await context.addInitScript(({session})=>{
    sessionStorage.setItem("econovaria.admin.auth.v1",JSON.stringify(session));
    localStorage.setItem("econovaria.device.v1","a0000000-0000-4000-8000-00000000000a");
  },{session});
  const page=await context.newPage();
  const errors=[]; const requests=[]; let detailAttempts=0; let listAttempts=0;
  let releaseDetail; const detailGate=new Promise(resolve=>{releaseDetail=resolve;});
  const firstDirectory = Promise.withResolvers();
  page.on("pageerror",error=>errors.push(error.message));
  await page.route(/\/(?:api\/admin|functions\/v1\/web-session-api\/proxy)\//,async route=>{
    const request=route.request(); const url=new URL(request.url());
    if(scenario==="permission"&&url.pathname.endsWith("/session/bootstrap")) {
      await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({data:{
        admin:{id:ADMIN,displayName:"Administrator",role:"game_admin"},
        activeGame:{id:GAME,name:"Phase 13",status:"active"},games:[{id:GAME,name:"Phase 13",status:"active"}],
        permissions:session.permissions,roles:["game_admin"],adminRole:"game_admin",
      },error:null})}); return;
    }
    if(!url.pathname.includes("/businesses")) return route.continue();
    requests.push({method:request.method(),path:url.pathname});
    assert.equal(request.method(),"GET");
    assert.ok(url.pathname.includes("/games/"+GAME+"/businesses"));
    assert.equal(request.headers()["x-econovaria-game-id"], GAME);
    assert.equal(request.headers().authorization, undefined);
    const detail=url.pathname.endsWith("/"+KEY);
    if(detail) detailAttempts++; else listAttempts++;
    if (!detail && scenario === "reentry" && listAttempts === 1) {
      await firstDirectory.promise;
      await route.fulfill({ json: { data: { businesses: [] } } });
      return;
    }
    if(detail&&scenario==="loading") await detailGate;
    if((scenario==="failed"&&!detail&&listAttempts===1)||(scenario==="retry"&&detail&&detailAttempts===1)||(scenario==="stale"&&!detail&&listAttempts>1)){
      await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({code:"UPSTREAM_UNAVAILABLE",message:"SELECT service_role POISON "+PRIVATE})});return;
    }
    await route.fulfill({status:200,contentType:"application/json",headers:{"cache-control":"no-store"},body:JSON.stringify({
      data:detail?payload(scenario==="emptySections", scenario==="sales-precision"):{businesses:scenario==="empty"?[]:[business]},
    })});
  });
  await page.goto(fixture.origin+"/admin/v2.html?game="+GAME+"#business",{waitUntil:"domcontentloaded"});
  return { context, page, errors, requests, releaseDetail, firstDirectory };
}
async function overflow(page) {
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true,"page overflow");
}
async function privacy(page) {
  const text=await page.locator(".admin-business-route, .admin-drawer").evaluateAll(nodes=>nodes.map(n=>n.outerHTML).join("\n"));
  assert.doesNotMatch(text,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|POISON|service_role|owner_player_id|player_id/i);
}

async function verifySalesReceiptPrecision(viewport) {
  const { page, context, requests, errors } = await runtime(viewport, "sales-precision");
  try {
    await page.getByText("See which businesses are open and where they need attention. You can’t make changes here.", { exact: true }).waitFor();
    const opener = page.getByRole("button", { name: "Details", exact: true });
    await opener.waitFor();
    const directoryScreenshot = `business-directory-copy-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(OUT, directoryScreenshot), animations: "disabled" });
    await opener.press("Enter");
    const drawer = page.getByRole("dialog");
    const description = "Business details for this class. View only.";
    await drawer.getByText(description, { exact: true }).waitFor();
    assert.equal(await drawer.evaluate((element) =>
      document.getElementById(element.getAttribute("aria-describedby"))?.textContent), description);
    await drawer.getByLabel("Supervision section", { exact: true }).selectOption("sales");
    const salesNote = drawer.getByText("Sale and cost amounts appear in their recorded currencies.", { exact: true });
    await salesNote.scrollIntoViewIfNeeded();
    const copyScreenshot = `business-sales-copy-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(OUT, copyScreenshot), animations: "disabled" });
    const table = drawer.getByRole("table", { name: "Store sales receipts", exact: true });
    const rows = table.locator("tbody tr");
    const measures = [];
    for (const [index, fields] of [
      { unit_price: "99999999999999.9900", gross_revenue: "99999999999999.9900", cost_of_goods_sold: "99999999999999.9999", gross_margin: "-0.0099", currency_code: "NRC", cost_currency_code: "NRC" },
      { unit_price: "99999999999999.9800", gross_revenue: "99999999999999.9800", cost_of_goods_sold: "0.0000", gross_margin: "99999999999999.9800", currency_code: "NRC", cost_currency_code: "NRC" },
      { unit_price: "Not available", gross_revenue: "5.0000", cost_of_goods_sold: "Not available", gross_margin: "0.0000", currency_code: "LUM", cost_currency_code: "LUM" },
    ].entries()) {
      for (const [key, text] of Object.entries(fields)) {
        const cell = rows.nth(index).locator(`[data-column="${key}"]`);
        assert.equal(await cell.textContent(), text);
        await cell.scrollIntoViewIfNeeded();
        const geometry = await cell.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const { left, right } = range.getBoundingClientRect();
          const cellBox = element.getBoundingClientRect();
          return { left, right, cellLeft: cellBox.left, cellRight: cellBox.right };
        });
        assert.ok(geometry.left >= 0 && geometry.right <= viewport.width + 1
          && geometry.left >= geometry.cellLeft && geometry.right <= geometry.cellRight + 1, JSON.stringify({ key, geometry }));
        measures.push({ row: index + 1, key, text, ...geometry });
      }
    }
    await rows.first().locator('[data-column="gross_margin"]').scrollIntoViewIfNeeded();
    const screenshot = `business-sales-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: path.join(OUT, screenshot), animations: "disabled" });
    await overflow(page);
    await privacy(page);
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    assert.equal(await opener.evaluate((node) => node === document.activeElement), true);
    const listPath = `/functions/v1/web-session-api/proxy/games/${GAME}/businesses`;
    assert.deepEqual(requests, [{ method: "GET", path: listPath }, { method: "GET", path: `${listPath}/${KEY}` }]);
    assert.deepEqual(errors, []);
    checks.push({ viewport: `${viewport.width}x${viewport.height}`, scenario: "sales-precision", status: "pass", requests, measures, screenshot, copyScreenshot, directoryScreenshot });
  } finally {
    await context.close();
  }
}

try {
  for (const viewport of [{ width: 320, height: 568 }, { width: 1024, height: 540 }]) {
    await verifySalesReceiptPrecision(viewport);
  }
  const returning = await runtime({ width: 1024, height: 540 }, "reentry");
  try {
    const { page, firstDirectory, requests, errors } = returning;
    await page.locator('.admin-business-route[data-admin-v2-state="initial-loading"]').waitFor();
    const path = `/functions/v1/web-session-api/proxy/games/${GAME}/businesses`;
    if (!requests.length) await page.waitForRequest((request) => new URL(request.url()).pathname === path);
    await page.getByRole("link", { name: "Overview", exact: true }).first().click();
    await page.getByRole("heading", { level: 1, name: "Overview", exact: true }).waitFor();
    await page.getByRole("link", { name: "Business Oversight", exact: true }).first().click();
    const details = page.getByRole("button", { name: "Details", exact: true });
    await details.waitFor();
    firstDirectory.resolve();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await details.count(), 1);
    assert.deepEqual(requests, Array(2).fill({ method: "GET", path }));
    assert.deepEqual(errors, []);
    checks.push({ viewport: 1024, scenario: "reentry", status: "pass" });
  } finally {
    returning.firstDirectory.resolve();
    await returning.context.close();
  }

  for(const viewport of [{width:1440,height:1000},{width:390,height:844}]) {
    for(const scenario of ["ready","empty","emptySections","failed","retry","stale","loading","permission"]) {
      const {context,page,errors,requests,releaseDetail}=await runtime(viewport,scenario);
      try {
        if(scenario==="permission") {
          await page.getByText("Your administrator session does not include the permission required for this destination.").waitFor();
          assert.equal(requests.length,0);
        } else if(scenario==="empty") {
          await page.getByText("No businesses yet",{exact:true}).waitFor();
        } else {
          if(scenario==="failed") {
            await page.getByRole("button",{name:"Retry Business",exact:true}).click();
          }
          const opener=page.getByRole("button",{name:"Details",exact:true}).first();
          await opener.waitFor();
          if(scenario==="stale") {
            await page.locator('[data-business-action="refresh"]').click();
            await page.locator('.admin-business-route[data-admin-v2-state="stale"]').waitFor();
          }
          await opener.click();
          const dialog=page.getByRole("dialog");
          await dialog.waitFor();
          if(scenario==="loading") {
            await page.getByLabel("Loading authoritative Business detail").waitFor();
            await page.keyboard.press("Escape");
            await dialog.waitFor({ state: "hidden", timeout: 5000 });
            releaseDetail();
            await page.waitForTimeout(100);
            assert.equal(await page.getByRole("dialog").count(),0,"late detail reopened drawer");
          } else {
            if(scenario==="retry") await page.getByRole("button",{name:"Retry detail",exact:true}).click();
            const selector=dialog.getByLabel("Supervision section",{exact:true});
            await selector.waitFor();
            assert.equal(await dialog.evaluate(node=>node.contains(document.activeElement)),true,"detail refresh lost keyboard focus");
            if(scenario==="emptySections") await dialog.getByText("No recorded evidence",{exact:true}).waitFor();
            if(scenario==="ready") {
              for(const [name,title] of Object.entries(LABELS)) {
                await selector.selectOption(name);
                await dialog.getByRole("heading",{name:title,exact:true}).waitFor();
                await privacy(page);
                await overflow(page);
              }
              await selector.selectOption("checking");
              assert.ok((await dialog.innerText()).includes("9007199254740993.123456789123456789"));
              assert.ok((await dialog.locator(".admin-business-detail__grid").innerText()).includes("9007199254740993.123456789123456789 ECO"));
              await page.screenshot({path:path.join(OUT,"business-"+viewport.width+".png"),fullPage:true});
              await selector.focus();
              for(let tab=0;tab<12;tab++) {
                await page.keyboard.press("Tab");
                assert.equal(await dialog.evaluate(node=>node.contains(document.activeElement)),true,"focus escaped drawer");
              }
              assert.equal(await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches),true);
            }
            await page.keyboard.press("Escape");
            await dialog.waitFor({ state: "hidden", timeout: 5000 });
            assert.equal(await page.getByRole("dialog").count(),0,"read-only selector should not trigger unsaved warning");
            assert.equal(await opener.evaluate(node=>node===document.activeElement),true,"opener focus not restored");
          }
        }
        await overflow(page); await privacy(page);
        assert.deepEqual(errors,[]);
        assert.ok(requests.every(r=>r.method==="GET"));
        checks.push({viewport:viewport.width,scenario,status:"pass"});
      } catch (error) {
        const diagnostic = await page.evaluate(() => ({
          dialogs: [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].map(node => ({
            role: node.getAttribute("role"), title: node.querySelector("h2")?.textContent?.slice(0,60),
            hidden: node.closest(".admin-dialog")?.hidden,
            inert: node.closest(".admin-dialog")?.inert,
            open: node.closest(".admin-dialog")?.dataset.open,
          })),
          activeTag: document.activeElement?.tagName,
          activeName: document.activeElement?.getAttribute("name"),
        }));
        checks.push({viewport:viewport.width,scenario,status:"fail",error:String(error),diagnostic});
        throw error;
      } finally {releaseDetail();await context.close();}
    }
  }
} finally {
  writeFileSync(path.join(OUT,"results.json"),JSON.stringify({checks},null,2)+"\n");
  await browser.close(); await fixture.close();
}
console.log(JSON.stringify({status:"pass",checks},null,2));
