# FRD-021 Local private Market connection

An isolated Supabase instance applied all 503 migrations from `dfcca4a51a11d3a048dd1d6c51075ea83f14bad1`, migration tree `1f428bb129f93d57a4e06cb34654024bc1f88e3c`. It ran PostgreSQL 17.6.1.143, PostgREST 14.14 and Realtime 2.112.6. The existing private sender returned HTTP 202 through the gateway. Both authorized synthetic class sessions received version 2, exact revision `9007199254740995`, and public tickers `ECO.B` and `NOVA`. A different class and a public channel with the same name received no event. [Publisher payload](../../../../../backend/src/domains/game-realtime/gamePrivateStockTick.ts).

The project’s local schema owner granted the fixture receiver schema usage. The receiver could read authorized messages, its broadcast write was denied, and the Data API could not assume the role. The provider rejected the wrong class, issuer, audience and purpose, plus expired tokens and tokens beyond the fixture’s 60-second limit. Revocation rejected a fresh join immediately. The existing channel received one update through the provider’s cached permission until renewal reevaluated admission and closed it. The same-class Staff channel continued receiving updates. A separate seven-second admission expired without renewal and could not reconnect. The channel closed 773 ms after the token’s expiry in this run. [Provider behavior](https://supabase.com/docs/guides/realtime/authorization#updating-rls-policies).

The local gateway initially produced HTTP 500 when the private sender sent only the API-key header for the configured JWT-based service key. Commit `ed2732392c52d7da4c39ebaf82b4e747581839e2` supplies the same JWT in the explicit Bearer header. Opaque API keys continue through the API-key header. The regression checks both header forms, preserves the private target and rejects redirects. The focused backend suite passed 142 checks. The disposable project was stopped and the matching container, volume and network list was empty. [Private sender](../../../../../backend/src/platform/supabase/supabaseRealtimeBroadcastTransport.ts) · [Provider broadcast API](https://supabase.com/docs/guides/realtime/broadcast#broadcast-using-the-rest-api).

The local WebSocket used synthetic claims and the provider’s JSON wire protocol. The separately verified scoped HTTP bracket continues to supply the class and revision for future handover. Managed receiving-role access, the trusted Player and Staff admission issuer, hosted request volume and costs, and connected browser handover and reconnect still require the matching protected environment. Keep the preview setting disabled pending those checks. [Scoped snapshots and receiving policy](private-market-admission-prerequisite.md).

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd021-local-socket/run.jWy8ke/socket.json` | `5e2b2a3930facb7c6f5711bd788b3eed02c3f8166075ff6c608aa05d5f2745a8` |
| `frd021-local-socket/run.jWy8ke/images.txt` | `97ceaf249d6af39b641247584fdd000fed856e32746cfa46b38c747ab8f81f8f` |
| `frd021-local-socket/run.jWy8ke/applied.txt` | `e072751bfcd18b4fee9952d51656cc76922a87aa9b6473d4376095c7bd2b560f` |
| `frd021-local-socket/run.jWy8ke/schema-owner-grant.log` | `7de3ae24cb7770ffef92a6e27753b55c07661dafc51b329bc82b636f18cf5623` |
| `frd021-local-socket/run.jWy8ke/residual-resources.txt` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `frd021-local-socket/run.jWy8ke/inputs.sha256` | `8d5d1c834fdd962d05fba82ef88d5697e1c1c2730b796071dd4b03eadd5d0272` |
| `frd021-local-socket/header-green.log` | `6cf2852e54aed22a70ec81f4c2a2eb2cf1d8abec12ce1e22bdb6971b53feb78f` |
