# Lifeline Grid — Dashboard & Chatbot Typography Standardisation

**Status:** **`PASS`** (centralised tokens inherited; operational clarity preserved)

## Design Governance
- **All six operational dashboards** (`Patient`, `Dispatcher`, `Ambulance Crew`, `Hospital`, `Clinician`, `Admin`) inherit the central readable typography system:
  - Headings: `Manrope` (`--font-display`) — **never** `Spanik`.
  - Body / operational lists / tables: `DM Sans` (`--font-sans`) with global readability floor rules in `index.css` (`11.5px–14.5px`).
  - IDs / KPIs / timestamps: `IBM Plex Mono` (`--font-mono`) with `font-variant-numeric: tabular-nums`.
  - Forms / intake controls: self-hosted `Inter Variable` (`--font-form`).
- **All six AI assistants** (`MIRA`, `VECTOR`, `RELAY`, `HAVEN`, `CLARITY`, `SENTINEL`):
  - Retain distinct visual identities and readable conversation text in `DM Sans` via `frontend/src/components/chatbot/chatbot-widget.css`.
  - **Zero** usage of Spanik / `.type-display-signature` in chatbot messages or operational controls.
- **Future Scope timeline:**
  - Short `≤ 5 word` illustrative labels and restored scroll-progress transition preserved untouched (`bodyHasSig: false` inside `#future-scope`).

## Honest Scope Note
- Individual dashboard JSX files were intentionally **not** rewritten to avoid introducing visual or functional regressions into working operational workspaces. All six dashboards benefit from the updated centralised tokens in `tokens.css` and `index.css`.
