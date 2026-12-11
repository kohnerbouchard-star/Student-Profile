import type { EdgeSupabaseClient } from "../../../platform/supabase/edgeStaffSession.ts";

export async function resolveActivePlayerCountryCode(
  client: Pick<EdgeSupabaseClient, "from">,
  gameSessionId: string,
  playerId: string,
  { requireRead = false }: { readonly requireRead?: boolean } = {},
): Promise<string | null> {
  try {
    const assignmentResponse = await client
      .from("player_country_assignments")
      .select("country_profile_id,assigned_at")
      .eq("game_session_id", gameSessionId)
      .eq("player_id", playerId)
      .eq("status", "active")
      .order("assigned_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (assignmentResponse.error) throw new Error("Active country assignment could not be read.");
    const countryProfileId = String(assignmentResponse.data?.country_profile_id ?? "").trim();
    if (!countryProfileId) return null;

    const countryResponse = await client
      .from("country_profiles")
      .select("country_code")
      .eq("id", countryProfileId)
      .maybeSingle();
    if (countryResponse.error) throw new Error("Active country profile could not be read.");
    return String(countryResponse.data?.country_code ?? "").trim().toUpperCase() || null;
  } catch (error) {
    if (requireRead) throw error;
    return null;
  }
}
