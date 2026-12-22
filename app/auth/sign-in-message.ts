export function signInMessage(error: string | undefined) {
  switch (error) {
    case "AccessDenied":
      return "ログインは完了していません。続けるには、使うアカウントを選んでもう一度お試しください。"
    case "OAuthAccountNotLinked":
    case "AccountNotLinked":
      return "同じメールアドレスで登録済みのアカウントがあります。前回と同じ方法でログインしてください。"
    case "Verification":
    case "MissingCSRF":
    case "InvalidCheck":
      return "ログインの有効期限が切れたか、確認に必要な情報が見つかりません。Cookieを有効にしてやり直してください。"
    case "Configuration":
      return "現在ログインを利用できません。時間をおいてから、もう一度お試しください。"
    case "user_not_found":
      return "このアカウントを見つけられませんでした。前回と同じ方法でログインし直してください。"
    default:
      return "通信を確認して、もう一度ログインしてください。"
  }
}
