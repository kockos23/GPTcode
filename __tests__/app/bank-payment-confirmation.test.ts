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

it("refuses a second bank confirmation for a payable that is already waiting or confirmed", async () => {
  const db = convexTest(schema, modules)
  const date = "2026-12-01"
  const [firstId, secondId] = await db.run(async ctx => {
    const statementId = await ctx.db.insert("bankStatements", {
      sourceFileId: "fixture-dup", sourceFileName: "fixture.csv", sourceFileUrl: "https://example.test/fixture",
      accountKey: "fixture", accountLabel: "Fixture", currency: "EUR", accountNumberMasked: "***",
      statementNumber: "1", periodStart: date, periodEnd: date, openingBalance: 240, closingBalance: 0,
      incomeTotal: 0, expenseTotal: 240, transactionCount: 2, duplicateCount: 0, importedAt: 1, status: "NAČÍTANÝ",
    })
    const row = (operationId: string) => ctx.db.insert("bankTransactions", {
      statementId, accountKey: "fixture", operationId, bookedOn: date, amount: -120, currency: "EUR",
      counterpartyAccount: "", counterpartyName: "", bankName: "", constantSymbol: "", variableSymbol: "",
      specificSymbol: "", note: "", recipientMessage: "", transactionType: "", bic: "", instructionId: "",
      matchStatus: "NAVRHNUTÁ", matchedPayableId: "fixture-doc",
    })
    return [await row("op-1"), await row("op-2")] as const
  })
  const first = await db.mutation(internal.financeCommands.enqueue, {
    commandId: "PAY-1", type: "MARK_PAID", createdBy: "owner@example.test",
    payload: { documentIds: ["fixture-doc"], paymentDate: date, amount: 120, bankTransactionId: firstId },
    bankMatch: { transactionId: firstId, documentIds: ["fixture-doc"] },
  })
  expect(first?.created).toBe(true)
  expect((await db.query(internal.bankStatements.getTransactionById, { id: firstId }))?.matchStatus).toBe("ČAKÁ NA ZÁPIS")
  expect(await db.mutation(internal.financeCommands.enqueue, {
    commandId: "PAY-2", type: "MARK_PAID", createdBy: "owner@example.test",
    payload: { documentIds: ["fixture-doc"], paymentDate: date, amount: 120, bankTransactionId: secondId },
    bankMatch: { transactionId: secondId, documentIds: ["fixture-doc"] },
  })).toBeNull()
  expect((await db.query(internal.bankStatements.getTransactionById, { id: secondId }))?.matchStatus).toBe("NAVRHNUTÁ")
  const claims = await db.mutation(internal.financeCommands.claimPending, {})
  expect(claims).toHaveLength(1)
  expect((await db.mutation(internal.financeCommands.complete, {
    commandId: claims[0].commandId, attempt: claims[0].attempts, ok: true,
  })).status).toBe("COMPLETED")
  expect(await db.mutation(internal.financeCommands.enqueue, {
    commandId: "PAY-2", type: "MARK_PAID", createdBy: "owner@example.test",
    payload: { documentIds: ["fixture-doc"], paymentDate: date, amount: 120, bankTransactionId: secondId },
    bankMatch: { transactionId: secondId, documentIds: ["fixture-doc"] },
  })).toBeNull()
})

it("returns a rejected bank payment to the proposal queue", async () => {
  const db = convexTest(schema, modules)
  const date = "2026-12-01"
  const id = await db.run(async ctx => {
    const statementId = await ctx.db.insert("bankStatements", {
      sourceFileId: "fixture-fail", sourceFileName: "fixture.csv", sourceFileUrl: "https://example.test/fixture",
      accountKey: "fixture", accountLabel: "Fixture", currency: "EUR", accountNumberMasked: "***",
      statementNumber: "1", periodStart: date, periodEnd: date, openingBalance: 120, closingBalance: 0,
      incomeTotal: 0, expenseTotal: 120, transactionCount: 1, duplicateCount: 0, importedAt: 1, status: "NAČÍTANÝ",
    })
    return await ctx.db.insert("bankTransactions", {
      statementId, accountKey: "fixture", operationId: "op-fail", bookedOn: date, amount: -120, currency: "EUR",
      counterpartyAccount: "", counterpartyName: "", bankName: "", constantSymbol: "", variableSymbol: "",
      specificSymbol: "", note: "", recipientMessage: "", transactionType: "", bic: "", instructionId: "",
      matchStatus: "NAVRHNUTÁ", matchedPayableId: "fixture-doc",
    })
  })
  expect((await db.mutation(internal.financeCommands.enqueue, {
    commandId: "PAY-FAIL", type: "MARK_PAID", createdBy: "owner@example.test",
    payload: { documentIds: ["fixture-doc"], paymentDate: date, amount: 120, bankTransactionId: id },
    bankMatch: { transactionId: id, documentIds: ["fixture-doc"] },
  }))?.created).toBe(true)
  const claims = await db.mutation(internal.financeCommands.claimPending, {})
  expect((await db.mutation(internal.financeCommands.complete, {
    commandId: claims[0].commandId, attempt: claims[0].attempts, ok: false, error: "already paid",
  })).status).toBe("FAILED")
  expect((await db.query(internal.bankStatements.getTransactionById, { id }))?.matchStatus).toBe("NAVRHNUTÁ")
})
