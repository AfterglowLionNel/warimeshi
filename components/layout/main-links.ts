import { Calculator, CarTaxiFront, Menu, NotebookPen, Utensils } from "lucide-react"

export const mainLinks = [
  { label: "グループ", href: "/group", icon: Utensils },
  { label: "タクシー", href: "/taxi", icon: CarTaxiFront },
  { label: "計算", href: "/calc", icon: Calculator },
  { label: "ソロ", href: "/solo", icon: NotebookPen },
  { label: "その他", href: "/menu", icon: Menu },
] as const
