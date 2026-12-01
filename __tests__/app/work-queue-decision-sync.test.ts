// @vitest-environment node
import { convexTest } from "convex-test"
import { expect, it } from "vitest"
import { internal } from "../../convex/_generated/api"
import schema from "../../convex/schema"

const modules = import.meta.glob("../../convex/**/*.ts")
const waiting = "ČAKÁ NA SCHVÁLENIE"

it("keeps owner decisions across syncs and lets changed source rows take precedence", async () => {
  const db = convexTest(schema, modules)
  const approved = { id: "task-1", title: "First draft", status: waiting, updated: "2026-11-30" }
  const postponed = { id: "task-2", title: "Review notes", status: waiting, updated: "2026-11-30" }
  const sync = (workQueue: unknown[]) => db.mutation(internal.chiefOfStaff.syncSnapshot, {
    workQueue, calendar: [], emails: [], agents: [], tasks: [], commands: [], sourceErrors: [], syncedAt: Date.now(),
  })
  const rows = async () => (await db.query(internal.chiefOfStaff.getSnapshot, {}))?.workQueue
  await sync([approved, postponed])
  expect((await db.mutation(internal.chiefOfStaff.decideWorkQueueTask, { taskId: approved.id, decision: "approve" })).status).toBe("READY")
  expect((await db.mutation(internal.chiefOfStaff.decideWorkQueueTask, { taskId: postponed.id, decision: "postpone" })).status).toBe("PLÁNOVANÉ")
  await sync([postponed, approved])
  expect(await rows()).toMatchObject([{ id: postponed.id, status: "PLÁNOVANÉ" }, { id: approved.id, status: "READY" }])
  await sync([{ ...approved, title: "Revised draft" }, { ...postponed, status: "DONE" }])
  expect(await rows()).toMatchObject([{ id: approved.id, status: waiting, title: "Revised draft" }, { id: postponed.id, status: "DONE" }])
  await sync([approved, postponed])
  expect(await rows()).toEqual([approved, postponed])
})
