import { describe, expect, it } from "vitest"
import { assignUniquePayableProposals, findBestPayableMatch, type MatchablePayable, type MatchableTransaction } from "../../convex/paymentMatching"
import { paymentMatchHoldsPayable, paymentMatchIsLocked } from "../../convex/bankStatements"

const transaction: MatchableTransaction = {
  id: "tx-1", amount: -120, currency: "EUR", bookedOn: "2026-10-05",
  counterpartyName: "Dodávateľ SK s.r.o.", variableSymbol: "20260019",
  note: "", recipientMessage: "Úhrada faktúry 2026/0019",
}

const payable: MatchablePayable = {
  id: "doc-1", supplier: "Dodávateľ SK, s.r.o.", invoiceNumber: "2026/0019",
  dueDate: "2026-10-06", amount: "120,00", currency: "EUR",
  paymentStatus: "Neoverené", paidAmount: "",
}

describe("payment matching", () => {
  it("proposes an exact amount and variable-symbol match", () => {
    const result = findBestPayableMatch(transaction, [payable])
    expect(result?.payableId).toBe("doc-1")
    expect(result?.score).toBeGreaterThanOrEqual(100)
  })

  it("matches an exact amount and supplier when no variable symbol is present", () => {
    const result = findBestPayableMatch({ ...transaction, variableSymbol: "", recipientMessage: "" }, [payable])
    expect(result?.payableId).toBe("doc-1")
  })

  it("does not propose an ambiguous equal-score match", () => {
    const second = { ...payable, id: "doc-2", invoiceNumber: "OTHER", supplier: "Dodávateľ SK s.r.o." }
    const result = findBestPayableMatch({ ...transaction, variableSymbol: "", recipientMessage: "" }, [payable, second])
    expect(result).toBeNull()
  })

  it("does not match incoming transactions", () => {
    expect(findBestPayableMatch({ ...transaction, amount: 120 }, [payable])).toBeNull()
  })

  it("does not match another currency", () => {
    expect(findBestPayableMatch(transaction, [{ ...payable, currency: "USD" }])).toBeNull()
  })

  it("ignores already paid documents", () => {
    expect(findBestPayableMatch(transaction, [{ ...payable, paymentStatus: "Uhradené" }])).toBeNull()
  })

  it("allows a partial payment only with a strong reference", () => {
    const result = findBestPayableMatch({ ...transaction, amount: -60 }, [payable])
    expect(result?.payableId).toBe("doc-1")
    expect(findBestPayableMatch({ ...transaction, amount: -60, variableSymbol: "", recipientMessage: "" }, [payable])).toBeNull()
  })

  it("uses only the remaining balance after a previous partial payment", () => {
    expect(findBestPayableMatch({ ...transaction, amount: -40 }, [{ ...payable, paidAmount: "80,00" }])?.payableId).toBe("doc-1")
    expect(findBestPayableMatch({ ...transaction, amount: -40.02 }, [{ ...payable, paidAmount: "80,00" }])).toBeNull()
  })

  it("parses grouped European amounts without rounding them to the wrong value", () => {
    const large = { ...payable, amount: "1.535,00" }
    expect(findBestPayableMatch({ ...transaction, amount: -1535 }, [large])?.payableId).toBe("doc-1")
  })

  it("parses grouped English amounts without rounding them to the wrong value", () => {
    const large = { ...payable, amount: "1,535.00" }
    expect(findBestPayableMatch({ ...transaction, amount: -1535 }, [large])?.payableId).toBe("doc-1")
  })

  it("locks a bank match while its register command is pending", () => {
    expect(paymentMatchIsLocked("ČAKÁ NA ZÁPIS")).toBe(true)
    expect(paymentMatchIsLocked("POTVRDENÁ")).toBe(true)
    expect(paymentMatchIsLocked("ZAMIETNUTÁ")).toBe(true)
    expect(paymentMatchIsLocked("NAVRHNUTÁ")).toBe(false)
    expect(paymentMatchHoldsPayable("ČAKÁ NA ZÁPIS")).toBe(true)
    expect(paymentMatchHoldsPayable("POTVRDENÁ")).toBe(true)
    expect(paymentMatchHoldsPayable("NAVRHNUTÁ")).toBe(false)
  })

  it("does not propose the same payable for two equally strong bank payments", () => {
    const first = findBestPayableMatch(transaction, [payable])
    const second = findBestPayableMatch({ ...transaction, id: "tx-2" }, [payable])
    expect(first?.payableId).toBe("doc-1")
    expect(second?.payableId).toBe("doc-1")
    expect(assignUniquePayableProposals([
      { transactionId: "tx-1", payableId: "doc-1", score: first!.score, reason: first!.reason },
      { transactionId: "tx-2", payableId: "doc-1", score: second!.score, reason: second!.reason },
    ])).toEqual([])
  })

  it("keeps the stronger of two proposals for one payable", () => {
    expect(assignUniquePayableProposals([
      { transactionId: "tx-weak", payableId: "doc-1", score: 80, reason: "weak" },
      { transactionId: "tx-strong", payableId: "doc-1", score: 130, reason: "strong" },
    ])).toEqual([
      { transactionId: "tx-strong", payableId: "doc-1", score: 130, reason: "strong" },
    ])
  })
})

