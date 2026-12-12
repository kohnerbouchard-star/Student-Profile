# FRD-108/113/207/302 Mounted Staff item reward authoring

Staff authored both an item-only Contract and a mixed cash and item Contract through the installed editor. **Item rewards** searches the selected class’s canonical Store catalog and shows names and quantities separately from **Listed items** for submissions. Each test created a draft, reloaded the form, saved a text edit, removed the whole item plan, reopened it, added the item with quantity two and used the existing Publish action. The unrelated edit omitted item changes. The explicit removal sent an empty item list and retained independent cash terms. The browser used the public Store key. [Staff form](../../../../../admin/v2/src/routes/contracts/ContractForm.js) · [Shared item picker](../../../../../admin/v2/src/routes/contracts/ContractItemRequirements.js).

The options read and atomic save retain the existing Contracts permission and class. The new database entry point delegates to the existing Contract mutation. It validates the exact scoped Store listing and quantity inside that transaction and retains the submitted order. The browser checks the reward options marker and the exact saved fields before confirming item authoring. The guarded backend proof passed wrong-class and unavailable-item controls, exact replay after catalog retirement, and deliberate preservation of untouched older rewards. The mounted Admin cases covered invalid quantities, retired rewards and a class switch while the first catalog read was pending. [Options owner](../../../../../backend/src/domains/contracts/infrastructure/supabaseStaffContractItemOptions.ts) · [Atomic authoring migration](../../../../../backend/supabase/migrations/20261212231006_add_staff_contract_item_reward_authoring_v1.sql).

Player saw **2 × Workshop sensor board** before acceptance. The installed written review recovered the existing submission after a lost reply, revised it and recorded one approval. Staff issued the configured reward once. Each Player received two owned and available units, the reservation stayed at three units and the selected class’s stock fell by two. The item-only journey did not post cash. Each mixed Contract credited **HWC 5.25** to Checking with one linked credit and its accounting offset. Banking and the retained Inventory receipt matched the exact recorded result after route changes and reload. The original issuance replay returned the existing result. The other class’s stock and peer holdings stayed unchanged. [Previously configured item reward proof](installed-item-reward.md) · [Canonical issuance](../../../../../backend/supabase/migrations/20260816090000_add_contract_story_flag_rewards_v1.sql#L265).

Chromium and WebKit ran both product roles at 320 × 568 and 1024 × 540 on `869975ca0a6ae3a862d8e295b2bcae598e79890a`, tree `33defc034cd1221984b2c6a7b6d97b550156260e`. The paired local fixture used synthetic browser session envelopes and the verified scoped application handlers, PostgreSQL 17.6 and PostgREST 14.14. The official Admin suite passed 37 Chromium checks and three compact WebKit checks. The focused Admin Node set passed 43 checks. The separate fresh native replay applied all 504 application migrations, with five unavailable provider declarations omitted, and confirmed the typed writer executes only as the service role. The required Docker replay and lint and protected role acceptance remain open.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd302-mounted-reward-authoring/exact-mounted-browser.log` | `676424c55f165a2c02bc540f7610ee00694d7d07b07825fef9bbbd7b5c985917` |
| `frd302-mounted-reward-authoring/run.pAaIUq/verified-source` | `2603e6f992afba45dc9f01c8073b37172d46483e16d00c03617ab2965dc01120` |
| `frd302-mounted-reward-authoring/run.pAaIUq/source-after.git-blobs` | `4b0196f3cdfae5a72ffe2be17e8bd0988552046c4dbcb8d1857889b8c414a57a` |
| `frd302-mounted-reward-authoring/run.pAaIUq/fixture-sha256.txt` | `57b4de940774eeae36c413b1aed09c632599005206f33e001be89202b9cfb758` |
| `frd302-mounted-reward-authoring/run.pAaIUq/chromium-phone.json` | `07032b9d104dc20dcfc94ca62aea9c24353480e655a016976f4e9323761306cc` |
| `frd302-mounted-reward-authoring/run.pAaIUq/webkit-phone.json` | `39edffa95561a74073340685339321eff7c2efebd162da98db82ed4f942876c6` |
| `frd302-mounted-reward-authoring/run.pAaIUq/chromium-desktop.json` | `78aaf809864637a55f9d07ce7270e0626decf746ee0259e7b2bb0757f96a1f0a` |
| `frd302-mounted-reward-authoring/run.pAaIUq/webkit-desktop.json` | `cbe58d394f562af9bc1e9c2555087c1ab1739629ee8254fdd886e8fb4369eeec` |
| `frd302-mounted-reward-authoring/run.pAaIUq/shutdown.log` | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |
| `frd302-mounted-reward-authoring/run.pAaIUq/chromium-phone-staff-draft-reward.png` | `38542cd5a1f393f1037ee6f52a289ab7d52da238f3e73c4e262fd05625bc7de5` |
| `frd302-mounted-reward-authoring/run.pAaIUq/webkit-phone-player-issued-item.png` | `aca7e842532612dd54beb62457b8c6610c5d5d352aaa9b30cbbf1617f7114e97` |
| `frd302-mounted-reward-authoring/run.pAaIUq/webkit-desktop-banking-mixed-reward.png` | `f58ab9ace753e264d3900b61350ee9a52f920e97ed0c932adb05e72620538aae` |
| `frd302-mounted-reward-authoring/exact-full-replay.log` | `fcb3547a2c7cc74bc2122a7ec233afde9f7c7eaeac548e21822fe6596324b22d` |
| `frd302-mounted-reward-authoring/full-replay.uTtJlC/applied-files.txt` | `357f15a0e3ef2186cf91f2bc22000a49cebc1e850657099f988b658d7258345c` |
| `frd302-mounted-reward-authoring/full-replay.uTtJlC/provider-exclusions.txt` | `bf34a6bc55fd987d1a17c9199ba45070d34de0827f37036a5d42e25e9ca6912c` |
| `frd302-mounted-reward-authoring/full-replay.uTtJlC/grants.txt` | `cc71d1e49dce8f188dcd3164b557f72036e833baab46d3f6ade6a59d565199c4` |
| `frd302-mounted-reward-authoring/full-replay.uTtJlC/shutdown.log` | `ca19178a35ab4153b75b494963b66ce8243e1b94c173107c87b44d09db23652d` |
| `frd207-reward-picker/source.git-blobs` | `92d7244dc58b100eacbe1a1286dee9fd1e55ae7d5183f917442f51b288ce0fb2` |
| `frd207-reward-picker/contract-node-final.log` | `9ff5ecb2556a69e0072a2ea411c1f60fd93a65b25bd82485b5e85896eacb0e03` |
| `frd207-reward-picker/chromium-final/admin-v2-contracts-browser-results.json` | `dfa24b546465bc0e02b46b8e5b59cf3d2bdbaa8d2dfb5ba014e3d93031ed29ab` |
| `frd207-reward-picker/focused-webkit/admin-v2-contracts-browser-results.json` | `b4ff2156b432ffd9b2762e3ba6cdbabaedc7a1b7e1ef7e8b871832f6d24f08c9` |
| `frd302-staff-item-authoring-http/connected-authoring-http.log` | `105a5e2ac827acd45b335fe5e40c7f847a42557d3297db97e89c58a778ca7aa2` |
| `frd302-staff-item-authoring-http/run.NUHSwc/source-after.git-blobs` | `73c88c528b3baafa71297f5e4b15691738f26e87b807b0711cd422b3ef4e3567` |
| `frd302-staff-item-authoring-native/native-authoring-final.log` | `7f94f8245e32dcc3f251f0185d23ff2b6f149ee22d2ab812ff10e607c5f1b7a8` |
