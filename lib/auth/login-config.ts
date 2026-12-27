import "server-only"

type Environment = Record<string, string | undefined>

function configured(raw: string | undefined) {
  const value = raw?.trim()
  // The sample env file and Docker's build stage contain non-working credentials.
  if (
    !value ||
    /^(?:undefined$|null$|your-(?:google-client|line-channel)-|build-only-)/i.test(value)
  )
    return undefined
  return value
}

function webClient(id: string | undefined, secret: string | undefined) {
  const clientId = configured(id)
  const clientSecret = configured(secret)
  return clientId && clientSecret ? { clientId, clientSecret } : undefined
}

export function readLoginConfig(env: Environment) {
  return {
    google: webClient(env.AUTH_GOOGLE_ID, env.AUTH_GOOGLE_SECRET),
    line: webClient(env.AUTH_LINE_ID, env.AUTH_LINE_SECRET),
    // LIFF verifies an ID token with its channel ID, independently of web OAuth.
    liffClientId: env.LINE_ENABLED === "1" ? configured(env.AUTH_LINE_ID) : undefined,
  }
}

export const loginConfig = readLoginConfig(process.env)
export const webLoginAvailable = { google: !!loginConfig.google, line: !!loginConfig.line }
