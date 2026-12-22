import postgres from 'postgres';
import { finished } from 'node:stream/promises';
import { admit, stagingConnection } from './admission.mjs';
const connections = new Map();
function connection(caller) {
  if (!connections.has(caller)) connections.set(caller, stagingConnection(postgres, name => process.env[name], caller));
  return connections.get(caller);
}
export async function web(caller, load, request, response, getConnection = connection) {
  const deny = () => {
    if (response.headersSent) return response.destroy();
    response.setHeader('Cache-Control', 'no-store');
    response.statusCode = 503;
    response.end();
  };
  try {
    const { sql, binding } = getConnection(caller);
    return await admit(sql, binding, caller, async () => {
      await load()(request, response);
      await finished(response, { readable: false, cleanup: true });
    }, deny);
  } catch { return deny(); }
}

export async function worker(job, run, getConnection = connection) {
  const callers = { 'business-operating-periods': 'business-worker', 'standard-fx-settlement': 'standard-fx-worker' };
  if (!Object.hasOwn(callers, job)) throw Error('Unknown staging producer');
  const caller = callers[job];
  const { sql, binding } = getConnection(caller);
  return admit(sql, binding, caller, async () => {
    const receipt = await run();
    if (receipt?.ok !== true) throw Error('Staging producer needs reconciliation');
    return receipt;
  }, () => { throw Error('Staging producer held'); });
}
