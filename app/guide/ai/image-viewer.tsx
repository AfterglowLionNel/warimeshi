"use client"

import Image from "next/image"
import { useState, type ReactNode } from "react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import "./image-viewer.css"

export function ImageViewer({
  src,
  width,
  height,
  alt,
  title,
  children,
  className,
}: {
  src: string
  width: number
  height: number
  alt: string
  title: string
  children: ReactNode
  className?: string
}) {
  const [zoom, setZoom] = useState(false)
  return (
    <Dialog onOpenChange={() => setZoom(false)}>
      <DialogTrigger asChild>
        <button type="button" className={className} aria-label={title + "を拡大"}>
          {children}
        </button>
      </DialogTrigger>
      <DialogContent className="guide-lightbox guide-image" aria-describedby={undefined}>
        <DialogTitle>{title}</DialogTitle>
        <div className="guide-zoom" role="region" aria-label={title} tabIndex={0}>
          <button
            type="button"
            aria-label={zoom ? "全体を表示する" : "さらに拡大する"}
            data-zoom={zoom}
            onClick={() => setZoom(!zoom)}
          >
            <Image src={src} width={width} height={height} alt={alt} unoptimized />
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
