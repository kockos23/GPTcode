# n8n workflowy WOF

## Aktuálny stav

- Pôvodný workflow `d6twgMlkoiJSa4o0` (`SARA — WOF Finance...`) je deaktivovaný. Sledoval všetky Gmail prílohy a ukladal ich do `00_INBOX`.
- Workflow `ajAP0czttC0c9syg` (`SARA v2 — WOF Finance (DIRECT Google, PILOT)`) je po úspešnom piloting aktívny.
- Rutinné operácie používajú natívne n8n credentials pre Gmail, Google Drive a Google Sheets. Workflow nepoužíva Composio.
- Produkčný Gmail intake je aktívny. Drive intake `JcLXUmhJ0Kevytvi` je aktívny pre nový priečinok `01_NA_SPRACOVANIE` a beží denne o 07:15 a 17:15 Europe/Bratislava.
- Drive intake úspešný zdrojový súbor presúva do cieľového mesačného priečinka bez vytvorenia druhej kópie. Historický `00_INBOX` ignoruje.
- Samostatný Telegram intake `9Ynr2a9IaT5m0UJy` je aktívny s credentialom `SARA Telegram Bot`; NORA Telegram Bot sa nepoužíva. Pilotný PDF doklad prešiel celým tokom a live workflow je obmedzený na overený Telegram chat vlastníka.
- Workflow `SARA — Finance workflow error alerts` je aktívny s explicitným allowlistom pre Gmail, Drive, Telegram, bankový import, review resolution, register sync a command processor. Všetky štyri cutover workflowy ho majú nastavený ako centrálny Error Workflow ešte pred aktiváciou. Kontrolovaný Telegram delivery test 30. 10. 2026 prešiel; NORA nie je súčasťou allowlistu.
- NORA má samostatný aktívny workflow `NORA — Chief of Staff error monitoring`. Sleduje iba hlavný workflow NORY a používa výhradne credential `NORA Telegram Bot`; SARA workflowy ani credentials nie sú v tejto ceste.
- Priamy CSV workflow `Rog0Z5TIQ6qSpzFX` je aktívny pre všetkých 12 mesačných priečinkov `Vypisy`. Produkčný test na PDF+CSV páre z `09/2026` importoval 75 transakcií; druhý identický import vrátil `ALREADY_IMPORTED` s rovnakým statement ID. CSV sa páruje s PDF podľa rovnakého základu názvu a toho istého mesačného priečinka; PDF zostáva archívnym originálom pre účtovníčku.
- Gmail, Drive a Telegram odstraňujú rovnaký obsahový hash iba v rámci aktuálneho batchu. Trvalú deduplikáciu zabezpečuje register `Doklad ID`; neúspešný pokus preto nesmie označiť hash ako navždy spracovaný a zablokovať bezpečný retry.
- Review resolution workflow `OXvMtU4eUHGuGqw2` je aktívny s reálnymi Drive/Sheets credentials a 48 cieľovými priečinkami. Načíta `READY` rozhodnutia z Convexu, presunie existujúci originál, aktualizuje register podľa `Doklad ID` a potvrdí výsledok.
- Finance Register Sync `kp5UV1ZLKe5XjPWP` je aktívny o 07:27 a 17:27 a synchronizuje ohraničený snapshot registra do Convex cache.
- Finance Command Processor `R0bTgnf4bcPX41tG` je aktívny o 07:18 a 17:18; zápisy sú idempotentné podľa `commandId` a nepoužívajú Composio.
- Billdu Read-only Probe `GYjLHpte4wi3g06L` zostáva manuálny a neaktívny. Produkčný read-only test overil autentizáciu, 10 z 312 metadát v `_embedded.items` a platný PDF download bez Drive/Sheets zápisu; parser live workflowu aj verziovaný export už podporujú overenú schému.
- Trvalý workflow `Ux7URco0Z1YGmvgB` (`SARA v2 — Billdu Issued Invoices`) je aktívny o 07:12 a 17:12. Načíta maximálne 100 najnovších dokladov, prijme iba kompletné `exposed` faktúry vytvorené po produkčnom cutovere 10. 11. 2026, zaraďuje podľa `delivery_date`, používa atómový claim/complete protokol a `ALREADY_IMPORTED` preskočí bez Drive alebo Sheets zápisu. Plánovaný test na už importovanej faktúre `2026293` prešiel bez duplikátu; historický backfill sa nespúšťa automaticky.
- Kontrolovaný Billdu zápisový pilot 10. 11. 2026 spracoval iba faktúru `2026293`: uložil jeden PDF do `2026-11/Vystavene_FA`, pridal jeden register riadok a následný claim vrátil `ALREADY_IMPORTED`. Päť dočasných pilotných workflowov bolo po diagnostike a úspechu odstránených; žiadny `TEMP` workflow nezostal aktívny.
- Kontrolovaný historický backfill 17. 11. 2026 doplnil 10 vystavených faktúr za `2026-09` a 13 za `2026-10`; novembrová faktúra už bola importovaná a idempotentne sa preskočila. Každý z 23 nových dokladov prešiel PDF downloadom, Drive uploadom, zápisom do registra a Convex `COMPLETED`. Pri behu sa odhalila a opravila batch chyba: zmiešaná odpoveď `ALREADY_IMPORTED` + `CLAIMED` sa teraz filtruje po jednotlivých položkách a už nezastaví celý balík.
- Billdu pole `client` je objekt, nie názov. Produkčný normalizátor preto vyberá iba `company`, prípadne bezpečný textový fallback; celý objekt klienta sa nikdy nesmie dostať do názvu PDF ani do poľa partnera.
- Obnovovací backfill sa pred deaktiváciou spustil druhýkrát mimo claim vetvy a vytvoril 23 druhých Drive kópií a registrových riadkov. Kontrolované upratanie v ten istý deň ponechalo prvú kópiu každého dokladu, odstránilo presne 23 neskorších kópií a riadkov, premenovalo 24 zachovaných PDF a zosynchronizovalo register. Finance Health po uprataní: `0 failed`, `0 processing`; žiadny dočasný workflow nezostal.
- Finance Health Monitor `2YGEEBjYBn8aNBsY` je aktívny o 07:35 a 17:35; chyby smerujú do samostatného SARA Telegram monitoringu.
- Poradie plánovaných behov je Drive `:15`, commands `:18`, review `:22`, register sync `:27`, banka `:30`, health `:35` v `Europe/Bratislava`. Register sync preto zachytí všetky zmeny v Sheets pred zdravotnou kontrolou.
- **Produkčný plán obnovený 23. 11. 2026:** dočasný hodinový testovací režim z 17. 11. bol ukončený. Billdu, Drive, commands, review, register sync, bank import a health opäť bežia dvakrát denne v `Europe/Bratislava` s cron výrazmi `12/15/18/22/27/30/35 7,17 * * *`; Gmail intake zostáva event-driven. Návrat bol vykonaný so zachovaním credentialov, error routingu a aktívneho stavu všetkých siedmich workflowov.
- Produkčné workflowy majú `saveDataSuccessExecution: none`: úspešné behy sa v execution histórii nezobrazia. Stav testu sa preto overuje cez Finance Health, čas aktualizácie registra/banky a neprítomnosť nových error executions; chýbajúci success záznam sám osebe nie je zlyhanie scheduleru.

## Verziovaný export

`workflows/sara-v2-direct-google.pilot.json` je sanitizovaný export bez credential ID a bez konkrétnych Google resource ID. Live workflow v n8n má credentials a reálne ID pripojené; po importe exportu do inej inštancie treba nahradiť pomenované `REPLACE_WITH_...` hodnoty a ručne vybrať:

- Gmail OAuth: `SARA Gmail — wof.alliance.sk@gmail.com`
- Google Drive OAuth: `SARA Google Drive account`
- Google Sheets OAuth: `Google Sheets account 2`
- OpenAI credential: `OpenAI Angie`

Credential hodnoty ani API kľúče nesmú byť uložené v Gite.

## Bezpečnostné pravidlá pilotu

- Gmail trigger počas kontrolovaného testovania kontroluje každú minútu iba nové správy s prílohou za posledných sedem dní, ktoré prišli z autorizovanej adresy vlastníka, sú adresované na `finance@wofevents.com` alebo majú label `WOF_FINANCE_INTAKE`; predmet správy nie je súčasťou filtra.
- Label `WOF_FINANCE_INTAKE` a odobratie z Inboxu sa udejú až keď je v tom istom behu vybavená každá podporovaná príloha správy: zapísaná do registra, odoslaná do review, alebo potvrdená ako trvalý duplikát. Správa, ktorej príloha ešte nie je vybavená, zostáva v Inboxe.
- Faktúry sa smerujú podľa dátumu dodania/DUZP. Keď údaj o dodaní chýba, mesiac určí dátum vystavenia z faktúry a register uvedie použitý zdroj. Stripe a bankové výpisy používajú koniec explicitného obdobia.
- Gmail pri správe s PDF preskočí genericky pomenované obrázky `image*.png/jpg/jpeg`, ktorých binárny obsah sa zhoduje s obrázkom vloženým do HTML tej istej správy.
- Dátum emailu, predmet a názov súboru neurčujú účtovný mesiac.
- Automatické uloženie vyžaduje kompletné údaje, confidence aspoň 80 a existujúci overený cieľový priečinok.
- Nejasný doklad ide iba do review registra a neukladá sa do `00_INBOX`.
- Každý doklad zostáva v stave `Na kontrolu`; automatizácia nepotvrdzuje úhradu.
- Workflow sa neaktivuje, kým neprejde fixture testom a kontrolovaným Gmail pilotom.

## NORA WOF IMAP/SMTP pilot

V živej n8n inštancii sú od 18. 11. 2026 vytvorené a neaktívne štyri workflowy: samostatný IMAP intake a samostatný schvaľovaný SMTP sender pre `tomas.kocner@wofevents.com` a `tomas.kocner@wofexpo.com`. Sanitizované exporty sú v `n8n/workflows/nora-wof-*.pilot.json`.

IMAP správy sa normalizujú na pevne určený `sourceAccount` a idempotentne zapisujú cez autentizovaný Convex endpoint podľa `sourceAccount + Message-ID`. SMTP uzly sú v exporte aj live workflowoch vypnuté; automatické odosielanie nie je povolené. Pred pilotom treba v každom trigger/sender uzle ručne vybrať presne pomenovaný n8n credential a nasadiť aktuálny Convex backend platným deploy kľúčom.

Label `WOF_FINANCE_INTAKE` bol 28. 10. 2026 vytvorený priamo v pripojenom SARA Gmail účte. Jeho vytvorenie nepoužilo Composio a nezmenilo žiadnu správu.

## NORA Personal Operations Planner

Sanitizovaný workflow `nora-personal-ops-planner.pilot.json` pripravuje návrhový denný beh o 06:30 a týždenný beh v nedeľu o 18:00 `Europe/Bratislava`. Export je neaktívny a HTTP uzol je navyše vypnutý. Pred pilotom treba:

1. nasadiť aktuálnu Convex schému a `personalOps` funkcie cez existujúci Macaly Live deployment;
2. vytvoriť samostatný `PERSONAL_OPS_INTEGRATION_SECRET` v Convexe;
3. v n8n vytvoriť header-auth credential s rovnakým bearer secretom;
4. nahradiť `REPLACE_WITH_CONVEX_SITE_URL`, pripojiť credential a spustiť jeden manuálny pilot;
5. potvrdiť, že vznikli iba `PROPOSED` kroky a žiadna externá akcia.

Workflow sa nesmie aktivovať pred týmto pilotom.

Kontrolovaný Live pilot 18. 11. 2026 overil hranicu `401/200`, zapísal päť známych aktív, jedno predplatné a vytvoril tri kroky výhradne v stave `PROPOSED`. Planner `rWqn3KqU3jok4Gz7` je následne aktívny a briefing posiela cez existujúci credential `NORA Telegram Bot`; Garmin intake `VK6T1OiV738wVLTk` ostáva neaktívny. Dočasne používa rovnaký Live integračný secret ako existujúca n8n hranica, kým sa pri koordinovanej rotácii nevytvorí nezávislý Personal Ops secret.

Sanitizovaný `nora-health-garmin-daily.pilot.json` je neaktívny vstupný adaptér pre denný súhrn Garmin Connect. Počíta s Fenix 3 a CIRQA agregovanými v jednom Garmin Connect účte; nezdvojuje dáta podľa zariadenia. Verejný webhook musí mať samostatný n8n header-auth credential a Convex zápis používa `PERSONAL_OPS_INTEGRATION_SECRET`. HTTP zápisový uzol zostáva v exporte vypnutý až do kontrolovaného pilotu.

Workflow neobsahuje Garmin heslo ani implementáciu neoficiálneho Garmin prihlásenia. Zdrojový Garmin bridge sa vyberie až po overení dostupnej oficiálnej/partnerskej cesty alebo samostatného read-only konektora; tajomstvá nesmú prechádzať cez webhook payload.

Adresa `finance@wofevents.com` môže zostať na klasickom hostingu a preposielať poštu do pripojeného Gmailu. SARA trigger filtruje priamo podľa pôvodného príjemcu; label ostáva ako manuálna záložná cesta. Gmail OAuth nemá scope na správu filtrov, preto nie je potrebný Gmail filter ani rozšírenie OAuth. Po nastavení forwardingu treba jediným testom potvrdiť, že hosting zachová `To` alebo ekvivalentnú hlavičku príjemcu.

## Overený n8n fixture test

Interný test bez Gmail/Drive/Sheets zápisov prešiel 28. 10. 2026 priamo v n8n runtime:

- faktúra vystavená v októbri s dátumom dodania `2026-09-30` → `09/2026/Doklady`,
- faktúra bez dátumu dodania, s dátumom vystavenia `2026-10-02` a ostatnými overenými údajmi → `10/2026/Doklady` a prázdny dátum dodania v registri,
- faktúra bez dátumu dodania aj dátumu vystavenia → review bez automatického uploadu,
- bankový výpis s koncom obdobia `2026-10-31` → `10/2026/Vypisy`,
- Stripe report s koncom obdobia `2026-09-30` → `09/2026/Stripe`.

Dočasný fixture workflow bol po jedinom úspešnom behu deaktivovaný a odstránený. Tento test overuje routing a review vetvu, nie reálny Gmail download, OpenAI extrakciu ani externý zápis.

## Kontrolovaný Gmail pilot

Testovacia správa z 28. 10. 2026 obsahovala dve podporované prílohy. Gmail download, deduplikácia a OpenAI volanie prebehli. Obe prílohy skončili bezpečne v review registri a do Drive sa nič neuložilo: prvá AI odpoveď nedodržala enum cieľa a druhá minula pôvodný tokenový limit.

Následná oprava používa strict JSON Schema, presný enum destinácie, `confidence` ako integer 0–100, nízky reasoning budget a `max_output_tokens: 4096`. Syntetická faktúra potom v live n8n správne vrátila `Doklady`, dátum vystavenia `2026-10-02`, dátum dodania `2026-09-30` a confidence `90`. Po výslovnom súhlase prebehol aj extraction-only retry reálnych príloh: obe odpovede boli syntakticky platné, obe mali confidence `85` a dátum vystavenia `2026-09-16`, ale ani jedna neobsahovala explicitný dátum dodania/DUZP. Obe preto správne ostali `Na kontrolu`, bez Drive uploadu a bez odvodenia mesiaca z dátumu e-mailu alebo vystavenia.

Pred OpenAI volaním workflow vypočíta SHA-256 obsahu každej prílohy, použije ho ako `Doklad ID` a porovná ho so stĺpcom registra. Pilot odhalil, že n8n `binary.file.id` sa medzi načítaniami mení; stabilný binárny kľúč `attachment_0`, `attachment_1`, … sa preto používa iba ako zdrojová identita v rámci Gmail správy, nie ako finálna identita dokladu. Dva existujúce review riadky boli migrované na obsahové SHA-256 ID, doplnené o hash a aktualizované opravenou extrakciou. Čerstvý read-only workflow s prázdnym stavom zastavil obe prílohy podľa Sheets registra ako `existing` (`2 existing`, `0 new`) ešte pred OpenAI. Rovnaký súbor sa tak deduplikuje aj po preposlaní v inom e-maile a kontrola zostáva účinná po reštarte alebo importe workflowu.

Druhý Gmail pilot použil PDF faktúru s explicitným dátumom dodania. OpenAI vrátil dátum vystavenia `2026-10-24`, dátum dodania `2026-10-21`, cieľ `Doklady`, confidence `90` a routeReady bez dôvodu kontroly. Pilot zároveň odhalil, že Crypto node po výpočte hashu neodovzdával binárny súbor ďalej; paralelná vetva a Merge node teraz spoja hash s pôvodnou prílohou pred deduplikáciou. Opravený beh nahral dokument do `2026-10/Doklady`, pridal presne jeden register riadok, označil Gmail správu labelom `WOF_FINANCE_INTAKE` a čerstvá kontrola potvrdila `1 existing`, `0 new` bez ďalšieho OpenAI volania. Samostatný read-only test produkčného Gmail dotazu našiel presne túto jednu označenú správu.

Drive štruktúra pre rok 2026 je kompletná. Audit najprv potvrdil iba existujúce `07/2026`, `09/2026` a `10/2026`; následne bolo vytvorených presne deväť chýbajúcich mesiacov a 36 kategórií. Nezávislá kontrola potvrdila všetkých 12 mesiacov a v každom presne štyri priečinky `Doklady`, `Stripe`, `Vystavene_FA`, `Vypisy`. Live n8n obsahuje 48 reálnych Drive ID, Git export iba 48 placeholderov.

## Lokálny policy test

```bash
node --test n8n/tests/workflow-policy.test.mjs
```

