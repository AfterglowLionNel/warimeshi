import type { ReactNode } from "react"

// 小さな横長の挿絵。見出しと一緒に置き、操作や金額の意味は本文で伝える。
const ink = "#362b20"
const amber = "#f5ac36"
const light = "#fffefa"
const red = "#c5472b"
const blue = "#233b56"

function Drawing({
  children,
  viewBox = "0 0 136 80",
  className = "",
  size,
}: {
  children: ReactNode
  viewBox?: string
  className?: string
  size?: { width: number; height: number }
}) {
  return (
    <svg
      {...size}
      viewBox={viewBox}
      aria-hidden="true"
      className={className}
      fill="none"
      stroke={ink}
      strokeWidth="2.35"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

export function TaxiArt({ width }: { width?: number } = {}) {
  const size = width ? { width, height: Math.round((width * 68) / 148) } : undefined
  return (
    <Drawing viewBox="0 0 148 68" size={size}>
      <path d="M4 61h136m-7-29h11m-6 9h8m-15 9h6" strokeWidth="1.8" />
      <path d="m65 13 1-7q0-2 3-2h11q3 0 3 2l2 7" fill={light} />
      <path d="M71 8h7" stroke={amber} strokeWidth="3" />
      <path d="M9 52v-8q0-8 8-10l20-3L56 15q4-3 12-3h39q9 0 12 7l7 15 3 6v12Z" fill={blue} />
      <path
        d="m42 31 17-13q3-2 6-2h5l-2 15Zm32 0 1-15h25l1 15Zm32 0-2-15h4q5 0 7 5l5 10Z"
        fill="#e5eee9"
        strokeWidth="1.8"
      />
      <path d="M81 27l6-7m2 7 4-5M55 27l5-4" stroke={light} strokeWidth="3.5" />
      <path d="M36 33v-4h-3m39 5v17m33-17v6M46 37l-1 12h48" strokeWidth="1.4" />
      <path d="M12 40h10l4-6-10 1z" fill="#ffdb81" strokeWidth="1.6" />
      <path d="m121 33 5 1 3 9h-6z" fill="#dd6343" strokeWidth="1.6" />
      <path d="M30 33h88m-59 5h6m12 0h6" stroke="#f9f2df" strokeWidth="1.65" />
      <path d="M8 47h8v4H8m115-4h7v4h-7" fill={light} strokeWidth="1.5" />
      {[31, 108].map(x => (
        <g key={x}>
          <circle cx={x} cy="52" r="9" fill="#262a2c" />
          <circle cx={x} cy="52" r="5.3" fill={light} strokeWidth="1.8" />
          <circle cx={x} cy="52" r="1.9" fill={blue} stroke="none" />
        </g>
      ))}
    </Drawing>
  )
}

function Mug() {
  return (
    <>
      <path d="M22 11h7q9 0 9 9v8q0 10-12 10h-5v-6h5q6 0 6-5v-7q0-4-6-4h-4Z" fill={light} />
      <path d="M0 5h26v36q0 4-4 4H5q-5 0-5-4z" fill={amber} />
      <path
        d="M1 11C-5 9-2 0 4 1q3-6 10-2 8-4 11 2c7-1 7 12 1 12h-9v4a3 3 0 0 1-6 0v-5Z"
        fill={light}
      />
      <path d="M6 21v14m7-11v11m7-17v17" stroke="#ffdf92" strokeWidth="3" />
      <path d="M2 40h22" strokeWidth="1.4" />
    </>
  )
}

export function CheersArt() {
  return (
    <Drawing>
      <g transform="translate(64 20) rotate(18) scale(-1.04 1.04)">
        <Mug />
      </g>
      <g transform="translate(72 20) rotate(-17) scale(1.04)">
        <Mug />
      </g>
      <path d="M68 3v8M54 6l5 6m21-6-5 6" stroke={red} strokeWidth="3" />
      <path d="M14 73h106" strokeWidth="1.8" />
    </Drawing>
  )
}

function Plate({ children }: { children: ReactNode }) {
  return (
    <>
      <path d="M0 0q3 16 34 16T68 0Z" fill="#ebdfc9" />
      <ellipse cx="34" cy="0" rx="34" ry="12" fill={light} />
      <ellipse cx="34" cy="0" rx="28" ry="8" stroke={blue} strokeWidth="1.6" />
      {children}
    </>
  )
}

export function TableArt() {
  return (
    <Drawing viewBox="0 0 250 120">
      <path
        d="M8 76c-1-24 56-36 116-36s118 13 118 36v5c0 21-54 34-118 34S8 101 8 81Z"
        fill="#edac54"
      />
      <ellipse cx="125" cy="76" rx="117" ry="34" fill="#ffdfa0" />
      <path
        d="m25 77 28 1m117 20 15-1M52 93l14 1m-3-36 12-1m151 21-7 1"
        stroke="#ba7029"
        strokeWidth="1.6"
      />
      <g transform="translate(52 17) scale(-.94 .94)">
        <Mug />
      </g>
      <g transform="translate(191 18) scale(.92)">
        <Mug />
      </g>
      <g transform="translate(86 59)">
        <Plate>
          <path d="M11 2q-1-7 4-9l1-7 7 3 4-5 6 3 4-5 5 7 7-3 2 6 6 3-1 9Z" fill="#7f9852" />
          <g fill="#de8136">
            <path d="M21-5q-5-8 4-11 7-7 13 0 9 0 6 10l-9 6Z" />
            <path d="M32 2q-1-10 9-10 7-6 11 2 8 5-1 11H37Z" />
            <path d="M14 4q-3-6 2-10 9-7 15-1 6 1 4 10-11 7-21 1Z" />
          </g>
          <path d="m21-3 3-2m16 4 5-3M30-13l1-1" stroke="#ffdda0" strokeWidth="3" />
          <path d="M10-4q-1-9 7-12l8 10Z" fill="#ffda50" />
        </Plate>
      </g>
      <g transform="translate(44 76) scale(.7)">
        <Plate>
          <path d="m10 1 9-14h32l6 12-8 7H18Z" fill="#fff5cd" />
          <path d="m18 5 7-12h30M19-13l6 6" />
          <path d="M28-14l7 4m-1-8 6 5m5-5-4 6" stroke="#567640" strokeWidth="4" />
        </Plate>
      </g>
      <g transform="translate(163 76) scale(.78)">
        <Plate>
          <path d="M11-1q0-9 11-7 2-8 10-4 4-7 12-2 6-3 10 6 4 10-7 12-26 5-36-5Z" fill="#98b662" />
          <path d="m18-4 9 3m6-6 10-2m-7 10 13-4" strokeWidth="2.6" />
        </Plate>
      </g>
      {[81, 124].map((x, index) => (
        <g key={x} transform={`translate(${x} 82)`}>
          <path d="M14 20v5h14v-5" fill="#be5933" />
          <path d="M0 1q1 21 21 21T42 1Z" fill={index ? "#de7143" : "#fff8db"} />
          <ellipse cx="21" cy="1" rx="21" ry="5" fill="#fff8df" />
          <path
            d="M4 2q-1-5 4-6 3-6 9-4 6-6 12 0 9-1 9 10q-13 6-34 0Z"
            fill="#fffefa"
            strokeWidth="1.8"
          />
          <path d="M13-2h2m4-3 3 1m5 3 2-1" strokeWidth="1.5" />
        </g>
      ))}
      <path d="m169 94 36-6m-34 11 37-8" stroke="#a14e25" strokeWidth="2.4" />
      <path d="M103 32q-5-5-2-9m14 7q-6-7-1-13m14 12q-4-5 0-10" strokeWidth="2.1" />
    </Drawing>
  )
}

export function CalculatorArt() {
  return (
    <Drawing viewBox="0 0 136 80">
      <path d="M10 73h116" strokeWidth="1.8" />
      <g transform="translate(69 10) rotate(12 20 30)">
        <path d="M0 0h44v54l-5-3-6 3-5-3-5 3-6-3-5 3-7-3-5 3Z" fill="#fff8dd" />
        <path d="M8 10h26M8 18h9m10 0h8M8 25h10m9 0h8M8 35h27m-9 7h9" strokeWidth="2" />
      </g>
      <g transform="translate(22 8) rotate(-8 22 31)">
        <rect x="0" y="3" width="51" height="59" rx="5" fill={blue} />
        <rect width="51" height="59" rx="5" fill={amber} />
        <rect x="7" y="7" width="37" height="13" rx="2" fill={light} />
        {[0, 1, 2].map(y =>
          [0, 1, 2, 3].map(x => (
            <rect
              key={x}
              x={7 + 10 * x}
              y={26 + 10 * y}
              width="7"
              height="7"
              rx="1.5"
              strokeWidth="1.8"
              fill={x === 3 ? red : light}
            />
          )),
        )}
      </g>
    </Drawing>
  )
}

export function TicketArt({ stack = false }: { stack?: boolean }) {
  return (
    <Drawing>
      <path d="M10 73h116" strokeWidth="1.8" />
      {stack && <path d="m16 18 53-9 8 51-52 10Z" fill={amber} />}
      <g transform="translate(33 10) rotate(-6 26 26)">
        <rect x="2" y="3" width="53" height="57" rx="4" fill={stack ? blue : amber} />
        <rect width="53" height="56" rx="4" fill={light} />
        <path d="M9 14h35M9 23h15m12 0h8M9 31h11m16 0h8M9 41h35m-13 7h13" />
        <path d="M17 6v-9h19v9Z" fill={red} />
      </g>
      <g transform="translate(98 13) rotate(23)">
        <path d="M0 0h11v47L5 60 0 47Z" fill="#ffcf79" />
        <path d="M0 0h11v9H0z" fill={red} />
        <path d="M0 47h11M5 13v30M4 56h2" />
      </g>
    </Drawing>
  )
}

export function TalkArt() {
  return (
    <Drawing viewBox="0 0 136 80">
      <path d="M14 72h107" strokeWidth="1.8" />
      <g transform="translate(24 5) rotate(-7 20 33)">
        <rect width="40" height="66" rx="7" fill={blue} />
        <rect x="4" y="5" width="32" height="53" rx="4" fill={light} strokeWidth="1.5" />
        <path d="M17 62h6" stroke={light} strokeWidth="1.3" />
        <path d="M10 14h11m-11 34h9m-9-6h15" strokeWidth="1.65" />
      </g>
      <path d="M57 11h52q7 0 7 7v26q0 7-7 7H76L64 62V51h-7q-7 0-7-7V18q0-7 7-7Z" fill={amber} />
      <path d="M60 23h22m18 0h7M60 32h15m25 0h7" />
      <path d="M60 41h47" stroke={red} strokeWidth="3" />
    </Drawing>
  )
}

export function PhotoArt() {
  return (
    <Drawing viewBox="0 0 136 80">
      <g transform="translate(24 16) rotate(-10 24 22)">
        <path d="M0 0h48v45l-5-3-5 4-4-4-6 4-6-4-6 4-6-4-5 4-5-3Z" fill="#fff6d8" />
        <path d="M8 9h30M8 18h13m10 0h9m-32 7h16m7 0h9M8 34h32" />
      </g>
      <g transform="translate(68 6) rotate(8 19 33)">
        <rect width="39" height="67" rx="7" fill={blue} />
        <rect x="4" y="5" width="31" height="54" rx="4" fill={light} strokeWidth="1.5" />
        <path d="M16 63h7" stroke={light} strokeWidth="1.3" />
        <path d="M10 23v-5h5m9 0h5v5m0 13v5h-5m-9 0h-5v-5" stroke={red} strokeWidth="1.85" />
        <path d="M15 26h9m-9 5h9m-9 5h4" strokeWidth="1.65" />
        <circle cx="20" cy="50" r="4.5" fill={amber} strokeWidth="1.7" />
      </g>
      <path d="M14 72h107" strokeWidth="1.8" />
    </Drawing>
  )
}
