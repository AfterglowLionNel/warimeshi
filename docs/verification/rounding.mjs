/* global console */
// 端数の1円を払う人が、誤差のない計算と違う件数を数える。
// 実行: node docs/verification/rounding.mjs（30秒ほど。DBもサーバーも使わない）
// 入力は毎回同じ乱数で作る。件数は、実際の利用で起きる割合ではない。
import { registerHooks } from "node:module"

// lib の TypeScript をそのまま読み込めるように、拡張子のない相対パスに .ts を補う。
registerHooks({ resolve: (name, context, next) => next(/^\.\.?\/[^.]+$/.test(name) ? `${name}.ts` : name, context) })
const { allocateYen } = await import("../../lib/utils/money.ts")
const { calculateTaxi } = await import("../../lib/utils/taxi-calculation.ts")

// 誤差のない計算。整数の比率で割り、余りの大きい人から1円ずつ配る。余りが等しければ入力順。
function exact(total, ratios) {
  const sum = ratios.reduce((a, b) => a + b, 0n), products = ratios.map(ratio => BigInt(total) * ratio)
  const amounts = products.map(product => Number(product / sum)), rests = products.map(product => product % sum)
  const extra = total - amounts.reduce((a, b) => a + b, 0)
  rests.map((rest, i) => ({ rest, i })).sort((a, b) => a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1)
    .slice(0, extra).forEach(({ i }) => { amounts[i] += 1 })
  return amounts
}
// 修正前の lib/utils/money.ts の計算。
function before(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0)
  const raw = weights.map(w => total * (w / sum)), amounts = raw.map(Math.floor)
  const remainder = total - amounts.reduce((a, b) => a + b, 0)
  const order = raw.map((v, i) => ({ i, fraction: v - amounts[i] })).sort((a, b) => b.fraction - a.fraction || a.i - b.i)
  for (let n = 0; n < remainder; n++) amounts[order[n % order.length].i] += 1
  return amounts
}

// mulberry32。32ビットの掛け算に Math.imul を使い、桁落ちで乱数が偏るのを避ける。
let seed = 20261227
const random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const int = (min, max) => min + Math.floor(random() * (max - min + 1))
if (new Set(Array.from({ length: 100000 }, random)).size < 99990) throw new Error("乱数が繰り返しています")

const differs = (a, b) => a.some((value, i) => value !== b[i])
function compare(name, count, make) {
  const result = { 計算: name, 比べた数: count, 修正前: 0, 修正後: 0 }
  for (let n = 0; n < count; n++) {
    const { total, weights, ratios, current } = make(n)
    const truth = exact(total, ratios)
    if (differs(before(total, weights), truth)) result.修正前++
    if (differs(current(), truth)) result.修正後++
  }
  return result
}

const results = [
  // 少なめ 0.5・普通 1・多め 1.5。2〜20人、1〜100,000円。
  compare("差をつける", 1_000_000, () => {
    const ratios = Array.from({ length: int(2, 20) }, () => int(1, 3)), total = int(1, 100000)
    return { total, weights: ratios.map(ratio => ratio / 2), ratios: ratios.map(BigInt), current: () => allocateYen(total, ratios) }
  }),
  // 税を、注文と「お通し・チャージ」に分ける。小計は1円から約20億円まで。
  compare("税の按分", 200_000, n => {
    const weights = [int(1, n % 2 ? 1_900_000_000 : 200000), int(0, n % 2 ? 50_000_000 : 20000)]
    const total = Math.floor((weights[0] + weights[1]) * [8, 10][n % 2] / 100)
    return { total, weights, ratios: weights.map(BigInt), current: () => allocateYen(total, weights) }
  }),
  // 降りる場所は2〜5か所、区間は0.1〜15km、1か所で1〜3人が降りる。
  ...["segment", "distance"].map(method => compare(method === "segment" ? "タクシー（区間ごと）" : "タクシー（乗った距離に比例）", 150_000, () => {
    const stops = Array.from({ length: int(2, 5) }, () => ({ tenths: int(1, 150), people: int(1, 3) }))
    const surcharge = random() < .5 ? 0 : int(1, 20) * 100, total = int(5, 200) * 100 + surcharge, meter = total - surcharge
    const passengers = stops.reduce((n, stop) => n + stop.people, 0), tenths = stops.reduce((n, stop) => n + stop.tenths, 0)
    // 修正前の lib/utils/taxi-calculation.ts と同じ式の比率
    const pricePerKm = meter / stops.reduce((n, stop) => n + stop.tenths / 10, 0), pickup = surcharge / passengers
    let left = passengers, share = 0, km = 0
    const rides = stops.map(stop => {
      share += stop.tenths / 10 * pricePerKm / left; km += stop.tenths / 10
      const ride = { share, km, riders: left }
      left -= stop.people
      return ride
    })
    const riddenKm = rides.reduce((n, ride, i) => n + ride.km * stops[i].people, 0)
    const weights = rides.map(ride => (method === "segment" ? ride.share : meter * ride.km / riddenKm) + pickup)
    // 同じ式の分母を払った整数の比率
    const all = rides.reduce((n, ride) => n * BigInt(ride.riders), 1n)
    let shared = 0n, distance = 0
    const cumulative = stops.map((stop, i) => ({ shared: shared += BigInt(stop.tenths) * all / BigInt(rides[i].riders), distance: distance += stop.tenths }))
    const ridden = cumulative.reduce((n, at, i) => n + at.distance * stops[i].people, 0)
    const ratios = cumulative.map(at => method === "segment"
      ? at.shared * BigInt(meter) * BigInt(passengers) + BigInt(surcharge) * BigInt(tenths) * all
      : BigInt(meter) * BigInt(at.distance) * BigInt(passengers) + BigInt(surcharge) * BigInt(ridden))
    const each = values => stops.flatMap((stop, i) => Array(stop.people).fill(values[i]))
    return { total, weights: each(weights), ratios: each(ratios), current: () => calculateTaxi({
      mode: "segments", settings: { baseKm: 1, basePrice: 0, perKmPrice: 0, pickupFee: 0 },
      input: { splitMethod: method, segmentMeterFare: String(meter), segmentEqualSurcharge: String(surcharge), segments: stops.map((stop, i) => ({ id: String(i), name: "", distanceKm: stop.tenths / 10, dropCount: stop.people })) },
    }).passengers.flatMap((p, i) => Array.from({ length: stops[i].people }, (_, n) => p.amount + (n < p.extraYenCount ? 1 : 0))) }
  })),
]
console.table(results)
