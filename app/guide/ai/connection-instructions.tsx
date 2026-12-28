import { ArrowRight, ArrowUpRight } from "lucide-react"
import Link from "next/link"
import {
  ClaudeConnect,
  launchMessage,
  OpenChat,
  useChatGPTLaunch,
} from "@/components/guide/ai-connect"
import { ChatGPTFields, FieldValue } from "@/components/guide/connection-fields"
import { endpoint, providers, type Provider } from "@/lib/ai-setup"

export function ConnectionInstructions({
  app,
  manual,
  connected,
}: {
  app: Provider
  manual: boolean
  connected: boolean
}) {
  const provider = providers[app]
  const gpt = app === "ChatGPT"
  const prefilled = !gpt && !manual
  const { launched, launch } = useChatGPTLaunch()

  return (
    <>
      {connected && !manual ? (
        <>
          <OpenChat app={app} className="ai-choice linked" />
          <p className="note mt-3">
            このアカウントは連携済みです。新しいチャットでwarimeshiを選んでください。
          </p>
          <a className="action-link" href="#check">
            テーブルが見えるか試す
            <ArrowRight size={15} aria-hidden />
          </a>
          <Link href="/settings#apps" className="plain-action">
            許可の確認・解除
          </Link>
        </>
      ) : prefilled ? (
        <>
          <p>Claudeの追加画面に、名前と接続先が入ります。内容を確認してから追加してください。</p>
          <ClaudeConnect className="main-action open-provider" />
          <a className="action-link switch-entry" href="#claude-manual">
            入力されないときは手動で追加
            <ArrowRight size={15} aria-hidden />
          </a>
        </>
      ) : (
        <>
          {gpt ? (
            <div className="gpt-install">
              <p role="status" className="note">
                {launched && launchMessage[launched]}
              </p>
              <a
                className={launched ? "outline-action open-provider" : "main-action open-provider"}
                href={provider.url}
                target="_blank"
                rel="noopener noreferrer"
                // 名前をコピーしたあとに、URLで上書きしない。
                onClick={launched ? undefined : launch}
              >
                {launched ? "ChatGPTを開く" : "URLをコピーしてChatGPTを開く"}
                <ArrowUpRight size={16} aria-hidden />
              </a>
            </div>
          ) : (
            <p>
              Claudeにログインしたら、まず
              <a href="#claude" className="guide-text-link">
                「Claudeに追加」
              </a>
              をもう一度お試しください。入力欄が空のときは、次の手順で追加します。
            </p>
          )}
          {gpt && (
            <noscript>
              <a
                href={provider.url}
                className="outline-action"
                target="_blank"
                rel="noopener noreferrer"
              >
                ChatGPTのプラグインを開く
              </a>
            </noscript>
          )}
          {!gpt && (
            <a
              className="outline-action open-provider"
              href={provider.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {app}の{provider.menu}を開く
              <ArrowUpRight size={16} aria-hidden />
            </a>
          )}
        </>
      )}
      {(!connected || manual) && (
        <p className="note install-trust">
          注文の共有はアクセスを許可してから始まります。設定でいつでも解除できます。
        </p>
      )}
      <ol className="guide-steps">
        {!prefilled && (
          <li>
            「{gpt ? "＋" : "＋ 追加"}」から「<strong>{provider.add}</strong>」を選びます。
          </li>
        )}
        {gpt ? (
          <>
            <li>
              次の内容を入力します。「説明」は任意です。
              <ChatGPTFields />
            </li>
            <li>
              注意事項を読み、同意できたらチェックを入れます。「プラグインとして作成」を押し、表示されたツールを確認します。
            </li>
          </>
        ) : (
          <>
            {prefilled ? (
              <li>
                接続先が <bdi className="verify-host">{endpoint}</bdi>{" "}
                であることを確認し、「続行」が出たら押します。
              </li>
            ) : (
              <li>
                次のURLを貼り付け、「続行」を押します。
                <dl className="field-values">
                  <FieldValue field="リモートMCPサーバーURL" value={endpoint} />
                </dl>
              </li>
            )}
            <li>
              名前は <strong>warimeshi</strong>、サインインは <strong>OAuth</strong>{" "}
              を確認します。登録方法を聞かれたら「自動登録（DCR）」を選びます。
            </li>
            <li>
              「追加」を押し、一覧のwarimeshiで「接続」を選びます。すでに追加済みなら「接続」から始めます。
            </li>
          </>
        )}
      </ol>
      <p className="note">
        追加できないときは、{gpt ? "プランと作成権限" : "追加上限と組織の設定"}を
        <a
          className="guide-text-link"
          href={provider.help}
          target="_blank"
          rel="noopener noreferrer"
        >
          {app}の公式ヘルプ
        </a>
        で確認してください。
      </p>
      <noscript>
        <p>
          Claudeで自動入力されない場合は、「コネクタ」の「＋
          追加」からカスタムコネクタを追加します。上記のURLを貼り付けて続行し、名前はwarimeshi、認証はOAuth、自動登録を選んで接続します。
        </p>
      </noscript>
    </>
  )
}
