# SARA WOF — cieľová produkčná architektúra

Chief of Staff dashboard synchronization, health monitoring and cutover are documented in `docs/CHIEF_OF_STAFF_OPERATIONS.md`.

## Rozhodnutie

Macaly zostáva miestom, kde sa projekt vyvíja a kde používateľ pracuje s rozhraním. Convex je operačná databáza, API a auditná vrstva. n8n je jediná automatizačná/orchestračná vrstva. Bežné operácie Google služieb používajú natívne n8n konektory a vlastné Google OAuth poverenia; nemajú prechádzať cez Composio.

```text
Gmail ──native OAuth──> n8n ──validated events──> Convex ──> Macaly UI
                         │                         │
                         ├──native OAuth──> Drive  └── review/outbox
                         ├──native OAuth──> Sheets
                         └──native OAuth──> Calendar
```

Composio zostáva voliteľná výnimka pre jednorazové agentné úlohy, ktoré nemajú vhodný priamy konektor. Nesmie byť v hlavnej ceste príjmu dokladov, synchronizácie tabuliek, bankových výpisov ani live briefingu.

## Vlastníctvo dát

| Oblasť | System of record | Poznámka |
| --- | --- | --- |
| Binárny účtovný doklad | Google Drive | Faktúra sa uloží podľa dátumu dodania/DUZP alebo podľa dátumu vystavenia, ak údaj o dodaní chýba. |
| Stav spracovania, review a audit | Convex | UI nečíta prevádzkový stav priamo zo Sheets. |
| Zdrojová správa a príloha pred zaradením | Gmail | Pri nejasnom dátume ostáva príloha v Gmaili; Convex drží stabilné ID správy/prílohy. |
| Banková transakcia | Convex + nemenný zdrojový výpis v Drive | Opakovaný import je idempotentný podľa účtu a ID operácie. |
| Účtovný/reportovací register | Google Sheets | Synchronizovaná kompatibilná/reportovacia vrstva, nie workflow engine. |
| Workflow definície a vykonávanie | n8n | Export workflowov sa po pripojení n8n verziuje v repozitári bez credential ID a tajomstiev. |

## Povinné n8n workflowy

### `wof-finance-01-gmail-intake`

- Trigger: Gmail label `WOF_FINANCE_INTAKE` cez natívny Gmail Trigger.
- Každá príloha dostane idempotency key `gmail:<messageId>:<attachmentId>`.
- Zo správ s PDF prílohou sa vynechajú genericky pomenované obrázky `image*.png/jpg/jpeg`, ktorých obsah sa zhoduje s vloženým obrázkom v HTML tej istej správy.
- Text/OCR určí dátum dodania/DUZP, typ dokumentu a dôkaz použitý pri klasifikácii.
- Emailový dátum, predmet ani názov súboru nikdy neurčuje účtovný mesiac.
- Jednoznačný doklad sa uloží cez natívny Google Drive node a n8n zapíše výsledok do Convex.
- Nejednoznačný doklad sa nezaradí; Convex vytvorí review položku s odkazom na pôvodnú Gmail prílohu.

### `wof-finance-02-review-resolution`

- Trigger: podpísaná požiadavka/outbox udalosť z Convex po rozhodnutí používateľa.
- n8n znovu načíta konkrétnu Gmail prílohu natívnym konektorom, vytvorí mesačný priečinok, ak chýba, a uloží súbor.
- Dokončenie sa zapíše do Convex; opakovanie tej istej udalosti nevytvorí duplikát.

### `wof-finance-03-bank-import`

- Trigger: nový CSV/PDF súbor vo vyhradenom priečinku Drive alebo plánované kontrolné vyhľadanie.
- Stiahne súbor natívnym Drive node, zachová zdrojový súbor a odovzdá normalizované údaje do Convex.
- Párovanie vytvára iba návrhy. Potvrdenie používateľom je samostatná auditovaná udalosť.
- Convex obsahuje autentizovaný endpoint `POST /integrations/n8n/bank-statements`, ktorý prijíma CSV iba od n8n cez `N8N_INTEGRATION_SECRET`, používa existujúci parser a zapisuje do existujúcich tabuliek `bankStatements` a `bankTransactions`.
- Endpoint a n8n CSV workflow sa aktivujú až po nasadení platnej Convex deployment/site URL a rovnakého integračného secretu na oboch stranách; dovtedy zostáva stará Composio cesta vypnutá.

### Aktívny Drive intake

- n8n workflow `SARA v2 — WOF Finance Drive Intake` sleduje výhradne `01_NA_SPRACOVANIE` o 07:15 a 17:15 Europe/Bratislava.
- Úspešne overený dokument sa presunie a premenuje priamo v cieľovom mesačnom priečinku; nevytvára sa archívna kópia.
- Nejednoznačný dokument zostane vo vstupnom priečinku a zapíše sa do review registra.
- Gmail a Drive používajú rovnaký obsahový SHA-256 identifikátor, takže rovnaký súbor z dvoch kanálov sa nespracuje dvakrát.
- Nejasný dokument zostáva v `01_NA_SPRACOVANIE`; register obsahuje jeho Drive ID a priamy odkaz. Faktúra bez platnej meny sa nesmie automaticky zaradiť.

### Review outbox

- n8n zapisuje review udalosť cez autentizovaný `POST /integrations/n8n/finance-reviews`; `documentId` je idempotency key.
- Macaly číta review položky z Convexu. Rozhodnutie vlastníka uloží dátum dodania, kategóriu a pri faktúrach povinnú ISO menu a zmení stav na `READY`.
- n8n číta pripravené rozhodnutia cez `GET /integrations/n8n/finance-review-resolutions`, presunie pôvodný Drive súbor, aktualizuje existujúci register riadok a výsledok potvrdí cez `POST /integrations/n8n/finance-review-resolutions/complete`.
- Endpointy používajú rovnaký `N8N_INTEGRATION_SECRET` ako bankový import. Bez secretu vracajú 401. Táto cesta nepoužíva Composio.
- Dashboard číta záväzky iba z Convex cache synchronizovanej workflowom Finance Register Sync. Ručné záväzky a úhrady zapisuje do auditovanej Convex fronty; Finance Command Processor si príkazy atómovo rezervuje cez 30-minútový lease, idempotentne ich vykoná v Google Sheets a až následne potvrdí výsledok. Po páde workera sa lease bezpečne obnoví. Poradie behov je príkazy 07:18/17:18, register sync 07:20/17:20 a review resolution 07:25/17:25.
- Kým nie je nasadená platná Convex URL a dokončený kontrolovaný pilot, existujúci Macaly review formulár ostáva iba legacy UI a nesmie sa používať na produkčné Drive položky.
- Historický `00_INBOX` nie je zdrojom tohto workflowu.

### Telegram intake

- Workflow `SARA v2 — WOF Finance Telegram Intake` je pripravený oddelene od NORY.
- Aktivuje sa až po pripojení samostatného credentialu `SARA Telegram Bot`; credential NORY sa nesmie použiť.
- Telegram dokumenty používajú rovnakú extrakciu, validáciu, SHA-256 deduplikáciu a register ako Gmail.
- Live workflow prijíma dokumenty iba z Telegram chatu vlastníka overeného pilotným testom; konkrétne chat ID zostáva iba v n8n a nie je v Gite.

### `wof-finance-04-sheets-sync`

- Trigger: Convex outbox + pravidelná reconciliation kontrola.
- Zapisuje zmeny do Sheets natívnym Google Sheets node.
- Každý zápis má event ID a posledný synchronizačný stav; retry nesmie duplikovať riadok.
- Konflikt sa zaradí do review, nie je potichu prepísaný.

### `wof-core-05-live-briefing-sync`

- Plánovane načíta Calendar, Gmail a potrebné rozsahy Sheets cez natívne nodes.
- Do Convex uloží časovo obmedzený snapshot. Načítanie dashboardu preto nespúšťa sériu externých API volaní.

## Prevádzkové pravidlá

- Credential hodnoty sú iba v n8n credential store alebo správe tajomstiev prostredia; nikdy nie vo workflow JSON, Gite, Convex dátach ani Macaly promptoch.
- n8n volá iba autentizované Convex HTTP endpointy. Každá udalosť má event ID, čas, zdroj a verziu payloadu.
- Retry používa exponenciálny backoff. Po vyčerpaní pokusov vznikne viditeľná review/incident položka.
- Mazanie alebo presun zdrojového emailu nie je súčasťou automatizácie.
- Produkčné workflowy sa najprv spúšťajú s testovacím Gmail labelom a testovacím Drive koreňom.
- `WOF_FINANCE_EMAIL_CRON_ENABLED` ostáva `false`; po migrácii plánuje príjem výlučne n8n.

## Cutover gates

1. n8n API je dostupné pre administráciu a jeho verzia je zaznamenaná.
2. Google credentials sú pripojené priamo v n8n a úspešne prejdú read-only testom pre Gmail, Drive, Sheets a Calendar.
3. Convex URL a autentizovaný integračný endpoint sú nasadené.
4. Workflow exporty sú v Gite bez tajomstiev a prešli fixture testami.
5. Pilot potvrdí správny mesiac podľa dátumu dodania, idempotenciu, review tok a bezpečný retry.
6. Až potom sa aktivujú n8n workflowy. Pôvodný Composio cron sa neaktivuje.

## Aktuálny stav

n8n API na `n8n.viaczakaznikov.sk` je pripojené. Audit potvrdil funkčné natívne Gmail, Google Drive, Google Sheets a OpenAI credentials. Pôvodný aktívny workflow bol deaktivovaný, pretože používal široký Gmail filter a pevný `00_INBOX` cieľ.

Neaktívny pilot `SARA v2 — WOF Finance (DIRECT Google, PILOT)` je vytvorený priamo v n8n a jeho sanitizovaný export je verziovaný v `n8n/workflows/`. Pilot používa existujúce priečinky `07/2026`, `09/2026` a `10/2026`; neznáme obdobie smeruje do review namiesto automatického vytvorenia alebo nesprávneho uloženia. Pred aktiváciou zostáva vykonať kontrolovaný test na označenom Gmail vlákne a následne doplniť bezpečné dynamické provisionovanie budúcich mesiacov.

Routing prešiel interným n8n fixture testom pre septembrovú faktúru doručenú v októbri, chýbajúce DUZP, bankový výpis a Stripe report. Test nevykonal externé zápisy. Pred aktiváciou naďalej zostáva end-to-end pilot s označenou Gmail správou.

Repozitár stále obsahuje prechodné Macaly/Convex volania `composio-execute`. Nie sú cieľovým produkčným riešením a zostávajú vypnuté, kým ich nenahradia autentizované Convex endpointy a n8n synchronizácia.
