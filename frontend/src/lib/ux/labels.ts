/** The words people read in place of the values the server sends. */
const roles: Record<string, string> = { OWNER: "Owner", EDITOR: "Editor", MANAGER: "Manager", VIEWER: "Viewer (can look, not change)" };
const severities: Record<string, string> = { HIGH: "Urgent", MEDIUM: "Soon", LOW: "Good to know" };
const alertKinds: Record<string, string> = {
  ANOMALY: "Unusual spending",
  PROFIT_LEAK: "Costs and profit",
  RUNWAY: "Cash",
  WORKFORCE: "Team",
  INVENTORY: "Stock",
};
const alertStatuses: Record<string, string> = { OPEN: "Open", DISMISSED: "Dismissed", RESOLVED: "Solved" };

/** "PENDING_REVIEW" becomes "Pending review". */
export function plainWords(value: string) {
  const words = value.replace(/[_-]+/g, " ").trim().toLowerCase();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(/\b(ai|hr|csv|pdf)\b/gi, (word) => word.toUpperCase());
}

export const roleLabel = (value: string) => roles[value] ?? plainWords(value);
export const severityLabel = (value: string) => severities[value] ?? plainWords(value);
export const alertKindLabel = (value: string) => alertKinds[value] ?? plainWords(value);
export const alertStatusLabel = (value: string) => alertStatuses[value] ?? plainWords(value);
