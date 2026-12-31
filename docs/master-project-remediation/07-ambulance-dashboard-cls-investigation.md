# 07 — Ambulance Dashboard CLS Investigation

- **Prior finding:** Earlier benchmark recorded `0.4116` CLS on `/ambulance`.
- **Fresh live measurement (`task-14447`, `1440×900`, `crew.c3@demo.lifeline.test`):**
  - `PerformanceObserver({ type: 'layout-shift', buffered: true })` across login, redirect, `networkidle`, and `+1000ms` post-mount settle recorded:
  - **`totalCls: 0`**, **`shifts: []`**.
- **Assessment:** Existing skeleton geometry in `AmbulanceDashboardPage.tsx` and the `HyperText` fix eliminated measurable shift during this test run. Additional slow-network throttling runs are recommended prior to production launch.
