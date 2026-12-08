/** warimeshi のロゴ（お椀を2つ並べた線が W になる形）。正本は assets/warimeshi.svg。 */
export function BrandMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className={className}>
      <rect width="512" height="512" rx="112" fill="#F4A63A" />
      <g fill="none" stroke="#3A2418" strokeWidth="48" strokeLinecap="round" strokeLinejoin="round">
        <path d="M108 150 V236 A74 74 0 0 0 256 236 V150" />
        <path d="M256 236 A74 74 0 0 0 404 236 V150" />
        <path d="M120 396 H392" />
      </g>
    </svg>
  )
}
