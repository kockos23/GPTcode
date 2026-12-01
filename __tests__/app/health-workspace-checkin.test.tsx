import { fireEvent, render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import { HealthWorkspace } from "@/components/health-workspace"

const { saveCheckin } = vi.hoisted(() => ({ saveCheckin: vi.fn(async () => ({ ok: true })) }))

vi.mock("convex/react", () => ({
  useQuery: () => ({ daily: [], habits: [], logs: [], supplements: [], checkins: [
    { _id: "fixture", checkinId: "manual:2026-07-14", date: "2026-07-14", note: "Saved note" },
  ] }),
  useMutation: () => saveCheckin,
}))

it("keeps an untouched saved note and resets input when switching days", () => {
  render(<HealthWorkspace notify={() => {}} />)
  const date = screen.getByLabelText("Dátum check-inu")
  const mood = screen.getByLabelText("Nálada")
  const note = screen.getByPlaceholderText(/^Poznámka: choroba/)
  const save = screen.getByRole("button", { name: "Uložiť check-in" })

  fireEvent.change(date, { target: { value: "2026-07-14" } })
  expect(note).toHaveValue("Saved note")
  fireEvent.change(mood, { target: { value: "7" } })
  fireEvent.click(save)
  expect(saveCheckin).toHaveBeenLastCalledWith(expect.objectContaining({ date: "2026-07-14", mood: 7, note: undefined }))

  fireEvent.change(note, { target: { value: "" } })
  fireEvent.click(save)
  expect(saveCheckin).toHaveBeenLastCalledWith(expect.objectContaining({ note: "" }))

  fireEvent.change(date, { target: { value: "2026-07-15" } })
  expect(mood).toHaveValue("")
  expect(note).toHaveValue("")
})
