import { ArrowRight, ArrowUpRight } from "lucide-react"
import Link from "next/link"
import { ClaudeConnect, OpenChat, useChatGPTLaunch } from "@/components/guide/ai-connect"
import { CopyAction } from "@/components/layout/controls"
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
  const { feedback, launch } = useChatGPTLaunch()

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
          <ClaudeConnect className="main-action open-provider quick-install" />
          <a className="action-link switch-entry" href="#claude-manual">
            入力されないときは手動で追加
            <ArrowRight size={15} aria-hidden />
          </a>
        </>
      ) : (
        <>
          {gpt ? (
            <div className="gpt-install">
              {feedback ? (
                <>
                  <p role="status" className="note">
                    {feedback === "copied"
                      ? "URLをコピーしました。名前をwarimeshiにして「接続」欄に貼り付けてください。"
                      : "自動コピーができませんでした。下のURLを選んでコピーしてください。"}
                  </p>
                  <a
                    className="outline-action open-provider"
                    href={provider.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    ChatGPTを開く
                    <ArrowUpRight size={16} aria-hidden />
                  </a>
                </>
              ) : (
                <a
                  className="main-action open-provider"
                  href={provider.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={launch}
                >
                  URLをコピーしてChatGPTを開く
                  <ArrowUpRight size={16} aria-hidden />
                </a>
              )}
            </div>
          ) : (
            <p>
              Claudeにログインしたら、まず
              <a href="#claude" className="guide-text-link">
                「Claudeに追加」
              </a>
              をもう一度お試しください。入力欄が空なら下のURLをコピーします。
            </p>
          )}
          <div
            className={gpt && !feedback ? "connection-value no-script-only" : "connection-value"}
            role="group"
            aria-label="接続先のURL"
          >
            <code dir="ltr">{endpoint}</code>
            <CopyAction
              text={endpoint}
              label="コピー"
              successLabel="コピー済み"
              className="action-link"
            />
          </div>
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
      <ol className="guide-steps guide-after-demo">
        {!prefilled && (
          <li>
            「{gpt ? "＋" : "＋ 追加"}」から「<strong>{provider.add}</strong>」を選びます。
          </li>
        )}
        {gpt ? (
          <>
            <li>
              名前は <strong>warimeshi</strong>
              。説明は任意です。「接続」にコピーしたURLを貼り、認証は <strong>OAuth</strong>{" "}
              を選びます。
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
              <li>「リモートMCPサーバーURL」にコピーしたURLを貼り、「続行」を押します。</li>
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
      <p className="note guide-after-demo">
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
