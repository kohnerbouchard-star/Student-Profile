// Local Deno listener using the same outer wrapper as the staging overlay.
import postgres from 'postgres';
import { serveStagingEdge } from './edge.mjs';
const env = name => Deno.env.get(name);
const sql = postgres({ path: env('PGHOST')+'/.s.PGSQL.5432', database: 'postgres', username:'admit_edge-player-api' });
const serve = Deno.serve.bind(Deno);
Deno.serve = handler => serve({hostname:'127.0.0.1',port:0,onListen: a=>console.log(a.port)},handler);
serveStagingEdge('edge-player-api',()=>({sql,binding:env('FIXTURE_BINDING')}),async () => {
  await Deno.writeTextFile(env('PGHOST')+'/imports','import\n',{append:true});
  Deno.serve(async request => {
    await Deno.writeTextFile(env('PGHOST')+'/dispatches','hit\n',{append:true});
    if (request.headers.get('authorization') !== 'Bearer local-fixture') return new Response(null, { status: 401 });
    if (new URL(request.url).pathname === '/busy') await new Promise(()=>{});
    return new Response('business');
  });
});
