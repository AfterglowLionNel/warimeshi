"use client"
import { useRef } from "react"
import { MemberList } from "./detail/member-list"
import { OrderEntry, type DisplayOrder } from "./detail/order-entry"
import { OrderEditor, removeOrder } from "./detail/order-editor"
import { SiteHeader } from "@/components/layout/site-header"
import { CheersArt } from "@/components/layout/illustrations"
import { normalizeNumber } from "@/components/layout/controls"
import "./table.css"

import { billingSettings, calculateBill } from "@/lib/utils/billing"
import { BillBreakdown } from "./bill-breakdown"
import { BillingEditor } from "./billing-editor"
import { MenuOrderPad } from "./menu-order-pad"
import { ViewSwitch, type GroupView } from "./detail/view-switch"
import { AddOrderDialog } from "./detail/add-order-dialog"
import { TotalCard } from "./detail/total-card"
import { sharedOrderSource } from "@/lib/utils/shared-order"

import { useRouter } from "next/navigation"

import type React from "react"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import type { Order, Table, TableMember, User } from "@/lib/types/group"
import { useTableEvents } from "@/lib/hooks/use-table-events"
import { PaymentTracker } from "./payment-tracker"
import { formatCurrency } from "@/lib/utils/format"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  ArrowLeft,
  ArrowUpDown,
  Camera,
  Car,
  Check,
  Copy,
  Crown,
  List,
  Lock,
  LockOpen,
  Plus,
  Radio,
  Search,
  Settings,
  Share2,
  Sparkles,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { InviteQRCode } from "./invite-qr-code"
import { InviteShareButton } from "./invite-share-button"
import { getGuestToken } from "@/lib/guest/guest-session"
import { useFunAdjustmentRoulette, type RouletteResult } from "./use-fun-adjustment-roulette"

interface TableDetailClientProps {
  table: Table
  currentUser: User
  currentMembership: TableMember
  initialMembers: (TableMember & { user?: User })[]
  initialOrders: (Order & { member?: TableMember })[]
  isGuestUser?: boolean
}

type SortField = "display_name" | "unit_price" | "quantity" | "created_at"
type SortDirection = "asc" | "desc"

type ApiUser = {
  id: string
  email?: string | null
  nickname?: string | null
  isAdmin?: boolean
  is_admin?: boolean
  createdAt?: string
  created_at?: string
  updatedAt?: string
  updated_at?: string
}

type ApiTableMember = {
  id: string
  tableId?: string
  table_id?: string
  userId?: string | null
  user_id?: string | null
  displayName?: string
  display_name?: string
  isMaster?: boolean
  is_master?: boolean
  isGuest?: boolean
  is_guest?: boolean
  addedByUserId?: string | null
  added_by_user_id?: string | null
  joinedAt?: string
  joined_at?: string
  user?: ApiUser
}

type ApiOrder = {
  sourceUnitPrice?: number | null
  sourceQuantity?: number | null
  menuItemId?: string | null
  id: string
  tableId?: string
  table_id?: string
  memberId?: string
  member_id?: string
  createdByUserId?: string | null
  created_by_user_id?: string | null
  itemName?: string | null
  item_name?: string | null
  unitPrice?: number
  unit_price?: number
  quantity: number
  lineTotal?: number
  line_total?: number
  isShared?: boolean
  is_shared?: boolean
  sharedGroupId?: string | null
  shared_group_id?: string | null
  deletedAt?: string | null
  deleted_at?: string | null
  createdAt?: string
  created_at?: string
  updatedAt?: string
  updated_at?: string
  member?: ApiTableMember
}

type ApiListResponse<T> = {
  data?: T[]
}

type FunAdjustmentType =
  | "none"
  | "remainder_roulette"
  | "lucky_discount"
  | "organizer_bonus"
  | "full_burden_roulette"

type FunAdjustment = {
  type: FunAdjustmentType
  targetMemberId?: string
  amount?: number
}

const ITEMS_PER_PAGE = 10
const MEMBER_COLORS = ["#e0f2fe", "#fef9c3", "#ede9fe", "#dcfce7", "#f1f5f9", "#ffe4e6", "#dbeafe", "#fee2e2"]

function normalizeFunAdjustment(value: unknown): FunAdjustment {
  if (!value || typeof value !== "object") return { type: "none" }

  const raw = value as Partial<FunAdjustment>
  const validTypes: FunAdjustmentType[] = [
    "none",
    "remainder_roulette",
    "lucky_discount",
    "organizer_bonus",
    "full_burden_roulette",
  ]
  const type = raw.type && validTypes.includes(raw.type) ? raw.type : "none"
  if (type === "none") return { type: "none" }

  return {
    type,
    targetMemberId: typeof raw.targetMemberId === "string" ? raw.targetMemberId : undefined,
    amount: typeof raw.amount === "number" && Number.isFinite(raw.amount) ? raw.amount : undefined,
  }
}

// Helper to map API response (camelCase) to component format (snake_case)
function mapMemberFromApi(m: ApiTableMember): TableMember & { user?: User } {
  return {
    id: m.id,
    table_id: m.tableId ?? m.table_id ?? "",
    user_id: m.userId ?? m.user_id ?? null,
    display_name: m.displayName ?? m.display_name ?? "",
    is_master: m.isMaster ?? m.is_master ?? false,
    is_guest: m.isGuest ?? m.is_guest ?? false,
    added_by_user_id: m.addedByUserId ?? m.added_by_user_id ?? null,
    joined_at: m.joinedAt ?? m.joined_at ?? "",
    user: m.user ? {
      id: m.user.id,
      firebase_uid: m.user.id,
      email: m.user.email ?? null,
      nickname: m.user.nickname ?? null,
      is_admin: m.user.isAdmin ?? m.user.is_admin ?? false,
      created_at: m.user.createdAt ?? m.user.created_at ?? "",
      updated_at: m.user.updatedAt ?? m.user.updated_at ?? "",
    } : undefined,
  }
}

function mapOrderFromApi(o: ApiOrder): Order & { member?: TableMember } {
  return {
    id: o.id,
    table_id: o.tableId ?? o.table_id ?? "",
    member_id: o.memberId ?? o.member_id ?? "",
    created_by_user_id: o.createdByUserId ?? o.created_by_user_id ?? null,
    item_name: o.itemName ?? o.item_name ?? null,
    unit_price: o.unitPrice ?? o.unit_price ?? 0,
    quantity: o.quantity,
    line_total: o.lineTotal ?? o.line_total ?? 0,
    source_unit_price: o.sourceUnitPrice,
    source_quantity: o.sourceQuantity,
    menu_item_id: o.menuItemId,
    is_shared: o.isShared ?? o.is_shared ?? false,
    shared_group_id: o.sharedGroupId ?? o.shared_group_id ?? null,
    deleted_at: o.deletedAt ?? o.deleted_at ?? null,
    created_at: o.createdAt ?? o.created_at ?? "",
    updated_at: o.updatedAt ?? o.updated_at ?? "",
    member: o.member ? mapMemberFromApi(o.member) : undefined,
  }
}

function getApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {}
  const guestToken = getGuestToken()
  if (guestToken) {
    headers["X-Guest-Token"] = guestToken
  }
  return headers
}

export function TableDetailClient({
  table,
  currentUser,
  currentMembership,
  initialMembers,
  initialOrders,
  isGuestUser: _isGuestUser = false,
}: TableDetailClientProps) {
  const router = useRouter()
  const isTableOwner = table.owner_user_id === currentUser.id
  // 精算の確定は幹事だけ。幹事のアカウントが消えた会計では、参加者が確定できる。
  const canSettle = isTableOwner || !table.owner_user_id

  const [members, setMembers] = useState(initialMembers)
  const [orders, setOrders] = useState(initialOrders)
  const [billing, setBilling] = useState(() => billingSettings(table.billing_settings))
  const [billingVersion, setBillingVersion] = useState(table.billing_version ?? 0)
  // 受け取り先（幹事が書く）と、記録ページのリンク（共有中のときだけ）
  const [payeeNote, setPayeeNote] = useState<string | null>(null)
  const [payeeDraft, setPayeeDraft] = useState("")
  const [payeeSaving, setPayeeSaving] = useState(false)
  const [lastPayeeNote, setLastPayeeNote] = useState("")
  const [recordToken, setRecordToken] = useState<string | null>(null)
  const payeeLoaded = useRef(false)
  const [menuRefresh, setMenuRefresh] = useState(0)
  const [isCopied, setIsCopied] = useState(false)
  // リデザイン用 UI 状態
  const [inviteOpen, setInviteOpen] = useState(false)
  const [addOrderOpen, setAddOrderOpen] = useState(false)

  const [filterMember, setFilterMember] = useState<string>("__all__")
  const [searchQuery, setSearchQuery] = useState("")
  const [sortField, setSortField] = useState<SortField>("created_at")
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc")
  const [currentPage, setCurrentPage] = useState(1)

  const [editing, setEditing] = useState<DisplayOrder | null>(null)
  const [syncFailed, setSyncFailed] = useState(false)
  const syncCounter = useRef(0)

  // 表示の切り替え（注文 / メニュー / お会計）。戻るボタンで戻れるよう、ハッシュに持つ。
  const [view, setView] = useState<GroupView>("orders")
  const [cartCount, setCartCount] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [showOrderFilters, setShowOrderFilters] = useState(false)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const viewKey = `wm-view:${table.id}`
  useEffect(() => {
    const fromHash = (): GroupView | null => window.location.hash === "#checkout" ? "checkout" : window.location.hash === "#menu" ? "menu" : null
    // ハッシュが無いときは、この会計で最後に開いていた表示に戻す。
    let remembered: GroupView = "orders"
    try { const saved = sessionStorage.getItem(viewKey); if (saved === "menu" || saved === "checkout") remembered = saved } catch { /* 覚えていなくても動く */ }
    setView(fromHash() ?? (window.location.hash ? "orders" : remembered))
    const sync = () => setView(fromHash() ?? "orders")
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [viewKey])
  const goToView = useCallback((next: GroupView) => {
    if (typeof window === "undefined") return
    const newHash = next === "orders" ? "" : `#${next}`
    window.history.pushState(null, "", window.location.pathname + window.location.search + newHash)
    try { sessionStorage.setItem(viewKey, next) } catch { /* 覚えていなくても動く */ }
    setEditing(null)
    setView(next)
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
  }, [viewKey])

  // Settlement state
  const [payerId, setPayerId] = useState<string>(currentMembership.id)
  // 店に払った人が複数いるとき: 参加者ごとの払った額（入力中の文字列）
  const [multiPayer, setMultiPayer] = useState(false)
  const [paidAmounts, setPaidAmounts] = useState<Record<string, string>>({})
  const [splitMode, setSplitMode] = useState<"equal" | "weighted">("equal")
  const [memberWeights, setMemberWeights] = useState<Record<string, "more" | "normal" | "less">>({})
  const [exemptMemberId, setExemptMemberId] = useState<string | null>(null)
  const [showFunAdjustments, setShowFunAdjustments] = useState(false)
  const [funAdjustment, setFunAdjustment] = useState<FunAdjustment>({ type: "none" })
  const handleRouletteResult = useCallback((result: RouletteResult) => {
    setFunAdjustment({
      type: result.type,
      targetMemberId: result.targetMemberId,
      amount: result.amount,
    })
  }, [])
  const {
    spinningAdjustmentType,
    roulettePreviewMemberId,
    roulettePreviewSlotIndex,
    rouletteOffset,
    rouletteConfettiBurst,
    rouletteCandidates,
    rouletteMembers,
    runRandomFunAdjustment,
  } = useFunAdjustmentRoulette({
    members,
    exemptMemberId,
    onResult: handleRouletteResult,
  })

  // Guest member state
  const [showGuestForm, setShowGuestForm] = useState(false)
  const [guestName, setGuestName] = useState("")
  const [isAddingGuest, setIsAddingGuest] = useState(false)

  // Lock state
  const [isLocked, setIsLocked] = useState(table.is_locked)
  const [autoLockAt, setAutoLockAt] = useState<string | null>(table.auto_lock_at)
  const [isTogglingLock, setIsTogglingLock] = useState(false)

  // Payment refresh trigger
  const [paymentRefresh, setPaymentRefresh] = useState(0)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [settingsError, setSettingsError] = useState(false)
  const [settingsRetry, setSettingsRetry] = useState(0)
  const [baseline, setBaseline] = useState<string | null>(null)
  const [hasSettlement, setHasSettlement] = useState(false)
  const draftKey = JSON.stringify({ payerId, multiPayer, paidAmounts: multiPayer ? paidAmounts : {},
    splitMode, memberWeights: splitMode === "weighted" ? memberWeights : {}, exemptMemberId, funAdjustment })
  useEffect(() => {
    if (settingsLoaded && baseline === null) setBaseline(draftKey)
  }, [settingsLoaded, baseline, draftKey])
  const dirty = baseline !== null && draftKey !== baseline

  // Load shared settlement settings on mount
  useEffect(() => {
    let active = true
    const loadSettings = async () => {
      setSettingsLoaded(false)
      setSettingsError(false)
      try {
        const res = await fetch(`/api/payments?tableId=${table.id}`, { headers: getApiHeaders(), signal: AbortSignal.timeout(15000) })
        if (!res.ok) throw new Error("settings")
        if (active) {
          const json = await res.json()
          if (!active) return
          setHasSettlement(!!json.payerId)
          if (json.settings) {
            if (json.settings.payerId) setPayerId(json.settings.payerId)
            if (Array.isArray(json.settings.payers) && json.settings.payers.length > 1) {
              setMultiPayer(true)
              setPaidAmounts(Object.fromEntries(json.settings.payers.map((p: { memberId: string; amount: number }) => [p.memberId, String(p.amount)])))
            }
            if (json.settings.splitMode) setSplitMode(json.settings.splitMode as "equal" | "weighted")
            if (json.settings.memberWeights) setMemberWeights(json.settings.memberWeights)
            setExemptMemberId(typeof json.settings.exemptMemberId === "string" ? json.settings.exemptMemberId : null)
            if (json.settings.funAdjustment) setFunAdjustment(normalizeFunAdjustment(json.settings.funAdjustment))
          }
        }
        if (active) setSettingsLoaded(true)
      } catch {
        if (active) setSettingsError(true)
      }
    }
    void loadSettings()
    return () => { active = false }
  }, [table.id, settingsRetry])

  // Calculate effective lock status
  const isEffectivelyLocked = isLocked || (autoLockAt && new Date(autoLockAt) < new Date())

  const memberColorMap = useMemo(() => {
    const sortedMembers = [...members].sort((a, b) => a.id.localeCompare(b.id))
    return sortedMembers.reduce<Record<string, string>>((acc, member, idx) => {
      acc[member.id] = MEMBER_COLORS[idx % MEMBER_COLORS.length]
      return acc
    }, {})
  }, [members])

  const fetchUpdates = useCallback(async () => {
    const headers = getApiHeaders()
    const request = ++syncCounter.current
    try {
      const [membersRes, ordersRes, tableRes] = await Promise.all([
        fetch(`/api/table-members?tableId=${table.id}`, { headers, signal: AbortSignal.timeout(15000) }),
        fetch(`/api/orders?tableId=${table.id}`, { headers, signal: AbortSignal.timeout(15000) }),
        fetch(`/api/tables/${table.id}`, { headers, signal: AbortSignal.timeout(15000) }),
      ])

      if (request !== syncCounter.current) return
      if ([membersRes, ordersRes, tableRes].some(res => res.status === 401 || res.status === 403)) {
        setSyncFailed(true)
        router.refresh()
        return
      }
      if (!membersRes.ok || !ordersRes.ok || !tableRes.ok) throw new Error("同期失敗")
      const [people, items, updatedTable] = await Promise.all([
        membersRes.json() as Promise<ApiListResponse<ApiTableMember>>,
        ordersRes.json() as Promise<ApiListResponse<ApiOrder>>,
        tableRes.json(),
      ])
      if (request !== syncCounter.current) return
      if (!people.data || !items.data) throw new Error("同期失敗")
      setMembers(people.data.map(mapMemberFromApi))
      setOrders(items.data.map(mapOrderFromApi))
      setBilling(billingSettings(updatedTable.billing_settings))
      setBillingVersion(updatedTable.billing_version ?? 0)
      setPayeeNote(updatedTable.payee_note ?? null)
      setRecordToken(updatedTable.record_token ?? null)
      setIsLocked(updatedTable.is_locked)
      setAutoLockAt(updatedTable.auto_lock_at)
      if (!payeeLoaded.current) {
        payeeLoaded.current = true
        setPayeeDraft(updatedTable.payee_note ?? "")
      }
      setSyncFailed(false)
    } catch {
      if (request === syncCounter.current) setSyncFailed(true)
    }
  }, [table.id, router])


  // SSE real-time updates (with polling fallback)
  // ゲストトークンは HttpOnly Cookie から自動送信されるため、URL クエリでは渡さない。
  const { disconnected } = useTableEvents({
    tableId: table.id,
    onEvent: useCallback(() => {
      setPaymentRefresh(v => v + 1)
      setMenuRefresh(v => v + 1)
      fetchUpdates()
    }, [fetchUpdates]),
  })

  // Initial fetch
  useEffect(() => {
    fetchUpdates()
  }, [fetchUpdates])

  useEffect(() => {
    setFunAdjustment((prev) => {
      const eligibleMembers = members.filter((member) => member.id !== exemptMemberId)
      if (
        (prev.type === "remainder_roulette" || prev.type === "lucky_discount") &&
        eligibleMembers.length < 2
      ) {
        return { type: "none" }
      }
      if (prev.type === "organizer_bonus" && prev.targetMemberId !== payerId) {
        return { ...prev, targetMemberId: payerId, amount: prev.amount || 500 }
      }
      if (
        prev.type !== "none" &&
        prev.targetMemberId &&
        (!members.some((m) => m.id === prev.targetMemberId) || prev.targetMemberId === exemptMemberId)
      ) {
        return { type: "none" }
      }
      return prev
    })
  }, [members, payerId, exemptMemberId])

  useEffect(() => {
    if (exemptMemberId && !members.some((m) => m.id === exemptMemberId)) {
      setExemptMemberId(null)
    }
  }, [exemptMemberId, members])

  const handleCopyLink = async () => {
    const link = `${window.location.origin}/group/join/${table.invite_token}`

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(link)
      } else {
        // Fallback for non-secure contexts
        const textarea = document.createElement("textarea")
        textarea.value = link
        textarea.setAttribute("readonly", "")
        textarea.style.position = "fixed"
        textarea.style.left = "-9999px"
        document.body.appendChild(textarea)
        textarea.select()
        const successful = document.execCommand("copy")
        document.body.removeChild(textarea)
        if (!successful) {
          throw new Error("execCommand copy failed")
        }
      }
      setIsCopied(true)
      toast.success("招待リンクをコピーしました")
      setTimeout(() => setIsCopied(false), 2000)
    } catch (error) {
      console.error("Failed to copy invite link", error)
      toast.error("コピーに失敗しました。手動でコピーしてください。")
    }
  }

  const addOrderButtonRef = useRef<HTMLButtonElement>(null)
  const inviteButtonRef = useRef<HTMLElement | null>(null)
  const refreshOrders = async () => {
    setEditing(null)
    setPaymentRefresh(value => value + 1)
    await fetchUpdates()
  }

  const processedOrders = useMemo(() => {
    let result = [...orders]

    if (filterMember !== "__all__") {
      result = result.filter((o) => o.member_id === filterMember)
    }

    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      result = result.filter(
        (o) => o.item_name?.toLowerCase().includes(query) || o.member?.display_name.toLowerCase().includes(query),
      )
    }

    result.sort((a, b) => {
      let comparison = 0
      switch (sortField) {
        case "display_name":
          comparison = (a.member?.display_name || "").localeCompare(b.member?.display_name || "", "ja")
          break
        case "unit_price":
          comparison = a.unit_price - b.unit_price
          break
        case "quantity":
          comparison = a.quantity - b.quantity
          break
        case "created_at":
        default:
          comparison = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      }
      return sortDirection === "asc" ? comparison : -comparison
    })

    return result
  }, [orders, filterMember, searchQuery, sortField, sortDirection])

  const displayOrders = useMemo((): DisplayOrder[] => {
    const groups = new Map<string, (Order & { member?: TableMember })[]>()
    // A search may match just one participant. Keep the full shared dish for display and writes.
    for (const order of orders) {
      if (order.shared_group_id) {
        const existing = groups.get(order.shared_group_id) || []
        existing.push(order)
        groups.set(order.shared_group_id, existing)
      }
    }

    const result: DisplayOrder[] = []

    // Add grouped orders (use first occurrence position)
    const seen = new Set<string>()
    for (const order of processedOrders) {
      if (order.shared_group_id) {
        if (seen.has(order.shared_group_id)) continue
        seen.add(order.shared_group_id)
        const groupOrders = groups.get(order.shared_group_id)!
        const totalAmount = groupOrders.reduce((sum, o) => sum + o.line_total, 0)
        result.push({
          key: order.shared_group_id,
          orders: groupOrders,
          memberNames: groupOrders.map((o) => o.member?.display_name || "不明"),
          itemName: groupOrders[0]?.item_name || null,
          totalAmount,
          isGrouped: true,
          source: sharedOrderSource(groupOrders),
        })
      } else {
        result.push({
          key: order.id,
          orders: [order],
          memberNames: [order.member?.display_name || "不明"],
          itemName: order.item_name,
          totalAmount: order.line_total,
          isGrouped: false,
          source: null,
        })
      }
    }

    return result
  }, [processedOrders, orders])

  const totalPages = Math.max(1, Math.ceil(displayOrders.length / ITEMS_PER_PAGE))
  const paginatedDisplayOrders = displayOrders.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  )

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages)
  }, [currentPage, totalPages])

  const canDeleteMember = (member: TableMember & { user?: User }) => {
    if (member.is_master) return false
    if (isTableOwner) return true
    if (member.is_guest && member.added_by_user_id === currentUser.id) return true
    if (!member.is_guest && member.user_id === currentUser.id) return true
    return false
  }

  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!guestName.trim()) {
      toast.error("名前を入力してください")
      return
    }

    setIsAddingGuest(true)
    try {
      const res = await fetch("/api/table-members", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({
          tableId: table.id,
          displayName: guestName.trim(),
          isGuest: true,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "Failed to add guest")
      }

      setGuestName("")
      setShowGuestForm(false)
      toast.success("ゲストメンバーを追加しました")

      // Refresh members
      const refreshed = await fetch(`/api/table-members?tableId=${table.id}`, { headers: getApiHeaders() })
      if (refreshed.ok) {
        const json = (await refreshed.json()) as ApiListResponse<ApiTableMember>
        if (json.data) setMembers(json.data.map(mapMemberFromApi))
      }
    } catch (error) {
      console.error("Error adding guest:", error)
      const message = error instanceof Error ? error.message : "ゲストの追加に失敗しました"
      toast.error(message)
    } finally {
      setIsAddingGuest(false)
    }
  }

  const handleDeleteMember = async (memberId: string) => {
    try {
      const res = await fetch(`/api/table-members?memberId=${memberId}`, { method: "DELETE", headers: getApiHeaders() })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "Failed to delete member")
      }

      setMembers((prev) => prev.filter((m) => m.id !== memberId))
      setPaymentRefresh(v => v + 1)
      toast.success("メンバーを削除しました")
    } catch (error) {
      console.error("Error deleting member:", error)
      const message = error instanceof Error ? error.message : "削除に失敗しました"
      toast.error(message)
    }
  }

  const handleToggleLock = async () => {
    if (!isTableOwner) return

    setIsTogglingLock(true)
    try {
      const res = await fetch(`/api/tables/${table.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ isLocked: !isEffectivelyLocked }),
      })

      if (!res.ok) {
        throw new Error("Failed to toggle lock")
      }

      const data = await res.json()
      setIsLocked(data.isLocked)
      setAutoLockAt(data.autoLockAt)

      if (data.isLocked) {
        toast.success("新規参加を締め切りました")
      } else {
        toast.success("参加を再開しました")
      }
    } catch (error) {
      console.error("Error toggling lock:", error)
      toast.error("操作に失敗しました")
    } finally {
      setIsTogglingLock(false)
    }
  }

  const totals = useMemo(() => {
    const seen = new Set<string>()
    const totalQuantity = orders.reduce((sum, order) => {
      if (order.shared_group_id) {
        if (seen.has(order.shared_group_id)) return sum
        seen.add(order.shared_group_id)
        const group = orders.filter(row => row.shared_group_id === order.shared_group_id)
        return sum + (sharedOrderSource(group)?.quantity ?? group.reduce((count, row) => count + row.quantity, 0))
      }
      return sum + order.quantity
    }, 0)
    const orderSubtotal = orders.reduce((sum, o) => sum + o.line_total, 0)
    const bill = calculateBill(orderSubtotal, billing)
    const totalAmount = bill.totalAmount

    const byMember = members.map((member) => {
      const memberOrders = orders.filter((o) => o.member_id === member.id)
      return {
        member,
        quantity: memberOrders.reduce((sum, o) => sum + o.quantity, 0),
        amount: memberOrders.reduce((sum, o) => sum + o.line_total, 0),
        count: memberOrders.length,
      }
    })

    return { totalQuantity, totalAmount, byMember, orderSubtotal, bill }
  }, [orders, members, billing])

  const selectedFunTarget = members.find((m) => m.id === funAdjustment.targetMemberId)
  const roulettePreviewMember = members.find((m) => m.id === roulettePreviewMemberId)
  const funAdjustmentSummary = (() => {
    if (funAdjustment.type === "none" || !selectedFunTarget) return null
    if (funAdjustment.type === "remainder_roulette") {
      return `${selectedFunTarget.display_name} が100円未満の端数を担当`
    }
    if (funAdjustment.type === "lucky_discount") {
      return `${selectedFunTarget.display_name} が500円引き`
    }
    if (funAdjustment.type === "full_burden_roulette") {
      return `${selectedFunTarget.display_name} が全額担当`
    }
    return `${selectedFunTarget.display_name} が500円引き`
  })()

  const funAdjustmentResultLabel = (() => {
    if (funAdjustment.type === "remainder_roulette") return "が100円未満の端数を担当"
    if (funAdjustment.type === "lucky_discount") return "が500円引き"
    if (funAdjustment.type === "organizer_bonus") return "が500円引き"
    if (funAdjustment.type === "full_burden_roulette") return "が全額担当"
    return ""
  })()

  const spinningAdjustmentLabel = (() => {
    if (spinningAdjustmentType === "remainder_roulette") return "端数だけルーレット"
    if (spinningAdjustmentType === "lucky_discount") return "1人だけ500円引き"
    if (spinningAdjustmentType === "full_burden_roulette") return "全額負担ルーレット"
    return ""
  })()


  // 前回の会計で書いた受け取り先を、この端末に覚えておく。
  useEffect(() => {
    try { setLastPayeeNote(localStorage.getItem("wm-payee-note") || "") } catch { /* 覚えていなくても動く */ }
  }, [])
  const savePayeeNote = async (value: string) => {
    if (payeeSaving) return
    setPayeeSaving(true)
    try {
      const res = await fetch(`/api/tables/${table.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ payeeNote: value.trim() || null }), signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "受け取り先を保存できませんでした")
      setPayeeNote(data.payee_note ?? null); setPayeeDraft(data.payee_note ?? "")
      try { if (data.payee_note) { localStorage.setItem("wm-payee-note", data.payee_note); setLastPayeeNote(data.payee_note) } } catch { /* 覚えていなくても動く */ }
      toast.success(data.payee_note ? "受け取り先を保存しました" : "受け取り先を消しました")
    } catch (error) { toast.error(error instanceof Error && error.name !== "TimeoutError" ? error.message : "保存結果を確認できません。再読み込みして確認してください。") }
    finally { setPayeeSaving(false) }
  }
  const changeRecordSharing = async (enabled: boolean) => {
    try {
      const res = await fetch(`/api/tables/${table.id}/record`, {
        method: "POST", headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ enabled }), signal: AbortSignal.timeout(15000),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "記録のリンクを変更できませんでした")
      setRecordToken(data.record_token ?? null)
      toast.success(data.record_token ? "見返せるリンクを付けました" : "リンクを止めました。以前のリンクは開けません")
    } catch (error) { toast.error(error instanceof Error && error.name !== "TimeoutError" ? error.message : "保存結果を確認できません。再読み込みして確認してください。") }
  }

  const [isCalculating, setIsCalculating] = useState(false)
  // 複数人で払ったときの入力。会計の合計と同じになったら確定できる。
  const invalidPayment = members.some(m => {
    const value = paidAmounts[m.id] ?? ""
    return value !== "" && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
  })
  const paidEntries = members.map((m) => ({ memberId: m.id, amount: /^\d+$/.test(paidAmounts[m.id] ?? "") ? Number(paidAmounts[m.id]) : 0 })).filter(p => p.amount > 0 && Number.isSafeInteger(p.amount))
  const paidTotal = paidEntries.reduce((sum, p) => sum + p.amount, 0)
  const paidRemaining = totals.totalAmount - paidTotal
  const calculatePayments = async () => {
    if (!settingsLoaded || isCalculating || (multiPayer && invalidPayment)) return
    if (multiPayer && (paidEntries.length === 0 || paidRemaining !== 0)) {
      toast.error(paidRemaining > 0 ? `店に払った額が、会計の合計より ${paidRemaining.toLocaleString()}円 少なくなっています` : `店に払った額が、会計の合計より ${(-paidRemaining).toLocaleString()}円 多くなっています`)
      return
    }
    // いちばん多く払った人を、まとめ役として送る。
    const mainPayer = multiPayer ? [...paidEntries].sort((a, b) => b.amount - a.amount)[0].memberId : payerId
    setIsCalculating(true)
    try {
      const res = await fetch("/api/payments", {
        method: "POST", headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ tableId: table.id, payerId: mainPayer, splitMode, memberWeights, exemptMemberId, funAdjustment, ...(multiPayer ? { payers: paidEntries } : {}) }),
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) throw new Error((await res.json()).error || "会計を更新できませんでした")
      setBaseline(draftKey)
      setHasSettlement(true)
      setPaymentRefresh(v => v + 1)
      toast.success("会計を更新しました")
      requestAnimationFrame(() => document.getElementById("payments-panel")?.scrollIntoView({ block: "start" }))
    } catch (error) { toast.error(error instanceof Error && error.name !== "TimeoutError" ? error.message : "保存結果を確認できません。再読み込みして確認してください。") }
    finally { setIsCalculating(false) }
  }

  const taxiHref = `/group/table/${table.invite_token}/taxi`
  const filterActive = !!searchQuery || filterMember !== "__all__"
  return (
    <>
      <SiteHeader active="/group" taxiHref={taxiHref}>
        <Link href="/group"><ArrowLeft size={16} />テーブル一覧</Link>
      </SiteHeader>
      <main className="work-width table-page" data-view={view}>
        <div className="table-title">
          <div>
            <h1 className="page-title">{table.name}</h1>
            <div className="note mt-1 flex flex-wrap gap-x-3">
              <span>{table.event_date.slice(0, 10).replaceAll("-", "/")}</span>
              <span>{members.length}人</span>
              {currentMembership.is_master && <span>幹事</span>}
              {table.is_archived && <span>アーカイブ済み</span>}
              {disconnected && !syncFailed && <span role="status">再接続中</span>}
            </div>
          </div>
          <CheersArt />
        </div>
        <div className="table-tools">
          {!table.is_archived && <button type="button" className="action-link" onClick={e => {
            inviteButtonRef.current = e.currentTarget
            setInviteOpen(true)
          }}><Share2 size={16} />招待</button>}
          <Link href={taxiHref} className="plain-action"><Car size={18} />タクシー</Link>
          <button ref={settingsButtonRef} className="plain-action" type="button" onClick={() => setSettingsOpen(true)}>
            <Settings size={17} />設定</button>
        </div>
        <div className="table-view">
          <ViewSwitch view={view} onChange={goToView} cartCount={cartCount} />
          <div id="wm-menu-who-slot" hidden={view !== "menu"} />
        </div>
        {syncFailed && <p role="alert" className="form-error">
          最新の注文を取得できませんでした。表示は前回取得した内容です。
          <button type="button" className="action-link" onClick={() => void fetchUpdates()}>再読み込み</button>
        </p>}
        <div className="table-work">
          <TotalCard bill={totals.bill} memberCount={members.length} checkout={view === "checkout"} compact={view === "menu"} />

        {table.is_archived
          ? view === "menu" && <p className="rounded-[14px] border border-dashed border-[var(--wm-line-strong)] px-4 py-6 text-sm text-[var(--wm-ink-2)]">アーカイブ済みの会計には注文を足せません。</p>
          : <div hidden={view !== "menu"}><MenuOrderPad tableId={table.id} userId={currentUser.id} currentMemberId={currentMembership.id} members={members} billing={billing} billingVersion={billingVersion} refreshTrigger={menuRefresh} active={view === "menu"} whoSlotId="wm-menu-who-slot" onOrderSaved={() => { void fetchUpdates(); setPaymentRefresh(v => v + 1) }} onCartCountChange={setCartCount} onGoToOrders={() => goToView("orders")} /></div>}
        {view === "orders" && (<>
        <section className="table-actions" aria-label="注文の追加と参加者">
          {!table.is_archived && <div className="quick-order">
            <button ref={addOrderButtonRef} type="button" className="main-action" onClick={() => setAddOrderOpen(true)}>
              <Plus size={19} />注文を追加
            </button>
            <Link href="/guide/ai#order" className="plain-action"><Camera size={18} />AIで記録</Link>
          </div>}
          <MemberList entries={totals.byMember} current={currentMembership.id} readOnly={table.is_archived}
            onAdd={() => setShowGuestForm(true)} />

          {showGuestForm && (
            <form onSubmit={handleAddGuest} className="grid gap-2 py-3">
              <label htmlFor="guest-name" className="font-semibold">名前だけで参加者を追加</label>
              <div className="flex gap-2">
                <input id="guest-name" autoFocus maxLength={50} className="straight-input" value={guestName}
                  onChange={e => setGuestName(e.target.value)} />
                <button type="submit" className="outline-action shrink-0" disabled={isAddingGuest || !guestName.trim()}>追加</button>
                <button type="button" className="plain-action min-w-11" aria-label="入力を閉じる"
                  onClick={() => { setShowGuestForm(false); setGuestName("") }}>
                  <X size={18} />
                </button>
              </div>
            </form>
          )}
        </section>

        <section aria-labelledby="orders-heading" className="ledger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="orders-heading" className="title-2">注文一覧
              <span className="note ml-2 font-normal">{displayOrders.length}件</span>
            </h2>
            {orders.length > 0 && <button type="button" aria-expanded={showOrderFilters}
              onClick={() => setShowOrderFilters(v => !v)} className={filterActive ? "action-link" : "plain-action"}>
              <List size={16} />{filterActive ? "絞り込み中" : "絞り込み・並べ替え"}
            </button>}
          </div>
          {orders.length === 0 ? (
            <p className="note py-5 fine-rule">まだ注文がありません。</p>
          ) : (<>
            {showOrderFilters && (
              <div className="mb-3 space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  value={filterMember}
                  onValueChange={(v) => {
                    setFilterMember(v)
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger aria-label="注文した人で絞り込む" className="w-full min-h-11 sm:w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">全員</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.display_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    aria-label="品名・参加者を検索" placeholder="品名・参加者を検索"
                    className="pl-9"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      setCurrentPage(1)
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">並べ替え</span>
                <Select
                  value={sortField}
                  onValueChange={(v) => {
                    setSortField(v as SortField)
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger aria-label="並べ替えの基準" className="w-32 min-h-11 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="display_name">名前順</SelectItem>
                    <SelectItem value="created_at">登録順</SelectItem>
                    <SelectItem value="unit_price">金額</SelectItem>
                    <SelectItem value="quantity">数量</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 text-sm"
                  onClick={() => setSortDirection((d) => (d === "asc" ? "desc" : "asc"))}
                >
                  <ArrowUpDown className="h-3 w-3 mr-1" />
                  {sortDirection === "asc" ? "昇順" : "降順"}
                </Button>
                {filterActive && <button type="button" className="action-link" onClick={() => {
                  setFilterMember("__all__"); setSearchQuery(""); setCurrentPage(1)
                }}>解除</button>}
              </div>
              </div>
            )}
            {paginatedDisplayOrders.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                {searchQuery || filterMember !== "__all__" ? "該当する注文はありません" : "注文はありません"}
              </p>
            ) : (
              <ul className="order-list">
                {paginatedDisplayOrders.map(entry => <li key={entry.key}>
                  {editing?.key === entry.key ?
                    <OrderEditor entry={editing} tableId={table.id} members={members}
                      onCancel={() => setEditing(null)} onSaved={refreshOrders} /> :
                    <OrderEntry entry={entry} readOnly={table.is_archived} onEdit={() => setEditing(entry)}
                      onDelete={() => void removeOrder(table.id, entry, refreshOrders)} />}
                </li>)}
              </ul>
            )}

            {/* ページの切り替え */}
            {totalPages > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="min-w-[72px]"
                >
                  ← 前へ
                </Button>
                <span className="wm-num text-[13px] font-semibold text-[var(--wm-ink-2)]">
                  {currentPage} / {totalPages}
                  <span className="ml-1.5 text-[11px] font-normal text-[var(--wm-ink-3)]">
                    ({displayOrders.length}件)
                  </span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="min-w-[72px]"
                >
                  次へ →
                </Button>
              </div>
            )}
          </>)}
        </section>
        </>)}

        {view === "checkout" && (<>
        <div className="payment-panel" id="payments-panel">
        <PaymentTracker
          readOnly={table.is_archived}
          isOwner={isTableOwner}
          currentUserId={currentUser.id}
          tableId={table.id}
          tableName={table.name}
          eventDate={table.event_date}
          refreshTrigger={paymentRefresh}
          currentMemberId={currentMembership.id}
          memberColorMap={memberColorMap}
          members={members}
          orders={orders}
          dirty={dirty}
          canSettle={canSettle && !table.is_archived}
          payeeNote={payeeNote}
          recordUrl={recordToken && typeof window !== "undefined" ? `${window.location.origin}/record/${recordToken}` : null}
          onRecordChange={isTableOwner ? changeRecordSharing : undefined}
        />
        </div>
        <section className="split-settings" id="split-settings" aria-label="割り勘の設定">
          {!settingsLoaded && <p role="status">{settingsError ? "会計設定を読み込めませんでした。" : "会計設定を確認中…"}
            {settingsError && <button className="action-link" onClick={() => setSettingsRetry(v => v + 1)}>再試行</button>}</p>}
          {!canSettle && !table.is_archived && <p className="note">割り方は幹事が設定します。自分が払った分と受け取った分にチェックを付けられます。</p>}
          {canSettle && !table.is_archived && <fieldset disabled={!settingsLoaded || isCalculating} className="min-w-0 grid gap-4">
            <legend className="title-2 mb-4">割り勘の設定</legend>
            <div>
              <div className="flex flex-wrap gap-2 items-center justify-between">
                <label className="font-semibold" htmlFor="payer">{multiPayer ? "店に払った人" : "店に払う人"}</label>
                {!multiPayer && <select id="payer" className="straight-input" value={payerId} onChange={e => setPayerId(e.target.value)}>
                  {members.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
                </select>}
              </div>
              <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
                複数人で立て替えた
                <Switch checked={multiPayer} onCheckedChange={value => {
                  setMultiPayer(value)
                  if (value && !Object.values(paidAmounts).some(Boolean)) setPaidAmounts({ [payerId]: String(totals.totalAmount) })
                }} />
              </label>
              {multiPayer && (
                <div className="space-y-2 py-2">
                  <p className="note">立て替えた人だけ、店に払った額を入力してください。</p>
                  {members.map((m) => (
                    <div key={m.id} className="flex items-center gap-2">
                      <Label htmlFor={`paid-${m.id}`} className="min-w-0 flex-1 text-base">{m.display_name}</Label>
                      <Input
                        id={`paid-${m.id}`}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        placeholder="0"
                        value={paidAmounts[m.id] ?? ""}
                        onChange={e => {
                          const next = normalizeNumber(e.target.value)
                          setPaidAmounts(prev => ({ ...prev, [m.id]: next }))
                        }}
                        className="h-11 w-32 text-right text-base"
                      />
                      <span className="text-sm text-muted-foreground">円</span>
                    </div>
                  ))}
                  {invalidPayment && <p className="form-error" role="alert">立て替えた額を0円以上の整数で入力してください。</p>}
                  <p role="status" className={`text-sm ${paidRemaining === 0 ? "text-muted-foreground" : "text-destructive"}`}>
                    合計 {formatCurrency(paidTotal)} / {formatCurrency(totals.totalAmount)}
                    入力の合計 {formatCurrency(paidTotal)} / 会計の合計 {formatCurrency(totals.totalAmount)}
                    {paidRemaining > 0 && `（あと ${formatCurrency(paidRemaining)}）`}
                    {paidRemaining < 0 && `（${formatCurrency(-paidRemaining)} 多い）`}
                  </p>
                </div>
              )}
            </div>

            <div>
              <h3 className="font-semibold mb-2">割り方</h3>
              <div className="text-tabs" role="group" aria-label="割り方">
                <button type="button" aria-pressed={splitMode === "equal"} onClick={() => setSplitMode("equal")}>均等に割る</button>
                <button type="button" aria-pressed={splitMode === "weighted"} onClick={() => setSplitMode("weighted")}>差をつける</button>
              </div>
              {splitMode === "weighted" && <>
                <p className="line-note">普通を1として、少なめは0.5倍、多めは1.5倍で分けます。</p>
                {members.map(member => <div key={member.id} className="split-row">
                  <span>{member.display_name}</span>
                  {exemptMemberId === member.id ? <span>0円</span> : <div role="group" aria-label={member.display_name + "の負担"}>
                    {(["less", "normal", "more"] as const).map(tier => (
                      <button key={tier} type="button" aria-pressed={(memberWeights[member.id] ?? "normal") === tier}
                        onClick={() => setMemberWeights(prev => ({ ...prev, [member.id]: tier }))}>
                        {tier === "more" ? "多め" : tier === "less" ? "少なめ" : "普通"}
                      </button>
                    ))}
                  </div>}
                </div>)}
              </>}
            </div>
            <div className="flex gap-2 flex-wrap justify-between items-center">
              <label htmlFor="exempt">支払いを0円にする人</label>
              <select className="straight-input" id="exempt" value={exemptMemberId ?? ""}
                onChange={e => setExemptMemberId(e.target.value || null)}>
                <option value="">指定しない</option>
                {members.map(member => <option key={member.id} value={member.id}>{member.display_name}</option>)}
              </select>
            </div>
            {isTableOwner && <details className="fine-rule">
              <summary className="field-disclosure">受け取り先（任意）{payeeNote && <span className="note"> 設定済み</span>}</summary>
              <label htmlFor="payee-note" className="note">振込先や送金先のID</label>
              <div className="flex gap-2">
                <input id="payee-note" maxLength={200} value={payeeDraft} onChange={e => setPayeeDraft(e.target.value)} className="straight-input" />
                <button type="button" className="outline-action shrink-0" disabled={payeeSaving || payeeDraft.trim() === (payeeNote ?? "")} onClick={() => savePayeeNote(payeeDraft)}>保存</button>
              </div>
              {!payeeDraft && !payeeNote && lastPayeeNote && <button type="button" className="action-link" onClick={() => setPayeeDraft(lastPayeeNote)}>
                前回の受け取り先を使う
              </button>}
              <p className="line-note">共有文と、記録のリンクを開いた人に表示されます。</p>
            </details>}
            <div className="fine-rule py-1">
              <button
                type="button"
                aria-expanded={showFunAdjustments} onClick={() => setShowFunAdjustments(v => !v)}
                className="flex w-full flex-col items-stretch gap-2 text-left sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Radio className="h-4 w-4 text-primary" />
                  ルーレット・割引
                </span>
                <span className="text-sm leading-relaxed text-muted-foreground sm:text-right">
                  {showFunAdjustments ? "閉じる" : funAdjustmentSummary || "追加する"}
                </span>
              </button>

              {showFunAdjustments && (
                <div className="mt-3 space-y-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={spinningAdjustmentType !== null || rouletteCandidates.length < 2}
                      onClick={() => runRandomFunAdjustment("remainder_roulette")}
                      className={`rounded-md border bg-background p-3 text-left transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 ${
                        funAdjustment.type === "remainder_roulette" ? "border-primary ring-1 ring-primary" : "border-border"
                      }`}
                    >
                      <span className="block text-sm font-semibold">端数だけルーレット</span>
                      <span className="mt-1 block text-sm text-muted-foreground">100円未満を1人に寄せる</span>
                    </button>
                    <button
                      type="button"
                      disabled={spinningAdjustmentType !== null || rouletteCandidates.length < 2}
                      onClick={() => runRandomFunAdjustment("lucky_discount")}
                      className={`rounded-md border bg-background p-3 text-left transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 ${
                        funAdjustment.type === "lucky_discount" ? "border-primary ring-1 ring-primary" : "border-border"
                      }`}
                    >
                      <span className="block text-sm font-semibold">1人だけ500円引き</span>
                      <span className="mt-1 block text-sm text-muted-foreground">ランダムでラッキー割</span>
                    </button>
                    <button
                      type="button"
                      disabled={spinningAdjustmentType !== null || rouletteCandidates.length === 0}
                      onClick={() => runRandomFunAdjustment("full_burden_roulette")}
                      className={`rounded-md border bg-background p-3 text-left transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 ${
                        funAdjustment.type === "full_burden_roulette" ? "border-primary ring-1 ring-primary" : "border-border"
                      }`}
                    >
                      <span className="block text-sm font-semibold">全額負担ルーレット</span>
                      <span className="mt-1 block text-sm text-muted-foreground">止まった人が全額担当</span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        spinningAdjustmentType !== null ||
                        payerId === exemptMemberId ||
                        !rouletteCandidates.some((member) => member.id !== payerId)
                      }
                      onClick={() => setFunAdjustment({ type: "organizer_bonus", targetMemberId: payerId, amount: 500 })}
                      className={`rounded-md border bg-background p-3 text-left transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 ${
                        funAdjustment.type === "organizer_bonus" ? "border-primary ring-1 ring-primary" : "border-border"
                      }`}
                    >
                      <span className="block text-sm font-semibold">会計する人500円引き</span>
                      <span className="mt-1 block text-sm text-muted-foreground">会計する人を少し安く</span>
                    </button>
                  </div>
                  {exemptMemberId && (
                    <p className="text-sm text-muted-foreground">支払い0円の人はルーレット候補から外れます。</p>
                  )}

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      className="bg-background"
                      disabled={funAdjustment.type === "none" || spinningAdjustmentType !== null}
                      onClick={() => setFunAdjustment({ type: "none" })}
                    >
                      <X className="mr-1 h-4 w-4" />
                      解除
                    </Button>
                  </div>

                  {spinningAdjustmentType && rouletteMembers.length > 0 && (
                    <div className="wm-roulette-stage space-y-3 rounded-lg p-3" aria-live="polite">
                      <div className="relative z-10 flex items-center justify-between gap-2 text-sm">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                          <Sparkles className="h-4 w-4 text-[#F2C14E]" />
                          {spinningAdjustmentLabel}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {roulettePreviewMember && (
                            <span className="hidden max-w-[8rem] truncate rounded-full border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-bold text-white/80 sm:inline-flex">
                              {roulettePreviewMember.display_name}
                            </span>
                          )}
                          <span className="rounded-full border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-bold text-white/80">
                            抽選中
                          </span>
                        </div>
                      </div>
                      <div className="wm-roulette-window relative z-10 overflow-hidden rounded-lg py-8">
                        <div
                          className="wm-roulette-marker pointer-events-none absolute inset-y-2 left-1/2 z-30 w-[2px] -translate-x-1/2 rounded-full bg-[#F2C14E]"
                          style={{ boxShadow: "0 0 10px rgba(242, 193, 78, 0.85), 0 0 18px rgba(242, 193, 78, 0.45)" }}
                          aria-hidden="true"
                        />
                        <div
                          className="flex will-change-transform"
                          style={{ transform: `translateX(calc(50% - ${rouletteOffset}px))` }}
                        >
                          {rouletteMembers.map((member, index) => {
                            const isPreview = roulettePreviewSlotIndex === index
                            return (
                              <span
                                key={`${member.id}-${index}`}
                                className={`wm-roulette-item mx-1 flex h-14 w-[120px] shrink-0 items-center justify-center truncate rounded-full border px-3 text-center text-sm font-black shadow-sm transition-transform duration-75 ${
                                  isPreview ? "is-active border-[#F2C14E] text-foreground" : "border-white/30 text-foreground"
                                }`}
                                style={{ backgroundColor: memberColorMap[member.id] || "var(--wm-card)" }}
                              >
                                {member.display_name}
                              </span>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {!spinningAdjustmentType && funAdjustmentSummary && (
                    <div className="wm-roulette-result relative flex flex-col gap-2 overflow-hidden rounded-lg bg-background px-3 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                      {rouletteConfettiBurst && (
                        <div className="wm-roulette-confetti" aria-hidden="true">
                          {Array.from({ length: 22 }).map((_, index) => (
                            <span
                              key={index}
                              style={{
                                left: `${4 + ((index * 17) % 92)}%`,
                                animationDelay: `${(index % 7) * 0.06}s`,
                                backgroundColor: ["#F2C14E", "#E56B4D", "#78A161", "#6F8AAA"][index % 4],
                              }}
                            />
                          ))}
                        </div>
                      )}
                      <span className="relative z-10 flex min-w-0 flex-wrap items-center gap-1.5 font-medium">
                        <Sparkles className="h-4 w-4 shrink-0 text-primary" />
                        {selectedFunTarget && (
                          <span
                            className="max-w-full rounded-full px-2.5 py-1 text-sm font-black text-foreground sm:max-w-[9rem] sm:truncate"
                            style={{ backgroundColor: memberColorMap[selectedFunTarget.id] || "var(--wm-surface)" }}
                          >
                            {selectedFunTarget.display_name}
                          </span>
                        )}
                        <span className="min-w-0 leading-relaxed">{funAdjustmentResultLabel}</span>
                      </span>
                      {(funAdjustment.type === "remainder_roulette" ||
                        funAdjustment.type === "lucky_discount" ||
                        funAdjustment.type === "full_burden_roulette") && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="relative z-10 h-8 shrink-0"
                          onClick={() => {
                            if (
                              funAdjustment.type === "remainder_roulette" ||
                              funAdjustment.type === "lucky_discount" ||
                              funAdjustment.type === "full_burden_roulette"
                            ) {
                              runRandomFunAdjustment(funAdjustment.type)
                            }
                          }}
                        >
                          やり直す
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            {dirty && <p role="status" className="note">変更はまだ会計に反映されていません。</p>}
            {members.length < 2 && <p className="note">参加者が2人以上になると割り勘できます。</p>}
            <button type="button" className="main-action" onClick={calculatePayments}
              disabled={!settingsLoaded || isCalculating || members.length < 2 || syncFailed ||
                spinningAdjustmentType !== null || (multiPayer && (invalidPayment || !paidEntries.length || paidRemaining !== 0))}>
              {isCalculating ? "会計を更新中…" : hasSettlement ? "この設定で会計を更新" : "この設定で会計を確定"}
            </button>
          </fieldset>}
        </section>
        </>)}
      </div>

      <AddOrderDialog
        open={addOrderOpen}
        onOpenChange={setAddOrderOpen}
        tableId={table.id}
        userId={currentUser.id}
        currentMemberId={currentMembership.id}
        members={members}
        taxMode={billing.taxMode}
        billingVersion={billingVersion}
        returnFocusRef={addOrderButtonRef}
        onSaved={refreshOrders}
      />

      {/* 招待 Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md" onCloseAutoFocus={(event) => { if (inviteButtonRef.current?.isConnected) { event.preventDefault(); inviteButtonRef.current.focus() } }}>
          <DialogHeader>
            <DialogTitle>メンバーを招待</DialogTitle>
            <DialogDescription>リンク・QR・SNS で共有できます</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-sm text-muted-foreground">招待リンク</Label>
              <div className="mt-1 flex items-center gap-2">
                <Input
                  value={`${typeof window !== "undefined" ? window.location.origin : ""}/group/join/${table.invite_token}`}
                  readOnly
                  className="text-sm"
                />
                <Button variant="outline" size="icon" onClick={handleCopyLink} aria-label="招待リンクをコピー" title="コピー" className="bg-card">
                  {isCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <div className="mt-2 flex gap-2">
                <InviteQRCode
                  inviteUrl={`${typeof window !== "undefined" ? window.location.origin : ""}/group/join/${table.invite_token}`}
                  tableName={table.name}
                />
                <InviteShareButton
                  inviteUrl={`${typeof window !== "undefined" ? window.location.origin : ""}/group/join/${table.invite_token}`}
                  tableName={table.name}
                />
              </div>
            </div>

            {isTableOwner && table.invite_password && (
              <div className="flex items-center justify-between border-t border-[var(--wm-line)] pt-3">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">パスワード:</span>
                  <code className="rounded bg-muted px-2 py-0.5 font-mono text-sm font-bold">
                    {table.invite_password}
                  </code>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    try { await navigator.clipboard.writeText(table.invite_password!); toast.success("パスワードをコピーしました") } catch { toast.error("コピーできませんでした。表示されたパスワードを選択してコピーしてください") }
                  }}
                >
                  <Copy className="mr-1 h-3 w-3" />
                  コピー
                </Button>
              </div>
            )}

          </div>
        </DialogContent>
      </Dialog>

      {/* 設定 Dialog（税とお通し・参加の受付・メンバー） */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md" onCloseAutoFocus={(event) => { if (settingsButtonRef.current?.isConnected) { event.preventDefault(); settingsButtonRef.current.focus() } }}>
          <DialogHeader>
            <DialogTitle>設定</DialogTitle>
            <DialogDescription>税とお通し、参加の受付、メンバーをここで変えます</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <section aria-label="税とお通し" className="space-y-3">
              <div className="text-sm font-semibold">税とお通し</div>
              <BillBreakdown bill={totals.bill} />
              {isTableOwner && !table.is_archived
                ? <BillingEditor tableId={table.id} value={billing} version={billingVersion} orderSubtotal={totals.orderSubtotal} onSaved={() => { void fetchUpdates(); setPaymentRefresh(v => v + 1) }} />
                : <p className="text-sm text-muted-foreground">{table.is_archived ? "アーカイブ済みの会計は変更できません。" : "税とお通しは幹事が変えられます。"}</p>}
            </section>

            {isTableOwner && (
              <div className="flex items-center justify-between border-t border-[var(--wm-line)] pt-3">
                <div className="flex items-center gap-2">
                  {isEffectivelyLocked ? (
                    <Lock className="h-4 w-4 text-amber-600" />
                  ) : (
                    <LockOpen className="h-4 w-4 text-muted-foreground" />
                  )}
                  <span className="text-sm">
                    {isEffectivelyLocked ? (
                      <span className="text-amber-600">締め切り中</span>
                    ) : (
                      <span className="text-muted-foreground">参加受付中</span>
                    )}
                  </span>
                </div>
                <Button
                  variant={isEffectivelyLocked ? "default" : "outline"}
                  size="sm"
                  onClick={handleToggleLock}
                  disabled={isTogglingLock}
                  className={isEffectivelyLocked ? "" : "bg-card"}
                >
                  {isEffectivelyLocked ? "再開" : "締め切る"}
                </Button>
              </div>
            )}

            {/* メンバー一覧 (削除可能) */}
            <div className="border-t border-[var(--wm-line)] pt-3">
              <div className="mb-2 text-sm font-semibold">参加メンバー</div>
              <div className="flex flex-wrap gap-2">
                {members.map((member) => (
                  <Badge
                    key={member.id}
                    variant={member.id === currentMembership.id ? "default" : "secondary"}
                    className="group flex items-center gap-1 text-black"
                    style={{
                      backgroundColor: memberColorMap[member.id] || undefined,
                      border: member.is_guest
                        ? "1px dashed #888"
                        : member.id === currentMembership.id
                          ? "2px solid var(--wm-accent)"
                          : undefined,
                    }}
                  >
                    {member.is_master && <Crown className="h-3 w-3" />}
                    {member.display_name}
                    {member.is_guest && <span className="text-sm text-muted-foreground">(ゲスト)</span>}
                    {member.id === currentMembership.id && " (あなた)"}
                    {canDeleteMember(member) && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <button
                            type="button"
                            aria-label={`${member.display_name}を削除`}
                            className="ml-1 hover:text-destructive"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{member.display_name}を削除しますか？</AlertDialogTitle>
                            <AlertDialogDescription>
                              注文が残っている人と、支払い済みの記録がある人は削除できません。削除すると、会計の再計算が必要になります。
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>キャンセル</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDeleteMember(member.id)}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              削除する
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </main>
    </>
  )
}
