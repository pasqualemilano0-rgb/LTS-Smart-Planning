# Skill esterne — selezione V3.1

Revisione eseguita il 2026-12-17 su cloni superficiali (`git clone --depth 1`) in area temporanea. **Nessuna skill esterna è installata né copiata nel repository**: sono solo riferimenti fissati a commit. Le skill personalizzate LTS (`.claude/skills/`) sono scritte ex novo.

| Catalogo | Commit verificato | Licenza | Selezione |
|---|---|---|---|
| anthropics/skills | `c82f95bc9d46711013adb11f692bcd915f559ce0` | Apache-2.0 per skill (xlsx, pdf, webapp-testing, skill-creator: LICENSE.txt presente) | `webapp-testing` (test e2e Playwright), `xlsx` e `pdf` (importazione Excel/PDF: richiedono script Python e dipendenze, da valutare caso per caso), `skill-creator` (qualità delle skill) |
| obra/superpowers | `522986dabe61efd8bee711a6ffe30df679cf6195` | MIT | `test-driven-development`, `systematic-debugging`, `verification-before-completion`, `requesting-code-review` (revisione indipendente) |
| supabase/agent-skills | `c9be0e931b7930f7d02126d04774d904c381e7d7` | MIT | `supabase-postgres-best-practices` solo come riferimento: non si modifica Supabase |
| trailofbits/skills | `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` | CC BY-SA 4.0 (share-alike: non copiare testi nel repo) | `differential-review`, `sharp-edges`, `property-based-testing` come guida per audit e test |
| nextlevelbuilder/ui-ux-pro-max-skill | `b8120d26abb98dd435d8fdc47f780e44475b357b` | MIT | `ui-ux-pro-max` come riferimento per interfacce mobile (contiene script Python e dati: non installato) |
| VoltAgent/claude-code-skills | `5bf3e6921d9067e6245488203f15d9c342c04844` | MIT | nessuna: elenco, senza SKILL.md |
| GoogleChrome/skills | — | — | **non accessibile** (clone rifiutato: repository non raggiungibile con l'accesso di sessione) |
| skills.sh, agentskills.io | — | — | **non raggiungibili** (host non consentiti dalla rete della sessione) |

## Controlli eseguiti
- Licenze lette dai file LICENSE presenti. Manutenzione: ultimo commit tra 2026-10-02 (supabase) e 2026-12-17 (ui-ux-pro-max).
- Scansione testuale di pattern a rischio (`curl|sh`, `eval(`, "ignore previous instructions", `base64 -d`) in .md/.sh/.py: i riscontri nelle skill selezionate sono falsi positivi (`run_eval(`, esempi di codice in riferimenti per linguaggi). Nessuna istruzione di prompt injection individuata nelle SKILL.md selezionate; **non è una revisione di sicurezza completa** degli script inclusi (skill-creator, ui-ux-pro-max, xlsx, pdf eseguono Python locale).
- Le skill con script (xlsx, pdf, skill-creator, ui-ux-pro-max) richiederebbero dipendenze Python non installate: non adottate in questa versione. L'importazione Excel nell'app resta non implementata (solo CSV).
- Per adottarne una: copiare la sola cartella, verificare lo script riga per riga, fissare il commit sopra, aggiungere permessi minimi.
