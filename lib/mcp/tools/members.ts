import { z } from "zod"
import { joinOrAddMember, removeMember, renameMember } from "@/lib/services/members"
import { fail, ok, read, serviceFail, type ToolContext } from "./context"
import { noUrl, uuid } from "./inputs"
import { loadMembers } from "./bill-view"

// 参加者を足す、外す、名前を直す。

export function registerAddMembers({ server, actor, run }: ToolContext) {
  server.registerTool(
    "add_members",
    {
      title: "参加者を足す",
      description:
        "Add members who do not use warimeshi themselves (name only) to a bill. A name the caller already added is not duplicated.",
      inputSchema: z.object({ billId: uuid, displayNames: z.array(noUrl(50)).min(1).max(30) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        title: "参加者を足す",
      },
    },
    async ({ billId, displayNames }) =>
      run("add_members", billId, async () => {
        const existing = await loadMembers(billId)
        const added: { memberId: string; displayName: string; existed: boolean }[] = []
        for (const name of [...new Set(displayNames)]) {
          const same = existing.find(
            m => m.userId === null && m.addedByUserId === actor.userId && m.displayName === name,
          )
          if (same) {
            added.push({ memberId: same.id, displayName: name, existed: true })
            continue
          }
          const r = await read(
            await joinOrAddMember(actor.userId, false, {
              tableId: billId,
              displayName: name,
              isGuest: true,
            }),
          )
          if (!r.ok) return serviceFail(r)
          added.push({ memberId: String(r.data.memberId), displayName: name, existed: false })
        }
        return ok({ billId, members: added })
      }),
  )
}

export function registerRemoveMember({ server, actor, run }: ToolContext) {
  server.registerTool(
    "remove_member",
    {
      title: "参加者を外す",
      description:
        "Remove a member from a bill, e.g. someone who did not come. Allowed for the organizer, the member themself, or whoever added a name-only member. Refused while the member still has orders (move or delete them first), has a payment marked paid, or is the payee. If a settlement exists it will need recalculation afterwards. Confirm the name with the user first.",
      inputSchema: z.object({ billId: uuid, memberId: uuid }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
        title: "参加者を外す",
      },
    },
    async ({ billId, memberId }) =>
      run("remove_member", billId, async () => {
        const members = await loadMembers(billId)
        const target = members.find(m => m.id === memberId)
        if (!target)
          return fail(
            "その参加者はこの会計にいません。get_bill で memberId を確かめてください。",
            "unknown_member",
          )
        const r = await read(await removeMember(actor.userId, memberId))
        if (!r.ok) return serviceFail(r)
        return ok(
          {
            billId,
            removed: { memberId, displayName: target.displayName },
            settlementNeedsRecalculation: !!r.data.settlementReset,
          },
          r.data.settlementReset
            ? "参加者を外しました。精算は preview_settlement からやり直してください。"
            : "参加者を外しました。",
        )
      }),
  )
}

export function registerRenameMember({ server, actor, run }: ToolContext) {
  server.registerTool(
    "rename_member",
    {
      title: "参加者の名前を直す",
      description:
        "Change a member's display name in one bill, e.g. to fix a typo in a name-only member. Allowed for the organizer, the member themself, or whoever added a name-only member. If the bill already has a settlement it will need to be confirmed again afterwards (names are part of the settlement record), so say that before renaming.",
      inputSchema: z.object({ billId: uuid, memberId: uuid, displayName: noUrl(50) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
        title: "参加者の名前を直す",
      },
    },
    async ({ billId, memberId, displayName }) =>
      run("rename_member", billId, async () => {
        if (!(await loadMembers(billId)).some(m => m.id === memberId))
          return fail(
            "その参加者はこの会計にいません。get_bill で memberId を確かめてください。",
            "unknown_member",
          )
        const r = await read(await renameMember(actor.userId, memberId, displayName))
        if (!r.ok) return serviceFail(r)
        return ok(
          {
            billId,
            memberId,
            displayName: r.data.displayName,
            previousName: r.data.previousName,
            settlementNeedsRecalculation: !!r.data.settlementNeedsRecalculation,
          },
          r.data.settlementNeedsRecalculation
            ? "名前を直しました。精算は preview_settlement からやり直してください。"
            : "名前を直しました。",
        )
      }),
  )
}
