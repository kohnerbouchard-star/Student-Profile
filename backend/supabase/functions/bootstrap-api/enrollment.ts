// Only a short-lived control-plane binding may supply the review destination.
export function enrollmentOrigin(request: Request, read: (key: string) => string, now = Date.now()): string | null {
  if (!["POST", "OPTIONS"].includes(request.method) ||
    !/^\/(?:functions\/v1\/)?bootstrap-api\/staff\/signup(?:\/resend)?$/u.test(new URL(request.url).pathname) ||
    !/^https:\/\/hyagywlfurjjscsfxhkr\.supabase\.co\/?$/u.test(read("SUPABASE_URL"))) return null;
  const raw = read("ECONOVARIA_STAGING_ENROLLMENT");
  if (!raw) return null;
  try {
    const binding = JSON.parse(raw);
    if (binding?.projectId !== "prj_QPRd2543XxG322QQPc0ldpZ4egNY" ||
      !/^dpl_[a-zA-Z0-9]+$/u.test(binding.deploymentId) ||
      !/^[a-f0-9]{40}$/u.test(binding.commit) ||
      !Number.isSafeInteger(binding.expires) || binding.expires <= now || binding.expires > now + 3600000 ||
      !/^https:\/\/econovaria-staging-clean-[a-z0-9]{9}-econovaria\.vercel\.app$/u.test(binding.origin) ||
      binding.origin !== request.headers.get("origin")) return null;
    return binding.origin;
  } catch {
    return null;
  }
}
