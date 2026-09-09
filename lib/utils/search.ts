/** Normalize only the search key; keep the original names for display and storage. */
export function searchKey(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("ja").replace(/\s+/gu, " ").trim()
}
