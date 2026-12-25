# Prompt 11 — Tooling & Environment Inspection

**Date:** 2026-12-25

| Tool | Status | Notes |
|---|---|---|
| Node.js / npm / npx | INSTALLED | `v24.21.0` / `11.19.0` |
| Python 3 | INSTALLED | `/opt/anaconda3/bin/python3` (no `pypdf`/`PyPDF2`/`fitz`/`pdfplumber`) |
| Google Chrome | INSTALLED | `159.0.8154.113` at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` |
| `docker` / Compose | MISSING | Not installed on host |
| `psql` / `postgres` | MISSING | Not installed on host |
| `brew` / `pnpm` | MISSING | Not installed on host |
| `pdftotext` | MISSING | Not installed on host |
| `@playwright/test` | TO INSTALL | Will install via npm (reusing installed Google Chrome via `channel: 'chrome'` or `executablePath` if Chromium download is unnecessary/slow) |
| `@axe-core/playwright` | TO INSTALL | Will install via npm for automated WCAG accessibility audits |
| `maplibre-gl` | TO INSTALL | Will install in `frontend` for real 2D interactive Tricity map with resilient offline fallback |
| `.git` / `.github` | MISSING | Will author `.github/workflows/ci.yml` ready for GitHub Actions |
