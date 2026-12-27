import type { ReactNode } from "react"

export type FaqItem = {
  question: string
  answer: string
  answerNode?: ReactNode
}

interface FaqSectionProps {
  heading?: string
  description?: string
  items: FaqItem[]
  jsonLdId?: string
  className?: string
}

export function FaqSection({
  heading = "よくある質問",
  description,
  items,
  jsonLdId,
  className = "",
}: FaqSectionProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(item => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  }

  return (
    <section className={className} aria-labelledby={jsonLdId ?? "faq-heading"}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <h2 id={jsonLdId ?? "faq-heading"} className="title-2 mb-1 mt-5">
        {heading}
      </h2>
      {description && <p className="note">{description}</p>}
      {items.map(item => (
        <div key={item.question} className="border-b border-border py-4">
          <h3 className="font-semibold mb-2">{item.question}</h3>
          <div className="pb-1 text-[15px]">{item.answerNode ?? <p>{item.answer}</p>}</div>
        </div>
      ))}
    </section>
  )
}
