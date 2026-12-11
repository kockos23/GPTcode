import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { CommandActivity } from '@/components/command-activity'
import { EmailCalendarDraft } from '@/components/email-calendar-draft'

const { overview, decide } = vi.hoisted(() => ({ overview: vi.fn(), decide: vi.fn() }))

vi.mock('convex/react', () => ({ useQuery: overview, useMutation: () => decide }))

beforeEach(() => {
  overview.mockReset()
  decide.mockReset()
})

it('queues the email calendar draft through the existing NORA command path', async () => {
  const submitCommand = vi.fn(async () => ({ id: 'calendar-command' }))
  const onQueued = vi.fn()
  render(<EmailCalendarDraft title="Pozvánka" submitCommand={submitCommand} onQueued={onQueued} onClose={vi.fn()} />)

  const submit = screen.getByRole('button', { name: 'Zaradiť na schválenie' })
  expect(submit).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Začiatok'), { target: { value: '2026-12-02T14:30' } })
  fireEvent.change(screen.getByLabelText('Koniec'), { target: { value: '2026-12-02T14:45' } })
  fireEvent.click(submit)

  await waitFor(() => expect(onQueued).toHaveBeenCalledWith('calendar-command'))
  expect(submitCommand).toHaveBeenCalledExactlyOnceWith({
    command: 'Vytvoriť udalosť „Pozvánka“ · 2026-12-02 14:30 až 2026-12-02 14:45 (Bratislava)',
    contextType: 'EmailCalendarEvent', channel: 'Inbox Radar', agentId: 'NORA',
    contextId: JSON.stringify({ title: 'Pozvánka', start: '2026-12-02T14:30', end: '2026-12-02T14:45' }),
  })
})

it('shows approval for the queued calendar command only once it is ready', async () => {
  const command = { id: 'calendar-command', command: 'Pozvánka', targetApp: 'Google Calendar', agent: 'NORA', attempt: 0, events: [] }
  overview.mockReturnValue([{ ...command, id: 'another-command', status: 'WAITING_APPROVAL' }])
  const { rerender } = render(<CommandActivity highlightId={command.id} onlyHighlighted />)
  expect(screen.queryByRole('button', { name: 'Detail' })).not.toBeInTheDocument()

  overview.mockReturnValue([{ ...command, status: 'NEW' }])
  rerender(<CommandActivity highlightId={command.id} onlyHighlighted />)
  fireEvent.click(screen.getByRole('button', { name: 'Detail' }))
  expect(screen.queryByRole('button', { name: 'Schváliť vykonanie' })).not.toBeInTheDocument()

  overview.mockReturnValue([{ ...command, status: 'WAITING_APPROVAL' }])
  decide.mockResolvedValue({ ok: true, status: 'NEW' })
  rerender(<CommandActivity highlightId={command.id} onlyHighlighted />)
  fireEvent.click(screen.getByRole('button', { name: 'Schváliť vykonanie' }))
  await waitFor(() => expect(decide).toHaveBeenCalledExactlyOnceWith({ commandId: command.id, decision: 'APPROVE' }))
})

it.each(['Dashboard', 'NORA workspace'] as const)('queues a structured event from %s', async channel => {
  const submitCommand = vi.fn(async () => ({ id: 'calendar-command' }))
  const onQueued = vi.fn()
  render(<EmailCalendarDraft title="Plánovanie" channel={channel} submitCommand={submitCommand}
    onQueued={onQueued} onClose={vi.fn()} />)

  fireEvent.change(screen.getByLabelText('Začiatok'), { target: { value: '2026-12-02T14:30' } })
  fireEvent.change(screen.getByLabelText('Koniec'), { target: { value: '2026-12-02T14:45' } })
  fireEvent.click(screen.getByRole('button', { name: 'Zaradiť na schválenie' }))

  await waitFor(() => expect(onQueued).toHaveBeenCalledWith('calendar-command'))
  expect(submitCommand).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    contextType: 'CalendarEvent', channel, agentId: 'NORA',
    contextId: JSON.stringify({ title: 'Plánovanie', start: '2026-12-02T14:30', end: '2026-12-02T14:45' }),
  }))
})
