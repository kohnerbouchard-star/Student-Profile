const PRODUCTION_DB_ORIGIN = "https://cgiukdjwicykrmtkhudh.supabase.co";
const CLEAN_STAGING_DB_ORIGIN = "https://hyagywlfurjjscsfxhkr.supabase.co";
const PRODUCTION_RESET_URL = "https://econovaria.vercel.app/auth/reset-password.html";
const CLEAN_STAGING_PREVIEW = /^econovaria-staging-clean-[a-z0-9]{9}-econovaria\.vercel\.app$/u;

export function recoveryDestination(
  databaseOrigin: string,
  configuredBrowserOrigin?: string,
): { resetUrl: string; signInUrl: string } | null {
  if (databaseOrigin === PRODUCTION_DB_ORIGIN) {
    return {
      resetUrl: PRODUCTION_RESET_URL,
      signInUrl: "https://econovaria.vercel.app/?mode=admin",
    };
  }
  if (databaseOrigin !== CLEAN_STAGING_DB_ORIGIN || !configuredBrowserOrigin) {
    return null;
  }
  try {
    const raw = configuredBrowserOrigin.trim();
    const target = new URL(raw);
    if (
      target.protocol !== "https:" ||
      !CLEAN_STAGING_PREVIEW.test(target.hostname) ||
      target.username || target.password || target.port ||
      (raw !== target.origin && raw !== target.origin + "/")
    ) return null;
    return {
      resetUrl: new URL("/auth/reset-password.html", target.origin).href,
      signInUrl: new URL("/?mode=admin", target.origin).href,
    };
  } catch {
    return null;
  }
}
