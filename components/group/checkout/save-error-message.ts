/** 時間切れのときは、保存できたかどうかが分からないことを伝える。 */
export function saveErrorMessage(error: unknown) {
  return error instanceof Error && error.name !== "TimeoutError"
    ? error.message
    : "保存結果を確認できません。再読み込みして確認してください。"
}
