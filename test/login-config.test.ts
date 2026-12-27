import { describe, expect, it } from "vitest"
import { readLoginConfig } from "@/lib/auth/login-config"

const google = {
  AUTH_GOOGLE_ID: "123-example.apps.googleusercontent.com",
  AUTH_GOOGLE_SECRET: "example-google",
}
const line = { AUTH_LINE_ID: "123456", AUTH_LINE_SECRET: "example-line" }

describe("login providers", () => {
  it("keeps guest access independent from provider configuration", () => {
    expect(readLoginConfig({})).toStrictEqual({
      google: undefined,
      line: undefined,
      liffClientId: undefined,
    })
  })

  it.each([
    undefined,
    "",
    "   ",
    "undefined",
    "null",
    "your-google-client-id.apps.googleusercontent.com",
    "build-only-google-id",
  ])("does not enable Google with an absent or template ID (%s)", id => {
    const config = readLoginConfig({ ...google, ...line, AUTH_GOOGLE_ID: id })
    expect(config.google).toBeUndefined()
    expect(config.line).toBeDefined()
  })

  it("requires each provider's own secret even if the other provider is ready", () => {
    for (const secret of [
      undefined,
      "  ",
      "your-google-client-secret",
      "build-only-google-secret",
    ]) {
      expect(
        readLoginConfig({ ...google, ...line, AUTH_GOOGLE_SECRET: secret }).google,
      ).toBeUndefined()
    }
    const config = readLoginConfig({
      ...google,
      ...line,
      AUTH_LINE_SECRET: "your-line-channel-secret",
    })
    expect(config.google).toBeDefined()
    expect(config.line).toBeUndefined()
  })

  it("trims configuration and enables only the web clients with both values", () => {
    const config = readLoginConfig({
      ...google,
      ...line,
      AUTH_GOOGLE_ID: " " + google.AUTH_GOOGLE_ID + " ",
    })
    expect(config.google).toEqual({
      clientId: google.AUTH_GOOGLE_ID,
      clientSecret: google.AUTH_GOOGLE_SECRET,
    })
    expect(config.line).toEqual({
      clientId: line.AUTH_LINE_ID,
      clientSecret: line.AUTH_LINE_SECRET,
    })
    expect(config.liffClientId).toBeUndefined()
  })

  it("keeps LIFF verification gated on its flag and channel ID independently of web login", () => {
    const config = readLoginConfig({ LINE_ENABLED: "1", AUTH_LINE_ID: line.AUTH_LINE_ID })
    expect(config.line).toBeUndefined()
    expect(config.liffClientId).toBe(line.AUTH_LINE_ID)
    expect(
      readLoginConfig({ LINE_ENABLED: "1", AUTH_LINE_ID: "your-line-channel-id" }).liffClientId,
    ).toBeUndefined()
  })
})
