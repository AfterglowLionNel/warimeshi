import { afterEach, describe, expect, it, vi } from "vitest"
import { extractMenu, menuProviderInfo, parseExtraction } from "@/lib/menu/provider"
import { DEFAULT_BILLING } from "@/lib/utils/billing"
import { readUploadJson, validateMenuImages } from "@/lib/menu/images"
import sharp from "sharp"

const sample = { items: [{ name: "唐揚げ 5個入り", unitPrice: 650, taxMode: "included", note: "" }] }
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe("menu extraction", () => {
  it("accepts a structured result and fenced JSON without evaluating content", () => {
    expect(parseExtraction(JSON.stringify(sample))).toEqual(sample)
    expect(parseExtraction("```json\n" + JSON.stringify(sample) + "\n```")).toEqual(sample)
    const unknown = { items: [{ name: "時価の商品", unitPrice: null, taxMode: "unknown", note: "価格を確認" }] }
    expect(parseExtraction(JSON.stringify(unknown))).toEqual(unknown)
  })
  it.each([-1, 0.5, 10000001, "500"])("rejects invented or invalid price %s", unitPrice => {
    expect(() => parseExtraction(JSON.stringify({ items: [{ ...sample.items[0], unitPrice }] }))).toThrow()
  })
  it("rejects unexpected output fields, invalid tax mode and malformed output", () => {
    expect(() => parseExtraction('{"items":[],"command":"execute"}')).toThrow()
    expect(() => parseExtraction(JSON.stringify({ items: [{ ...sample.items[0], taxMode: "auto" }] }))).toThrow()
    expect(() => parseExtraction("価格は650円です")).toThrow()
  })
  it("sends images and a constrained schema to the AI gateway", async () => {
    vi.stubEnv("MENU_AI_PROVIDER", "gateway"); vi.stubEnv("AI_GATEWAY_URL", "http://127.0.0.1:8787"); vi.stubEnv("AI_GATEWAY_TOKEN", "test-token")
    const fetcher = vi.fn().mockResolvedValue(Response.json({ output: JSON.stringify(sample) }))
    vi.stubGlobal("fetch", fetcher)
    expect(await extractMenu([{ mimeType: "image/png", dataBase64: "AAAA" }], DEFAULT_BILLING, AbortSignal.timeout(1000))).toEqual(sample)
    const [url, request] = fetcher.mock.calls[0]
    expect(url).toBe("http://127.0.0.1:8787/v1/tasks")
    const body = JSON.parse(request.body)
    expect(body).toMatchObject({ sandbox: "read-only", network: false, webSearchMode: "disabled", images: [{ mimeType: "image/png", dataBase64: "AAAA" }] })
    expect(body.outputSchema.properties.items).toBeDefined()
    expect(body).not.toHaveProperty("threadId")
  })
  it("sends image content to Sakura and validates the common result", async () => {
    vi.stubEnv("MENU_AI_PROVIDER", "sakura"); vi.stubEnv("SAKURA_AI_TOKEN", "test-token"); vi.stubEnv("SAKURA_AI_MODEL", "test-vision")
    const fetcher = vi.fn().mockResolvedValue(Response.json({ choices: [{ message: { content: JSON.stringify(sample) } }] }))
    vi.stubGlobal("fetch", fetcher)
    expect(await extractMenu([{ mimeType: "image/png", dataBase64: "AAAA" }], DEFAULT_BILLING, AbortSignal.timeout(1000))).toEqual(sample)
    expect(fetcher.mock.calls[0][0]).toBe("https://api.ai.sakura.ad.jp/v1/chat/completions")
    const body = JSON.parse(fetcher.mock.calls[0][1].body)
    expect(body.messages[0].content[1]).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } })
  })
  it("does not silently fall back on provider failure", async () => {
    vi.stubEnv("MENU_AI_PROVIDER", "gateway"); vi.stubEnv("AI_GATEWAY_URL", "http://127.0.0.1:8787"); vi.stubEnv("AI_GATEWAY_TOKEN", "test-token")
    const fetcher = vi.fn().mockResolvedValue(new Response("", { status: 429 })); vi.stubGlobal("fetch", fetcher)
    await expect(extractMenu([], DEFAULT_BILLING, AbortSignal.timeout(1000))).rejects.toThrow("利用枠")
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it("disables unavailable provider without sending a request", () => {
    vi.stubEnv("MENU_AI_PROVIDER", "unknown")
    expect(menuProviderInfo().configured).toBe(false)
  })
})

describe("menu image boundary", () => {
  it("decodes a real image, normalizes it, and strips metadata", async () => {
    const bytes = await sharp({ create: { width: 20, height: 10, channels: 3, background: "white" } }).png().toBuffer()
    const [image] = await validateMenuImages([{ mimeType: "image/png", dataBase64: bytes.toString("base64") }])
    const metadata = await sharp(Buffer.from(image.dataBase64, "base64")).metadata()
    expect(metadata.format).toBe("jpeg"); expect(metadata.width).toBe(20); expect(metadata.exif).toBeUndefined()
    await expect(validateMenuImages([{ mimeType: "image/webp", dataBase64: bytes.toString("base64") }])).rejects.toThrow("画像形式")
  })
  it("rejects malformed base64 and files pretending to be images", async () => {
    await expect(validateMenuImages([{ mimeType: "image/png", dataBase64: "!!!!" }])).rejects.toThrow()
    await expect(validateMenuImages([{ mimeType: "image/png", dataBase64: Buffer.from("not an image").toString("base64") }])).rejects.toThrow()
  })
  it("limits upload bodies even without a content-length header", async () => {
    const request = new Request("http://localhost", { method: "POST", body: " ".repeat(17 * 1024 * 1024 + 1) })
    await expect(readUploadJson(request)).rejects.toThrow("容量")
  })
})
