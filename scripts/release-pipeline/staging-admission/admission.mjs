// Only the deployment supplies the database, release binding and principal.
export async function acquire(sql, binding, caller) {
  const [row] = await sql`select staging_admission.enter(${binding}, ${caller}) as lease`;
  return () => sql`select staging_admission.finish(${row.lease}::uuid)`;
}

export async function admit(sql, binding, caller, dispatch, denied) {
  let finish;
  try {
    finish = await acquire(sql, binding, caller);
  } catch {
    return denied();
  }
  // Uncertain completion leaves the lease for independent reconciliation.
  const result = await dispatch();
  await finish();
  return result;
}

export function stagingConnection(postgres, get, caller) {
  const name = 'STAGING_ADMISSION_URL_' + caller.toUpperCase().replaceAll('-', '_');
  const url = new URL(get(name));
  const binding = get('STAGING_ADMISSION_BINDING');
  if (url.protocol !== 'postgresql:' || url.hostname !== 'db.hyagywlfurjjscsfxhkr.supabase.co' ||
      url.username !== 'admit_' + caller || !url.password || url.pathname !== '/postgres' ||
      (url.port && url.port !== '5432') || url.search || url.hash || !/^[a-f0-9]{64}$/u.test(binding ?? '')) {
    throw Error('Staging admission unavailable');
  }
  return { sql: postgres(url.href, { port: 5432, ssl: 'verify-full', max: 1, connect_timeout: 5 }), binding };
}

export const unavailable = () => new Response(null, { status: 503, headers: { 'cache-control': 'no-store' } });
