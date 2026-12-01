// @vitest-environment node
import { convexTest } from "convex-test"
import { afterEach, expect, it, vi } from "vitest"
import { api, internal } from "../../convex/_generated/api"
import schema from "../../convex/schema"

const modules = import.meta.glob("../../convex/**/*.ts")

async function workspace() {
  const db = convexTest(schema, modules)
  const email = "owner@example.test"
  vi.stubEnv("OWNER_EMAIL", email)
  const userId = await db.run(ctx => ctx.db.insert("users", { email }))
  return { db, owner: db.withIdentity({ subject: userId }) }
}

afterEach(() => vi.unstubAllEnvs())

it("keeps answers and blockers during status-only portfolio mutations", async () => {
  const { owner } = await workspace()
  await owner.mutation(api.portfolioWorkspace.bootstrapDefaults, {
    projects: [{ id: "P1", area: "Test", name: "Project", owner: "Owner", status: "Aktívny",
      priority: "P1", horizon: "", nextAction: "", blocker: "Contract", progress: 5 }],
    decisions: [{ id: "D1", projectId: "P1", question: "Proceed?", recommendation: "Yes", alternatives: [],
      reason: "", impact: "", deadline: "", status: "Nové", context: "", source: "Test", answer: "Approved budget" }],
  })
  await owner.mutation(api.portfolioWorkspace.updateDecision, { decisionId: "D1", status: "Schválené" })
  await owner.mutation(api.portfolioWorkspace.updateProject, { projectId: "P1", progress: 25 })
  const before = await owner.query(api.portfolioWorkspace.overview, {})
  expect(before.decisions[0]).toMatchObject({ status: "Schválené", answer: "Approved budget" })
  expect(before.projects[0]).toMatchObject({ progress: 25, blocker: "Contract" })
  await owner.mutation(api.portfolioWorkspace.updateProject, { projectId: "P1", blocker: "" })
  expect((await owner.query(api.portfolioWorkspace.overview, {})).projects[0].blocker).toBeUndefined()
})

it("keeps omitted subscription amounts, renewals and integration fields", async () => {
  const { db, owner } = await workspace()
  const manual = { name: "Test service", provider: "Owner", currency: "EUR", billingCycle: "MONTHLY" }
  await owner.mutation(api.homeWorkspace.saveSubscription, { ...manual, amount: 12, nextRenewalDate: "2027-01-15" })
  await owner.mutation(api.homeWorkspace.saveSubscription, { ...manual, provider: "Updated" })
  const inputs = { subscriptionId: "external:test", name: "Test", provider: "Provider", category: "PERSONAL",
    billingCycle: "YEARLY", status: "ACTIVE", source: "Test" }
  await db.mutation(internal.personalOps.upsertSubscription, { ...inputs, currency: "USD", cancellationUrl: "https://example.test/cancel" })
  await db.mutation(internal.personalOps.upsertSubscription, { ...inputs, amount: 0 })
  const { subscriptions } = await owner.query(api.homeWorkspace.overview, {})
  expect(subscriptions.find(row => row.name === manual.name)).toMatchObject({ amount: 12,
    nextRenewalAt: Date.parse("2027-01-15T12:00:00Z"), provider: "Updated" })
  expect(subscriptions.find(row => row.subscriptionId === inputs.subscriptionId)).toMatchObject({ amount: 0,
    currency: "USD", cancellationUrl: "https://example.test/cancel" })
})

it("keeps existing check-in scores and notes when a later session submits only a new score", async () => {
  const { owner } = await workspace()
  const date = "2026-12-01"
  await owner.mutation(api.healthWorkspace.saveCheckin, { date, mood: 7, note: "Original note" })
  await owner.mutation(api.healthWorkspace.saveCheckin, { date, energy: 4 })
  expect((await owner.query(api.healthWorkspace.overview, {})).checkins[0]).toMatchObject({ mood: 7, energy: 4, note: "Original note" })
  await owner.mutation(api.healthWorkspace.saveCheckin, { date, note: "" })
  expect((await owner.query(api.healthWorkspace.overview, {})).checkins[0]).toMatchObject({ mood: 7, energy: 4, note: "" })
})
