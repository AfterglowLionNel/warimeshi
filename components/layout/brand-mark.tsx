import Image from "next/image"

export function BrandMark({ size = 32 }: { size?: number }) {
  return <Image src="/icon.svg" width={size} height={size} alt="" aria-hidden="true" unoptimized />
}
