import type { AdminRequestApplicationContext } from "./adminRequestApplicationContext.ts";
import { guardGameScopedMutation } from "./gameLifecycleOperations.ts";

type PendingLoanRow = {
  readonly public_key: string;
  readonly created_at: string;
};

const pendingReview = "pending_review";
const notificationLimit = 25;
const applicationKey = /^lna_[0-9a-f]{32}$/u;

export async function readLoanReviewNotifications(
  service: { from(table: string): any },
  game: { readonly id: string; readonly status: string },
  context: AdminRequestApplicationContext,
) {
  const mayReview = context.gameSessionId === game.id &&
    context.permissions.includes("economy.adjust") &&
    !guardGameScopedMutation({
      method: "POST",
      operationalStatus: game.status,
      suffix: "/economy/loan-applications",
    }).handled;
  if (!mayReview) {
    return {
      implementationStatus: "not_configured",
      notificationCount: 0,
      notifications: [],
    };
  }

  try {
    const { data, error, count } = await service.from("loan_applications")
      .select("public_key,created_at", { count: "exact" })
      .eq("game_session_id", context.gameSessionId)
      .eq("status", pendingReview)
      .order("created_at", { ascending: false })
      .order("public_key")
      .limit(notificationLimit);
    if (
      error || !Array.isArray(data) || !Number.isSafeInteger(count) ||
      count < 0 || data.length !== Math.min(count, notificationLimit)
    ) {
      return { implementationStatus: "unavailable" };
    }

    const notifications = (data as PendingLoanRow[]).map((row) => {
      if (!applicationKey.test(row.public_key)) {
        throw new Error("Invalid loan notification identity.");
      }
      return {
        kind: "loan_application_review",
        applicationId: row.public_key,
        title: "Loan application needs review",
        description: "Review this application in Loans.",
        createdAt: new Date(row.created_at).toISOString(),
        status: pendingReview,
      };
    });
    return {
      implementationStatus: "available",
      notificationCount: count,
      notifications,
    };
  } catch {
    return { implementationStatus: "unavailable" };
  }
}
