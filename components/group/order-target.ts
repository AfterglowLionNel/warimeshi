import type { SendTarget } from "@/lib/utils/send-once"

/** 注文の登録先。メニューからの注文と手入力の注文で使う。 */
export const ORDERS: SendTarget = {
  url: "/api/orders",
  refused: "注文を保存できませんでした。",
  unknown: "保存結果を確認できませんでした。同じ内容で再送できます。",
}
