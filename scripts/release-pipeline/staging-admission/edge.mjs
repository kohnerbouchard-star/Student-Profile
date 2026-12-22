import { acquire, unavailable } from './admission.mjs';

// Install as the outermost listener in an isolated staging bundle. Existing
// gateway adapters still wrap the original business handler on its first use.
export function serveStagingEdge(caller, connect, load) {
  const serve = Deno.serve.bind(Deno);
  let business;
  async function capture() {
    let listener;
    const original = Deno.serve;
    try {
      Deno.serve = handler => {
        if (listener || typeof handler !== 'function') throw Error('Unexpected Edge entry point');
        listener = handler;
      };
      await load();
      if (!listener) throw Error('Missing Edge listener');
      return listener;
    } finally {
      Deno.serve = original;
    }
  }
  return serve(async (request, info) => {
    try {
      const { sql, binding } = connect();
      const finish = await acquire(sql, binding, caller);
      business ??= capture();
      const response = await (await business)(request, info);
      if (!response.body) {
        await finish();
        return response;
      }
      const reader = response.body.getReader();
      // A cancelled or failed response can leave work outstanding. Only EOF
      // confirms completion. Never clear an uncertain lease on disconnect.
      let cancelled = false;
      const body = new ReadableStream({
        async pull(controller) {
          const { done, value } = await reader.read();
          if (cancelled) return;
          if (done) {
            await finish();
            controller.close();
          } else {
            controller.enqueue(value);
          }
        },
        cancel(reason) {
          cancelled = true;
          return reader.cancel(reason);
        }
      });
      return new Response(body, response);
    } catch {
      return unavailable();
    }
  });
}
