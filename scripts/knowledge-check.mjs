import { existsSync, readFileSync, realpathSync, symlinkSync } from "node:fs"
import { resolve, join } from "node:path"
import { spawnSync } from "node:child_process"
import { parseEnv } from "node:util"

const project = process.cwd()
const manifest = JSON.parse(readFileSync(join(project, "knowledge-compliance.json"), "utf8"))
const reference = resolve(project, manifest.knowledgeRoot)
if (!existsSync(reference)) {
  const local = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {}
  const source = process.env.DESIGN_MOTION_KNOWLEDGE || local.DESIGN_MOTION_KNOWLEDGE
  if (!source || !existsSync(source))
    throw new Error(
      "DesignMotionKnowledgeの原本がありません。DESIGN_MOTION_KNOWLEDGEを既存のcheckoutへ設定してください。参照確認は省略しません。",
    )
  symlinkSync(realpathSync(source), reference, process.platform === "win32" ? "junction" : "dir")
}
const root = realpathSync(reference)
const release = process.argv.includes("--release")
const snapshot = process.argv.includes("--snapshot")
if (!manifest.auditRoot)
  throw new Error("knowledge-compliance.json に確認記録のフォルダー auditRoot が必要です。")
const commands = [
  [
    join(root, "scripts/check-site-contract.mjs"),
    "--project",
    project,
    ...(snapshot ? ["--snapshot"] : release ? ["--release"] : []),
  ],
  // The v2 site-delivery checker validates reviews, matching screenshots and evidence itself.
  ...(manifest.version === 1 && !snapshot
    ? [
        [
          join(root, "scripts/check-copied-site-audit.mjs"),
          "--project",
          project,
          "--audit",
          manifest.auditRoot,
          ...(release ? ["--release"] : []),
        ],
      ]
    : []),
]
for (const args of commands) {
  const run = spawnSync(process.execPath, args, { stdio: "inherit" })
  if (run.error) throw run.error
  if (run.status !== 0) process.exitCode = run.status || 1
}
