import { convexTest } from "convex-test"
import { describe, expect, it } from "vitest"
import { internal } from "../../convex/_generated/api"
import { reviewCompletionDecision, validCurrency, validIsoDate, validateFinanceResolution } from "../../convex/financeReviews"
import schema from "../../convex/schema"

const modules = import.meta.glob("../../convex/**/*.ts")

describe("finance review validation", () => {
  it("accepts a real delivery date and ISO currency for an invoice", () => {
    expect(validateFinanceResolution({
      deliveryDate: "2026-09-30", category: "Doklady", currency: "EUR",
    })).toBeNull()
  })

  it("rejects impossible calendar dates", () => {
    expect(validIsoDate("2026-02-29")).toBe(false)
    expect(validateFinanceResolution({
      deliveryDate: "2026-02-29", category: "Doklady", currency: "EUR",
    })).toBe("Dátum dodania nie je platný.")
  })

  it("requires currency for incoming and issued invoices", () => {
    expect(validateFinanceResolution({
      deliveryDate: "2026-09-30", category: "Doklady",
    })).toMatch(/mena/i)
    expect(validateFinanceResolution({
      deliveryDate: "2026-09-30", category: "Vystavene_FA", currency: "EURO",
    })).toMatch(/mena/i)
  })

  it("allows a statement resolution without inventing a currency", () => {
    expect(validateFinanceResolution({
      deliveryDate: "2026-09-30", category: "Vypisy",
    })).toBeNull()
  })

  it("accepts only uppercase ISO-like currencies and known destinations", () => {
    expect(validCurrency("USD")).toBe(true)
    expect(validCurrency("eur")).toBe(false)
    expect(validateFinanceResolution({
      deliveryDate: "2026-09-30", category: "Archive", currency: "EUR",
    })).toMatch(/priečinok/i)
  })
})

describe("finance review completion", () => {
  it("accepts success only from READY with Drive evidence", () => {
    expect(reviewCompletionDecision("READY", true, "file-1", "https://drive.google.com/file/d/file-1/view")).toBe("APPLY")
    expect(reviewCompletionDecision("READY", true)).toBe("MISSING_EVIDENCE")
  })

  it("does not allow a late callback to regress a resolved review", () => {
    expect(reviewCompletionDecision("RESOLVED", false)).toBe("ALREADY_RESOLVED")
    expect(reviewCompletionDecision("REVIEW_REQUIRED", true, "file-1", "https://example.test")).toBe("INVALID_STATE")
    expect(reviewCompletionDecision("FAILED", true, "file-1", "https://example.test")).toBe("INVALID_STATE")
  })
})

it("dismisses a matched staged signature without affecting invoices or reopening it on retry", async () => {
  const t = convexTest(schema, modules)
  const image = {
    documentId: "WOF-sha256-" + "a".repeat(64), source: "gmail-review-2026-12-03",
    sourceFileId: "drive-image-id", sourceFileName: "image001.png",
    fileUrl: "https://drive.google.com/file/d/drive-image-id/view",
    supplier: "", invoiceNumber: "", reviewReason: "No document data",
  }
  const invoice = { ...image, documentId: "WOF-sha256-" + "b".repeat(64), totalAmount: 0 }
  const signature = await t.mutation(internal.financeReviews.upsertFromN8n, image)
  await t.mutation(internal.financeReviews.upsertFromN8n, invoice)
  const dismiss = (documentId: string, sourceFileId: string) =>
    t.mutation(internal.financeReviews.dismissInlineImageFromN8n, { documentId, sourceFileId })
  expect(await dismiss(image.documentId, "another-file-id")).toEqual({ ok: false, code: "NOT_FOUND" })
  expect(await dismiss(invoice.documentId, invoice.sourceFileId)).toEqual({ ok: false, code: "NOT_ELIGIBLE" })
  expect(await dismiss(image.documentId, image.sourceFileId)).toEqual({ ok: true, code: "DISMISSED" })
  expect(await dismiss(image.documentId, image.sourceFileId)).toEqual({ ok: true, code: "DISMISSED" })
  expect(await t.mutation(internal.financeReviews.upsertFromN8n, image)).toEqual({ id: signature.id, created: false })
  expect(await t.mutation(internal.financeReviews.setResolution, {
    id: signature.id, deliveryDate: "2026-12-03", category: "Doklady", currency: "EUR", resolvedBy: "owner",
  })).toEqual({ ok: false, status: "DISMISSED" })
  expect((await t.query(internal.financeReviews.listReviewRows, {})).map(row => row.documentId))
    .toEqual([invoice.documentId])
  expect(await t.query(internal.financeReviews.listReadyRows, {})).toEqual([])
  expect(await t.run(ctx => ctx.db.get(signature.id))).toMatchObject({
    status: "DISMISSED", sourceFileId: image.sourceFileId,
  })
})
