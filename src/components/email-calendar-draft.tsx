import { useState } from 'react'
import { buildCalendarEvent } from '../../scripts/calendar-command-payload.mjs'

type CalendarCommand = {
  command: string
  contextId: string
  contextType: 'EmailCalendarEvent' | 'CalendarEvent'
  channel: 'Inbox Radar' | 'Dashboard' | 'NORA workspace'
  agentId: 'NORA'
}

export function EmailCalendarDraft({ title, submitCommand, onQueued, onClose, channel = 'Inbox Radar' }: {
  title: string
  channel?: CalendarCommand['channel']
  submitCommand: (command: CalendarCommand) => Promise<{ id: string }>
  onQueued: (commandId: string) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState({ title: title.slice(0, 300), start: '', end: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const canSubmit = draft.title.trim() && draft.start && draft.end > draft.start && !saving

  async function submit() {
    if (!canSubmit) return
    const contextId = JSON.stringify(draft)
    try {
      buildCalendarEvent({ commandId: 'preview', contextId })
    } catch (validationError) {
      setError(validationError instanceof Error ? validationError.message : 'Skontroluj zadaný termín.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const saved = await submitCommand({
        command: `Vytvoriť udalosť „${draft.title.trim()}“ · ${draft.start.replace('T', ' ')} až ${draft.end.replace('T', ' ')} (Bratislava)`,
        contextType: channel === 'Inbox Radar' ? 'EmailCalendarEvent' : 'CalendarEvent', contextId, channel, agentId: 'NORA',
      })
      onQueued(saved.id)
    } catch {
      setError('Návrh sa nepodarilo uložiť. Skús znova.')
    } finally {
      setSaving(false)
    }
  }

  return <form className="email-event-form" onSubmit={event => { event.preventDefault(); void submit() }}>
    <h3>{channel === 'Inbox Radar' ? 'Návrh udalosti z e-mailu' : 'Návrh udalosti'}</h3>
    <label>Názov<input required maxLength={300} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
    <label>Začiatok<input required type="datetime-local" value={draft.start} onChange={event => setDraft({ ...draft, start: event.target.value })} /></label>
    <label>Koniec<input required type="datetime-local" min={draft.start || undefined} value={draft.end} onChange={event => setDraft({ ...draft, end: event.target.value })} /></label>
    <small>Časy sú v pásme Bratislavy. Návrh sa zapíše do hlavného kalendára až po schválení.</small>
    {error && <p className="inbox-feedback" role="alert">{error}</p>}
    <div>
      <button type="submit" className="button-primary" disabled={!canSubmit}>Zaradiť na schválenie</button>
      <button type="button" className="button-secondary" disabled={saving} onClick={onClose}>Zavrieť návrh</button>
    </div>
  </form>
}
