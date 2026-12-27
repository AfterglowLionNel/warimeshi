import { describe, expect, it } from "vitest"
import { safeSitePath } from "@/lib/line/safe-path"

describe("safeSitePath", () => {
  it("keeps paths inside the site", () => {
    expect(safeSitePath("/group/table/abc#menu")).toBe("/group/table/abc#menu")
    expect(safeSitePath("/group?x=1")).toBe("/group?x=1")
  })
  it("refuses values a browser would turn into another site", () => {
    for (const value of [
      "//evil.example",
      "/\\evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "/.//evil.example",
      "https://evil.example",
      "evil",
      "",
      null,
    ]) {
      expect(safeSitePath(value)).toBeNull()
    }
  })
})
