// Some clients pin the input schema from the day the connector was added.
// Keep accepting that exact count field on the old MCP calls, without advertising
// a headcount to new clients or accepting one on the web API.
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function withoutFixedCount(value: Record<string, unknown>) {
  const { coverCount, ...settings } = value
  if (
    typeof coverCount !== "number" ||
    !Number.isInteger(coverCount) ||
    coverCount < 0 ||
    coverCount > 10000
  )
    return value
  return coverCount === 0 &&
    typeof settings.coverUnitPrice === "number" &&
    settings.coverUnitPrice > 0 &&
    settings.coverUnitPrice <= 10_000_000 &&
    Number.isInteger(settings.coverUnitPrice)
    ? { ...settings, coverUnitPrice: 0 }
    : settings
}

export function compatibleCall(body: unknown): unknown {
  if (
    !record(body) ||
    body.method !== "tools/call" ||
    !record(body.params) ||
    !record(body.params.arguments)
  )
    return body
  const params = body.params
  const args = body.params.arguments
  let next = args
  if (
    (params.name === "calculate_taxi" || params.name === "save_taxi_split") &&
    (args.splitMethod === "segment" || args.splitMethod === "distance")
  ) {
    next = { ...args }
    delete next.splitMethod
  } else if (
    params.name === "create_bill" &&
    record(args.billing) &&
    "coverCount" in args.billing
  ) {
    next = { ...args, billing: withoutFixedCount(args.billing) }
  } else if (params.name === "preview_bill_settings" || params.name === "update_bill_settings") {
    next = withoutFixedCount(args)
  }
  return next === args ? body : { ...body, params: { ...params, arguments: next } }
}
