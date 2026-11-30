// @vitest-environment node
import { convexTest } from "convex-test"
import { expect, it } from "vitest"
import { internal } from "../../convex/_generated/api"
import schema from "../../convex/schema"

const modules = import.meta.glob("../../convex/**/*.ts")

it("retains the first VERA original and discards a duplicate upload", async () => {
  const db = convexTest(schema, modules)
  const sourceKey = "telegram:1:2"
  const original = await db.run(ctx => ctx.storage.store(new Blob(["original"])))
  const created = await db.mutation(internal.ideaVault.upsertCapture, {
    payload: { sourceKey, source: "telegram", rawText: "Test" },
  })
  expect(created.ok).toBe(true)
  expect(await db.mutation(internal.ideaVault.attachFile, { sourceKey, storageId: original }))
    .toEqual({ attached: true, storageId: original })
  const retry = await db.run(ctx => ctx.storage.store(new Blob(["retry"])))
  const attached = await db.mutation(internal.ideaVault.attachFile, { sourceKey, storageId: retry })
  expect(attached).toEqual({ attached: true, storageId: original })
  await db.mutation(internal.ideaVault.upsertCapture, {
    payload: { sourceKey, source: "telegram", rawText: "Test po opakovaní" },
  })
  await db.run(async ctx => {
    expect(await ctx.storage.getUrl(original)).toBeTruthy()
    expect(await ctx.storage.getUrl(retry)).toBeNull()
    expect((await ctx.db.query("ideaCaptures").unique())?.fileStorageId).toBe(original)
  })
})
