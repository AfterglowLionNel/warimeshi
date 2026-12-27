import { CopyAction } from "@/components/layout/controls"
import { endpoint } from "@/lib/ai-setup"

/** AIアプリの入力欄の名前と、そこに入れる値。すぐ横でコピーできる。 */
export function FieldValue({ field, value }: { field: string; value: string }) {
  // URLは、幅が足りなければドメインのあとで折り返す。
  const path = value.indexOf("/", "https://".length)
  return (
    <div>
      <dt>{field}</dt>
      <dd>
        <code dir="ltr">
          {path < 0 ? (
            value
          ) : (
            <>
              {value.slice(0, path)}
              <wbr />
              {value.slice(path)}
            </>
          )}
        </code>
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
