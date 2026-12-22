import { SoloDetail } from "@/components/solo/solo-detail"

export default async function SoloPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params
  return <SoloDetail key={sessionId} sessionId={sessionId} />
}
