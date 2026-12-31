# Lifeline Grid — Six-Dashboard Typography Certification

**Status:** **`CERTIFIED WITH LIMITATIONS`**

- **Covered Dashboards:** Patient, Dispatcher, Ambulance Crew, Hospital, Clinician, Admin.
- **Verified Governance:** All six inherit centralised `tokens.css` & `index.css` typography (`Manrope` headings, `DM Sans` operational UI/body, `IBM Plex Mono` `tabular-nums` IDs/KPIs, self-hosted `Inter Variable` forms).
- **Zero Spanik in Operational Areas:** Signature display font is never applied to tables, mission states, timestamps, forms, or operational instructions.
- **Governance Note (Future Work):** `50` individual `font-family:` declarations exist across `frontend/src/styles/` (including dashboard stylesheets). Gradual consolidation to `var(--font-*)` tokens is recommended for long-term maintainability.
- **Limitations:** Third-party MapLibre attribution CSS in `dispatcher-gis-map.css` retains `!important` overrides (`9px` map legal attribution only).
