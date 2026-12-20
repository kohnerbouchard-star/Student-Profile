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
const LAYOUTS = [360, 390, 768, 1440].flatMap((width) => [100, 200].map((text) => ({
  viewport: { width, height: width < 768 ? 844 : 1000 },
  text,
})));
const PRIVATE = "30000000-0000-4000-8000-000000000003";
mkdirSync(OUT,{recursive:true});
const business = { public_key:KEY, legal_name:"한강 Robotic Manufacturing Cooperative — "+ "Long name ".repeat(8), entity_type:"llc", country_code:"TST", currency_code:"ECO", status:"active", capitalization:"9007199254740993.123456789123456789", reputation_score:80, failure_count:0, operational_readiness:"attention", owner_player_id:PRIVATE };
function payload(empty=false) {
  return { business, supervision: { schemaVersion:1, readOnly:true, businessKey:KEY, generatedAt:"2026-09-17T22:00:00Z", healthFlags:["unpaid-tax-evidence"],
    sections:Object.fromEntries(Object.entries(FIELDS).filter(([name]) => !empty || name !== "checking").map(([name,fields])=>[name, {
      status:empty?"empty":"ready", truncated:name==="activity",
      rows:empty?[]:[{...Object.fromEntries(fields.map(key=>[key,key==="status"?"active":key.includes("amount")?"9007199254740993.123456789123456789":key.includes("currency")||key==="currencyCode"?"ECO":key.includes("name")||key.includes("Name")?"精密 "+ "Evidence ".repeat(12):"1"])),
        ...(name === "readiness" ? {
          productName: "Precision workshop parts", nextRunReady: false, bottlenecks: "material, equipment",
          plannedQuantity: 4, maxRunnableUnits: 0, materialReady: false, equipmentReady: false,
        } : {}),
        player_id:PRIVATE, metadata:{secret:"POISON"}, held_amount:PRIVATE,
      }],
    }])),
  } };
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
    const detail=url.pathname.endsWith("/"+KEY);
    if(detail) detailAttempts++; else listAttempts++;
    if(detail&&scenario==="loading") await detailGate;
    if((scenario==="failed"&&!detail&&listAttempts===1)||(scenario==="retry"&&detail&&detailAttempts===1)||(scenario==="stale"&&!detail&&listAttempts>1)){
      await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({code:"UPSTREAM_UNAVAILABLE",message:"SELECT service_role POISON "+PRIVATE})});return;
    }
    await route.fulfill({status:200,contentType:"application/json",headers:{"cache-control":"no-store"},body:JSON.stringify({
      data:detail?payload(scenario==="emptySections"):{businesses:scenario==="empty"?[]:[business, {
        ...business, public_key: "biz_" + "b".repeat(32), legal_name: "Independent Workshop",
        status: "closed", operational_readiness: "closed", country_code: "ALT",
      }]},
    })});
  });
  await page.goto(fixture.origin+"/admin/v2.html?game="+GAME+"#business",{waitUntil:"domcontentloaded"});
  return {context,page,errors,requests,releaseDetail};
}
async function overflow(page) {
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true,"page overflow");
}
async function withinWidth(locator, label) {
  const sizes = await locator.evaluateAll(nodes => nodes.map(node => [node.clientWidth, node.scrollWidth]));
  assert.ok(sizes.length && sizes.every(([client, scroll]) => scroll <= client + 1), `${label}: ${JSON.stringify(sizes)}`);
}
async function privacy(page) {
  const text=await page.locator(".admin-business-route, .admin-drawer").evaluateAll(nodes=>nodes.map(n=>n.outerHTML).join("\n"));
  assert.doesNotMatch(text,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|POISON|service_role|owner_player_id|player_id/i);
}
try {
  for (const { viewport, text } of LAYOUTS) {
    const scenarios = text === 100 && [390, 1440].includes(viewport.width)
      ? ["ready", "empty", "emptySections", "failed", "retry", "stale", "loading", "permission"]
      : ["ready"];
    for (const scenario of scenarios) {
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
          if (scenario === "ready") {
            if (text === 200) {
              await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
              assert.equal(await page.locator("html").evaluate(node => getComputedStyle(node).fontSize), "32px");
            }
            const directory = page.getByRole("table", { name: "Player businesses" });
            await directory.waitFor();
            const sort = directory.getByRole("button", { name: /Sort by Business/ });
            await sort.press("Enter");
            assert.equal(await sort.evaluate(node => node === document.activeElement), true);
            await page.getByLabel("Status", { exact: true }).selectOption("active");
            assert.equal(await directory.locator("tbody tr").count(), 1);
            await withinWidth(page.locator(".admin-business-route__catalog .admin-data-table__scroll"), "Business directory");
            await page.screenshot({ path: path.join(OUT, `business-directory-${viewport.width}-${text}.png`), animations: "disabled" });
          }
          const opener=page.getByRole("button",{name:"Details",exact:true}).first();
          await opener.waitFor();
          if(scenario==="stale") {
            await page.locator('[data-business-action="refresh"]').click();
            await page.locator('.admin-business-route[data-admin-v2-state="stale"]').waitFor();
          }
          await opener.press("Enter");
          const dialog=page.getByRole("dialog");
          await dialog.waitFor();
          if(scenario==="loading") {
            await page.getByLabel("Loading business details").waitFor();
            await page.keyboard.press("Escape");
            await dialog.waitFor({ state: "hidden", timeout: 5000 });
            releaseDetail();
            await page.waitForTimeout(100);
            assert.equal(await page.getByRole("dialog").count(),0,"late detail reopened drawer");
          } else {
            if(scenario==="retry") await page.getByRole("button",{name:"Retry detail",exact:true}).click();
            const selector=dialog.getByLabel("Business records",{exact:true});
            await selector.waitFor();
            assert.equal(await dialog.evaluate(node=>node.contains(document.activeElement)),true,"detail refresh lost keyboard focus");
            if (scenario === "emptySections") {
              await dialog.getByText("No records yet", { exact: true }).waitFor();
              await selector.selectOption("checking");
              await dialog.getByText("Records unavailable", { exact: true }).waitFor();
            }
            if(scenario==="ready") {
              await dialog.getByText("Unpaid taxes recorded", { exact: true }).waitFor();
              assert.equal(await dialog.locator("time").getAttribute("datetime"), "2026-09-17T22:00:00.000Z");
              const readiness = dialog.getByRole("table", { name: "Production readiness" });
              await readiness.getByText("Not enough materials, Not enough equipment capacity", { exact: true }).waitFor();
              const runnable = readiness.locator('[data-column="maxRunnableUnits"] .admin-data-table__record-value');
              assert.equal(await runnable.innerText(), "0");
              await readiness.locator('[data-column="bottlenecks"]').scrollIntoViewIfNeeded();
              await page.screenshot({ path: path.join(OUT, `business-readiness-${viewport.width}-${text}.png`), animations: "disabled" });
              for(const [name,title] of Object.entries(LABELS)) {
                await selector.selectOption(name);
                await dialog.getByRole("heading",{name:title,exact:true}).waitFor();
                const table = dialog.getByRole("table", { name: title });
                assert.equal(await table.locator("tbody tr").first().locator(".admin-data-table__record-label:visible").count(), FIELDS[name].length);
                await withinWidth(dialog.locator(".admin-dialog__body, .admin-data-table__scroll"), title);
                await privacy(page);
                await overflow(page);
              }
              await selector.selectOption("checking");
              assert.ok((await dialog.innerText()).includes("9007199254740993.123456789123456789"));
              assert.ok((await dialog.locator(".admin-business-detail__grid").innerText()).includes("9007199254740993.123456789123456789 ECO"));
              await dialog.locator('[data-column="posted_amount"]').scrollIntoViewIfNeeded();
              await page.screenshot({ path: path.join(OUT, `business-checking-${viewport.width}-${text}.png`), animations: "disabled" });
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
        checks.push({viewport:viewport.width,text,scenario,status:"pass"});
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
        checks.push({viewport:viewport.width,text,scenario,status:"fail",error:String(error),diagnostic});
        throw error;
      } finally {releaseDetail();await context.close();}
    }
  }
} finally {
  writeFileSync(path.join(OUT,"results.json"),JSON.stringify({checks},null,2)+"\n");
  await browser.close(); await fixture.close();
}
console.log(JSON.stringify({status:"pass",checks},null,2));
