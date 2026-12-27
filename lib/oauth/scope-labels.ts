export const scopeTitles = {
  offline_access: "ログインし直さずに連携を続ける",
  "bills.read": "会計と注文を読む",
  "bills.write": "会計・注文・参加者を変更する",
  "settlement.write": "精算を確定し、支払いを記録する",
} as const

export function scopeTitle(scope: string) {
  return Object.hasOwn(scopeTitles, scope) ? scopeTitles[scope as keyof typeof scopeTitles] : scope
}
