# Lifeline Grid — Cross-Device Performance Testing

**Date:** 2026-12-31  
**Browser:** Headless Chrome via Playwright against `http://127.0.0.1:5173/`

## 10-Viewport Responsive Overflow Matrix

| Viewport Width | Height | Horizontal Overflow | Result |
|---:|---:|---|---|
| 1920 px | 900 px | `false` | PASS |
| 1440 px | 900 px | `false` | PASS |
| 1366 px | 900 px | `false` | PASS |
| 1024 px | 900 px | `false` | PASS |
| 768 px | 900 px | `false` | PASS |
| 600 px | 844 px | `false` | PASS |
| 430 px | 844 px | `false` | PASS |
| 390 px | 844 px | `false` | PASS |
| 375 px | 844 px | `false` | PASS |
| 360 px | 844 px | `false` | PASS |

## Accessibility & Preferences Checks
- **`prefers-reduced-motion: reduce`:** Verified computed `animationName` on `.lg-breath-char` equals **`none`**.
- **Contact Us form:** Verified keyboard focus handling, `<label htmlFor>`, required indicators, and `mailto:lifelinegridsupport@gmail.com` link with red warning box removed.
- **Family Status page:** Verified `0px` horizontal overflow on `390px` mobile.
