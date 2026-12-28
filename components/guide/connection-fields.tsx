import { CopyAction } from "@/components/layout/controls"
import { endpoint } from "@/lib/ai-setup"

/** 入力する値。URLは、幅が足りなければドメインのあとで折り返す。 */
export function ValueText({ value }: { value: string }) {
  const path = value.indexOf("/", "https://".length)
  if (path < 0) return <code dir="ltr">{value}</code>
  return (
    <code dir="ltr">
      {value.slice(0, path)}
      <wbr />
      {value.slice(path)}
    </code>
  )
}

/** AIアプリの入力欄の名前と、そこに入れる値。すぐ横でコピーできる。 */
export function FieldValue({ field, value }: { field: string; value: string }) {
  return (
    <div>
      <dt>{field}</dt>
      <dd>
        <ValueText value={value} />
        <CopyAction
          text={value}
          subject={field}
          label="コピー"
          successLabel="コピー済み"
          className="action-link"
        />
      </dd>
    </div>
  )
}

/** ChatGPTの「カスタム MCP サーバーを追加」に入れる内容。入力欄と同じ順に並べる。 */
export function ChatGPTFields() {
  return (
    <dl className="field-values">
      <FieldValue field="名前" value="warimeshi" />
      <FieldValue field="接続" value={endpoint} />
      <div>
        <dt>認証</dt>
        <dd>
          <span>
            <b>OAuth</b> を選ぶ
          </span>
        </dd>
      </div>
    </dl>
  )
}
