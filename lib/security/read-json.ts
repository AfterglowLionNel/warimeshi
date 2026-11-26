/** Bound JSON bodies even when Content-Length is missing or untrustworthy. */
export async function readJson(request: Request, maxBytes = 1_048_576): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > maxBytes || !request.body) return null
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  let expired = false
  const timer = setTimeout(() => { expired = true; void reader.cancel().catch(() => {}) }, 15_000)
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (expired) return null
      if (done) break
      length += value.byteLength
      if (length > maxBytes) { await reader.cancel(); return null }
      chunks.push(value)
    }
    const bytes = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch { return null }
  finally { clearTimeout(timer); reader.releaseLock() }
}
