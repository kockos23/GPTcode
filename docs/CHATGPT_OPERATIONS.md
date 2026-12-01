# Prevádzkový prehľad v ChatGPT

NORA koordinuje rozhodnutia, SARA spracúva účtovné doklady a VERA spravuje Idea Vault. Audit z exportu pomáha operátorovi vybrať ďalší krok. Plánované behy vykonáva n8n a prevádzkové záznamy vlastní Convex.

## Výsledok inventúry z 30. novembra 2026

Export zachytil 30 workflowov. Všetkých 22 aktívnych malo zhodnú uloženú a publikovanú verziu.

| Oblasť | Aktívne | Neaktívne | Chyba v posledných 7 dňoch bez novšieho uloženého úspechu |
| --- | ---: | ---: | ---: |
| NORA | 10 | 4 | 2 |
| SARA | 10 | 2 | 6 |
| VERA | 2 | 0 | 0 |
| Ostatné | 0 | 2 | 0 |

- NORA. Snapshot a health monitor mali uložené chyby. Pri ďalšom čítaní porovnaj čas aktuálneho snapshotu s plánom a skontroluj posledný chybový uzol. V exporte bolo potvrdené ranné doručenie RPM karty.
- SARA. Kontrola zdravia v deň exportu vrátila HTTP 200 s nulovým počtom problémov a register mal čerstvú synchronizáciu. Posledný zdokumentovaný bankový import bol zo 17. novembra. Over novší zdrojový výpis a čas spracovania.
- VERA. Intake a digest majú uložený úspech. Historickú dostupnosť originálov over priamo cez konkrétny záznam v Idea Vault.

Uložená chyba vyžaduje následné overenie. Workflow s vypnutým ukladaním úspechov môže mať čerstvý úspešný beh, ktorý v exporte chýba. Neaktívne piloty, vrátane Garminu, Outlooku a SMTP, posudzuj podľa ich vlastného runbooku.

## ChatGPT Work a dots

Skill je v `.agents/skills/chief-of-staff-operations`. V ChatGPT Work otvor projekt s týmto priečinkom alebo nahraj skill cez Skills, ak to daný účet podporuje. Pre dot použi lokálny počítač s týmto projektom a povolenou funkciou lokálnych skillov. Zadanie pre oba režimy môže byť „Pomocou chief-of-staff-operations priprav prevádzkový prehľad z priloženého integration-status.json.“

```sh
node .agents/skills/chief-of-staff-operations/audit.mjs /path/to/integration-status.json --summary
```

Bez `--summary` lokálny výstup obsahuje aj názvy dotknutých workflowov. Pri práci v cloude alebo zdieľaní použi agregovaný výstup. Archivuj celý pôvodný export iba v obmedzenom projektovom úložisku.

## Lokálny briefing

Na vytvorenie slovenského briefingu stačí Node a export n8n alebo agregovaný JSON z `--summary`. Príkaz pracuje lokálne bez volania Workspace Agents API.

```sh
node .agents/skills/chief-of-staff-operations/audit.mjs /path/to/integration-status.json --briefing
```

Ak má prostredie nastavené `N8N_BASE_URL` a `N8N_API_KEY`, nasledujúci príkaz najprv obnoví údaje priamo z n8n. Súbor `integration-status.json` určuje rozsah podľa ID workflowov. Príkaz robí iba požiadavky GET a pri exekúciách číta výhradne metadáta. Výstup je agregovaný briefing bez názvov workflowov. Prepínač `--json` vygeneruje rovnaké počty ako agregovaný JSON.

```sh
node scripts/refresh-operations-summary.mjs /path/to/integration-status.json
```

V prostredí s HTTP proxy použi Node s podporou `--use-env-proxy` a pridaj tento prepínač hneď za `node`.

## Workspace Agent

Vlastník workspace vytvorí privátneho agenta **Chief of Staff Operations** bez pripojených aplikácií a s API kanálom. Do inštrukcií agenta vloží:

> Z dodaných súhrnných metrík priprav krátky slovenský prevádzkový prehľad pre NORA, SARA a VERA. Uveď čas exportu. Odporuč konkrétne kontroly v režime čítania. Pri chýbajúcom dôkaze použi „neoverené“ a nevykonávaj žiadne akcie.

Pre zobrazenie požiadavky a otestovanie formátu použi príkaz bez `--send`. Prijíma pôvodný export aj agregovaný JSON z predošlého kroku.

```sh
node scripts/trigger-workspace-operations-agent.mjs /path/to/integration-status.json
```

Po publikovaní privátneho API kanála ulož vyhradený Workspace Agent access token do správcu tajomstiev. V prostredí operátora nastav `WORKSPACE_AGENT_TRIGGER_ID` a `WORKSPACE_AGENT_ACCESS_TOKEN` a pridaj `--send`. Ak sieť vyžaduje HTTP proxy, použi Node s podporou `--use-env-proxy` a zapni tento prepínač. HTTP 202 potvrdzuje prijatie do frontu. Rovnaký súhrn používa rovnaký idempotency kľúč.

Ak API vráti `runId`, ulož si ho a použi na kontrolu bez nového spustenia.

```sh
node scripts/trigger-workspace-operations-agent.mjs --status apirun_EXAMPLE
```

Stav `completed` potvrdzuje dokončenie. Pri stave `failed` klient vypíše aj kategóriu chyby, ak ju API poskytne. Ak API vráti odkaz na konverzáciu, obsah odpovede skontroluj v nej. Pri HTTP 409 klient vypíše dostupné ID požiadavky. Pred ďalším spustením skontroluj aktivitu agenta, pretože z doterajších dvoch testov s HTTP 409 vznikli konverzácie s nedokončenými behmi.

Pri HTTP 409 iba kód `insufficient_workspace_credits` potvrdzuje nedostatok kreditov. Kód `invalid_request_error` z uloženého pilotného pokusu príčinu neurčuje. Pri ďalšej diagnostike použite čas a ID pôvodnej požiadavky. Klient vypisuje tieto rozpoznané kódy a vynecháva telo odpovede.

Pilot je na vyžiadanie. Jedno spoločné zhrnutie nad agregátmi znižuje počet volaní. Pred plánovaním alebo zapnutím platených behov over dostupnosť funkcií a dohodnutý limit spotreby.

[Workspace Agents API](https://developers.openai.com/workspace-agents/trigger-runs) · [Skills in ChatGPT](https://help.openai.com/en/articles/20001066-skills-in-chatgpt) · [Prístup dots k lokálnym skillom](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot)
