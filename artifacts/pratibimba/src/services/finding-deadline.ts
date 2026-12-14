export function isFindingOverdue(report: { status?: string; correctiveActionDueOn?: string }, today?: string) {
  if (report.status === "closed" || !report.correctiveActionDueOn) return false;
  const localDay = today || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
  return localDay > report.correctiveActionDueOn;
}
