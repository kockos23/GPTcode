// @vitest-environment node
import { convexTest } from "convex-test"
import { afterEach, expect, it, vi } from "vitest"
import { api, internal } from "../../convex/_generated/api"
import schema from "../../convex/schema"

const modules = import.meta.glob("../../convex/**/*.ts")

afterEach(() => vi.unstubAllEnvs())

it("links only a current bank proposal and confirms it with the matching successful callback", async () => {
  const db = convexTest(schema, modules)
  const email = "owner@example.test"
  vi.stubEnv("OWNER_EMAIL", email)
  const user = await db.run(ctx => ctx.db.insert("users", { email }))
  const owner = db.withIdentity({ subject: user })
  const date = "2026-12-01"
  const id = await db.run(async ctx => {
    const statementId = await ctx.db.insert("bankStatements", {
      sourceFileId: "fixture", sourceFileName: "fixture.csv", sourceFileUrl: "https://example.test/fixture",
      accountKey: "fixture", accountLabel: "Fixture", currency: "EUR", accountNumberMasked: "***",
      statementNumber: "1", periodStart: date, periodEnd: date, openingBalance: 30, closingBalance: 20,
      incomeTotal: 0, expenseTotal: 10, transactionCount: 1, duplicateCount: 0, importedAt: 1, status: "NAČÍTANÝ",
    })
    return await ctx.db.insert("bankTransactions", {
      statementId, accountKey: "fixture", operationId: "fixture-op", bookedOn: date, amount: -10, currency: "EUR",
      counterpartyAccount: "", counterpartyName: "", bankName: "", constantSymbol: "", variableSymbol: "",
      specificSymbol: "", note: "", recipientMessage: "", transactionType: "", bic: "", instructionId: "",
      matchStatus: "NAVRHNUTÁ", matchedPayableId: "fixture-doc",
    })
  })
  const transaction = await db.query(internal.bankStatements.getTransactionById, { id })
  expect(transaction?.id).toBe(id)
  const payment = { documentIds: ["fixture-doc"], paymentDate: date, amount: 10, bankTransactionId: transaction!.id }
  expect((await owner.action(api.financeCommands.markPayablePaidManually, { ...payment, documentIds: ["wrong-doc"] })).code)
    .toBe("STALE_BANK_MATCH")
  expect((await owner.action(api.financeCommands.markPayablePaidManually, payment)).ok).toBe(true)
  expect((await db.query(internal.bankStatements.getTransactionById, { id }))?.matchStatus).toBe("ČAKÁ NA ZÁPIS")
  expect((await owner.action(api.financeCommands.markPayablePaidManually, payment)).code).toBe("STALE_BANK_MATCH")
  expect(await db.mutation(internal.bankStatements.rejectProposedMatch, { id, payableId: "fixture-doc" })).toBe(false)
  const claims = await db.mutation(internal.financeCommands.claimPending, {})
  expect(claims).toHaveLength(1)
  expect(claims[0].payload.bankTransactionId).toBe(id)
  const { commandId, attempts } = claims[0]
  expect((await db.mutation(internal.financeCommands.complete, { commandId, attempt: attempts + 1, ok: true })).status)
    .toBe("INVALID_ATTEMPT")
  expect((await db.mutation(internal.financeCommands.complete, { commandId, attempt: attempts, ok: true })).status)
    .toBe("COMPLETED")
  expect((await db.query(internal.bankStatements.getTransactionById, { id }))?.matchStatus).toBe("POTVRDENÁ")
})

it("unlocks a bank match when the register rejects the payment and does not retry that command", async () => {
  const db = convexTest(schema, modules)
  const email = "owner@example.test"
  vi.stubEnv("OWNER_EMAIL", email)
  const user = await db.run(ctx => ctx.db.insert("users", { email }))
  const owner = db.withIdentity({ subject: user })
  const date = "2026-12-01"
  const id = await db.run(async ctx => {
    const statementId = await ctx.db.insert("bankStatements", {
      sourceFileId: "fixture", sourceFileName: "fixture.csv", sourceFileUrl: "https://example.test/fixture",
      accountKey: "fixture", accountLabel: "Fixture", currency: "EUR", accountNumberMasked: "***",
      statementNumber: "1", periodStart: date, periodEnd: date, openingBalance: 30, closingBalance: 20,
      incomeTotal: 0, expenseTotal: 10, transactionCount: 1, duplicateCount: 0, importedAt: 1, status: "NAČÍTANÝ",
    })
    return await ctx.db.insert("bankTransactions", {
      statementId, accountKey: "fixture", operationId: "fixture-op", bookedOn: date, amount: -60, currency: "EUR",
      counterpartyAccount: "", counterpartyName: "", bankName: "", constantSymbol: "", variableSymbol: "",
      specificSymbol: "", note: "", recipientMessage: "", transactionType: "", bic: "", instructionId: "",
      matchStatus: "NAVRHNUTÁ", matchedPayableId: "fixture-doc",
    })
  })
  const payment = { documentIds: ["fixture-doc"], paymentDate: date, amount: 60, bankTransactionId: id }
  expect((await owner.action(api.financeCommands.markPayablePaidManually, payment)).ok).toBe(true)
  const [claim] = await db.mutation(internal.financeCommands.claimPending, {})
  const rejected = await db.mutation(internal.financeCommands.complete, {
    commandId: claim.commandId, attempt: claim.attempts, ok: false, error: "Príkaz PAY: neplatná suma úhrady",
  })
  expect(rejected.status).toBe("FAILED")
  expect((await db.query(internal.bankStatements.getTransactionById, { id }))?.matchStatus).toBe("NAVRHNUTÁ")
  expect(await db.mutation(internal.financeCommands.claimPending, {})).toEqual([])
  expect((await owner.action(api.financeCommands.markPayablePaidManually, payment)).ok).toBe(true)
  const retry = await db.mutation(internal.financeCommands.claimPending, {})
  expect(retry.map(row => row.commandId)).not.toContain(claim.commandId)
  expect(retry).toHaveLength(1)
})

it("stops reclaiming a processing command after three unfinished attempts without unlocking a bank match", async () => {
  const db = convexTest(schema, modules)
  const date = "2026-12-01"
  const now = Date.now()
  const { transactionId, commandId } = await db.run(async ctx => {
    const statementId = await ctx.db.insert("bankStatements", {
      sourceFileId: "fixture", sourceFileName: "fixture.csv", sourceFileUrl: "https://example.test/fixture",
      accountKey: "fixture", accountLabel: "Fixture", currency: "EUR", accountNumberMasked: "***",
      statementNumber: "1", periodStart: date, periodEnd: date, openingBalance: 30, closingBalance: 20,
      incomeTotal: 0, expenseTotal: 10, transactionCount: 1, duplicateCount: 0, importedAt: 1, status: "NAČÍTANÝ",
    })
    const transactionId = await ctx.db.insert("bankTransactions", {
      statementId, accountKey: "fixture", operationId: "fixture-op", bookedOn: date, amount: -60, currency: "EUR",
      counterpartyAccount: "", counterpartyName: "", bankName: "", constantSymbol: "", variableSymbol: "",
      specificSymbol: "", note: "", recipientMessage: "", transactionType: "", bic: "", instructionId: "",
      matchStatus: "ČAKÁ NA ZÁPIS", matchedPayableId: "fixture-doc",
    })
    const commandId = "PAY-EXHAUSTED"
    await ctx.db.insert("financeRegisterCommands", {
      commandId, type: "MARK_PAID",
      payload: { documentIds: ["fixture-doc"], paymentDate: date, amount: 60, bankTransactionId: transactionId },
      status: "PROCESSING", createdBy: "owner@example.test", createdAt: now - 4 * 60 * 60 * 1000,
      updatedAt: now - 31 * 60 * 1000, attempts: 3,
    })
    return { transactionId, commandId }
  })
  expect(await db.mutation(internal.financeCommands.claimPending, {})).toEqual([])
  const command = await db.run(ctx => ctx.db.query("financeRegisterCommands").withIndex("by_command_id", q => q.eq("commandId", commandId)).unique())
  expect(command?.status).toBe("FAILED")
  expect((await db.query(internal.bankStatements.getTransactionById, { id: transactionId }))?.matchStatus).toBe("ČAKÁ NA ZÁPIS")
})
