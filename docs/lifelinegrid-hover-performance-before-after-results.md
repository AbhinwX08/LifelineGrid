# Lifeline Grid — Hover Performance Before & After Results

## Live Profiling (`#lg-story-heading`, `1440×900`, 5 rapid hover cycles)

| Metric | Before (Recording Evidence) | After (Live Playwright Measure) |
|---|---|---|
| Text content during hover | Scrambled gibberish (`"Every Cxeqgazp Ohzqcwayb"`) | Exact static text (`textChangedOnHover: false`) |
| Vertical height jump | ~68px line-wrap jump (`"y"` on line 2 in `hover_frame_09.png`) | **`0 px`** (`heightDeltaPx: 0`) |
| DOM mutations during 5 hovers | Continuous `setInterval` (`~16ms`) + `<motion.span>` churn | **`0`** (`mutationsDuringHover: 0`) |
| CLS during 5 hovers | Visible grid shift | **`0`** (`clsDuringHover: 0`) |
| Console / page errors | — | **`0`** (`errors: []`) |
