# Chief of Staff — operations runbook

## Kalendárové piloty NORA z 30. novembra 2026

- **Telegram.** NORA prečítala testovaciu fotku pozvánky a poslala návrh na 2. decembra o 14:00–14:15 SEČ. Po potvrdení vlastníkom kontrola hlavného Google Kalendára našla presne jednu potvrdenú udalosť v danom termíne.
- **Web.** Návrh z Inbox Radar prešiel schválením vlastníka v Command Centre. Fronta v Convexe uviedla stav `DONE`. Kontrola hlavného Google Kalendára našla presne jednu potvrdenú udalosť prepojenú s týmto príkazom na 2. decembra o 14:30–14:45 SEČ.

Tlačidlo **Do kalendára** je pri maily na stránke **Dnes** aj v detaile správy v **Inbox Radar**. V detaile správy sa stav príkazu zobrazí priamo pod akciami. Keď príkaz prejde do stavu **Čaká na schválenie**, otvor **Detail** a vyber **Schváliť vykonanie**.

Októbrová faktúra Orange bola 30. 11. 2026 spárovaná s riadkom v registri pomocou kontrolných súčtov oboch PDF. Číslo faktúry bolo overené v registri.

Stav zo snapshotu a pilot ChatGPT sú v [ChatGPT operations](CHATGPT_OPERATIONS.md).

## Production data flow

The dashboard reads a bounded Convex snapshot. `NORA — Chief of Staff Snapshot Sync` reads the Control Center Google Sheet through native Google OAuth at 07:05 and 17:05 Europe/Bratislava and writes it to the authenticated endpoint `/integrations/n8n/chief-of-staff/snapshot`.

Dashboard-created tasks and commands are written directly to Convex and merged with the imported snapshot by stable IDs. They therefore remain visible even when Google Sheets is temporarily unavailable. Agent task approvals update the cached work queue atomically. A later worker may mirror these native records back to Sheets, but Sheets is no longer on the synchronous user-action path.

Until the first successful production sync, the old Macaly/Composio read path remains a fallback. Remove it only after the Convex snapshot has been populated and the dashboard has passed a live read test.

## Workflows

- `NORA — Chief of Staff Snapshot Sync`: Control Center snapshot at 07:05 and 17:05.
- `NORA — Chief of Staff Health Monitor`: freshness check at 07:45 and 17:45.
- Both workflows use NORA's dedicated error monitor `kGkyEMhtp7qdGtFI`, keep error executions, discard successful payloads and have a 15-minute timeout.
- Both are active in production. For a new environment, keep them inactive until the matching Convex endpoints have been deployed.

The health endpoint returns HTTP 503 when no snapshot exists or its last source sync is more than 26 hours old. This intentionally fails the n8n health execution so NORA sends an alert.

## Controlled cutover

1. Deploy the Convex schema and functions.
2. Run the snapshot workflow manually once while inactive.
3. Confirm HTTP 200 and a non-empty Agent Registry in the dashboard.
4. Confirm dashboard task creation survives a refresh.
5. Activate Snapshot Sync.
6. Run Health Monitor manually and confirm HTTP 200, then activate it.
7. Review n8n execution metadata after the next scheduled cycle.
8. Only then remove the Macaly/Composio fallback from `convex/liveBriefing.ts`.

## Live Gmail and Calendar sources

Since 17 November 2026 the snapshot workflow reads the owner's unread Gmail messages from the previous seven days (excluding promotions, social and forum categories) and the next fourteen days from the primary Google Calendar. Gmail, Calendar and Control Center Sheets use separate NORA credentials under the owner's account. The controlled live run wrote 50 bounded email items, 4 calendar events, 17 agents and 3 tasks to Convex with no source errors.

## Recovery

The dashboard records work queue approvals in Convex. A scheduled snapshot refresh retains the decision while the source row is still awaiting approval and its contents have the same revision. If the source status or contents change, the incoming row takes precedence.

The production NORA morning Telegram briefing sends an image. Task and event titles appear in the image, and the Telegram caption contains fixed wording, a date, an optional time, and the dashboard link. Use `scripts/enable-rpm-photo.mjs` as the reference for that workflow. `scripts/add-rpm-telegram-brief.mjs` is for the text briefing and rejects an existing photo sender.

If snapshot sync fails, the dashboard continues serving the last successful bounded snapshot and native Convex tasks/commands. Check the NORA Telegram alert, then the failed n8n node. Do not clear the snapshot as a recovery step. Re-run the sync after fixing Google OAuth or network access; upsert semantics replace the primary snapshot without duplicating it.

WOF Events restore requires a verified identity in the Archive mailbox. The command worker reports a failed command before any provider move when it only has the UID from INBOX. Inbox Radar directs users to restore archived IMAP messages in WOF Events webmail. Gmail messages can still be restored from Inbox Radar.

## Produkčné overenie 30. novembra 2026

- NORA Command Execution Worker používa opravené generovanie Gmail konceptov, výraz pre zápis konceptu, overenie návratu Gmail vlákna do Inboxu a poistku pre WOF Events IMAP. Pred každou zmenou boli uložené návratové hodnoty. Pri nasadení sa zachovali credentials, nastavenia aj aktívny stav.
- Gmail pilot vytvoril jeden koncept zo syntetického vstupu so simulovanou odpoveďou modelu. Druhý pilot overil skutočnú odpoveď modelu a zostavenie Gmail MIME zo syntetického vstupu bez ďalšieho zápisu do schránky. Vlastnícky tok od zadania príkazu v dashboarde po stav príkazu v Convexe je samostatné overenie.
- Čítanie Gmailu, Sheets a Kalendára cez pripojenia NORA a čítanie Drive a Sheets cez pripojenia SARA vrátilo HTTP 200. Kontroly zdravia NORA aj SARA vrátili HTTP 200. SARA hlásila nula problémov a register bol aktualizovaný o 07:27. Posledný bankový import v Convexe bol zo 17. novembra. V nakonfigurovaných priečinkoch Drive nebol po tomto importe upravený žiadny CSV ani PDF výpis podľa rovnakého filtra, aký používa produkčný import.
- Jednorazové workflowy použité na overenie sú neaktívne. Historické chyby ostávajú v histórii.

### Stav po ďalšej kontrole o 16:03 SEČ

- **NORA.** Convex vrátil HTTP 200 a snapshot z 07:05:07 SEČ s nulou chýb zdrojov. Čítanie cez rovnaké pripojenia ku Gmailu, Sheets a Kalendáru vrátilo HTTP 200.
- **SARA.** Convex vrátil HTTP 200, register z 07:27:01 SEČ a nulu čakajúcich, spracovávaných aj zlyhaných príkazov. Čítanie Drive a Sheets vrátilo HTTP 200. Posledný bankový import zostal zo 17. novembra. Posledné uložené chyby sú historické. Nastavenia workflowov z tejto skupiny vypínajú ukladanie úspešných behov.
- **VERA.** Týždenný digest má uložený úspech z 30. novembra o 07:40 a Telegram intake z 26. novembra o 11:42 SEČ. Kontrola produkčných endpointov 30. novembra o 13:28 SEČ vrátila HTTP 401 bez tokenu a HTTP 200 s tokenom.
- Jednorazový kontrolný workflow NORA a SARA vykonal sedem požiadaviek GET, uložil jeden úspešný beh a po kontrole bol deaktivovaný.
