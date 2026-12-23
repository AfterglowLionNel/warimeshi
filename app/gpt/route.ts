// Short address to type on a PC. Do not carry arbitrary query parameters over.
export function GET() {
  return new Response(null, {
    status: 307,
    headers: { Location: "/guide/ai#chatgpt", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  })
}
