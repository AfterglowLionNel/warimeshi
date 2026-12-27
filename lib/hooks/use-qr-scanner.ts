"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/** Camera permissions may resolve after a dialog closes. The generation owns every stream and frame. */
export function useQrScanner(onRead: (value: string) => boolean) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const generation = useRef(0)
  const frame = useRef<number | null>(null)
  const busy = useRef(false)
  const decoder = useRef<typeof import("jsqr").default | null>(null)
  const onReadRef = useRef(onRead)
  const [isScanning, setIsScanning] = useState(false)
  const [cameraLoading, setCameraLoading] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  useEffect(() => {
    onReadRef.current = onRead
  }, [onRead])

  const stopCamera = useCallback(() => {
    generation.current += 1
    busy.current = false
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
    stream.current?.getTracks().forEach(track => track.stop())
    stream.current = null
    setIsScanning(false)
    setCameraLoading(false)
  }, [])

  const startCamera = async () => {
    if (busy.current) return
    busy.current = true
    const attempt = ++generation.current
    setCameraLoading(true)
    setCameraError(null)
    try {
      decoder.current = (await import("jsqr")).default
      if (generation.current !== attempt) return
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      })
      if (generation.current !== attempt) {
        media.getTracks().forEach(track => track.stop())
        return
      }
      if (document.hidden) {
        media.getTracks().forEach(track => track.stop())
        stopCamera()
        return
      }
      stream.current = media
      setIsScanning(true)
    } catch (error) {
      if (generation.current !== attempt) return
      const permission = error instanceof Error && error.name === "NotAllowedError"
      setCameraError(
        permission
          ? "カメラは許可されていません。招待リンク・コードを入力して参加できます。"
          : "カメラを開始できません。再試行するか、招待リンク・コードを入力してください。",
      )
      stopCamera()
    } finally {
      if (generation.current === attempt) setCameraLoading(false)
    }
  }

  useEffect(() => {
    const video = videoRef.current
    if (!isScanning || !video || !stream.current) return
    const attempt = generation.current
    video.srcObject = stream.current
    let lastRead = 0
    const scan = (time: number) => {
      if (generation.current !== attempt) return
      const canvas = canvasRef.current
      const context = canvas?.getContext("2d", { willReadFrequently: true })
      try {
        if (
          canvas &&
          context &&
          decoder.current &&
          video.readyState >= video.HAVE_ENOUGH_DATA &&
          time - lastRead >= 100
        ) {
          lastRead = time
          const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight))
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
          context.drawImage(video, 0, 0, canvas.width, canvas.height)
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
          const code = decoder.current(pixels.data, pixels.width, pixels.height, {
            inversionAttempts: "dontInvert",
          })
          if (code && onReadRef.current(code.data)) {
            stopCamera()
            return
          }
        }
        frame.current = requestAnimationFrame(scan)
      } catch {
        setCameraError("QRコードを読み取れません。招待リンク・コードを入力して参加できます。")
        stopCamera()
      }
    }
    void video
      .play()
      .then(() => {
        if (generation.current === attempt) frame.current = requestAnimationFrame(scan)
      })
      .catch(() => {
        if (generation.current !== attempt) return
        setCameraError("カメラ映像を表示できません。招待リンク・コードを入力してください。")
        stopCamera()
      })
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      video.srcObject = null
    }
  }, [isScanning, stopCamera])

  useEffect(() => {
    const hide = () => {
      if (document.hidden) stopCamera()
    }
    document.addEventListener("visibilitychange", hide)
    return () => {
      document.removeEventListener("visibilitychange", hide)
      stopCamera()
    }
  }, [stopCamera])
  return { videoRef, canvasRef, isScanning, cameraLoading, cameraError, startCamera, stopCamera }
}
