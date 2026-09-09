export function settlementSettingsKey(value: {
  payerId?: string; splitMode?: string; memberWeights?: Record<string, string>;
  exemptMemberId?: string | null;
  funAdjustment?: { type: string; targetMemberId?: string; amount?: number };
}) {
  return JSON.stringify([
    value.payerId || "", value.splitMode || "equal",
    Object.entries(value.memberWeights || {}).filter(([, weight]) => weight !== "normal").sort(([a], [b]) => a.localeCompare(b)),
    value.exemptMemberId || null,
    value.funAdjustment?.type || "none",
    value.funAdjustment?.type !== "none" ? value.funAdjustment?.targetMemberId || null : null,
    value.funAdjustment?.type !== "none" ? value.funAdjustment?.amount || null : null,
  ])
}
