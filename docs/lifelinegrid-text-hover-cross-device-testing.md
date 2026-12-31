# Lifeline Grid — Text Hover Cross-Device Testing

- **Desktop mouse hover (`1440×900`, Chrome `159.0.0.0`):** 5 rapid enter/move/leave cycles over `#lg-story-heading` → `0` mutations, `0` CLS, `0px` height jump, `0` errors.
- **Reduced motion:** `HyperText` bypasses scrambling completely when `prefers-reduced-motion: reduce` is active.
- **Touch / mobile:** No hover-dependent content exists; disabling default `triggerOnHover` prevents accidental touch-triggered scrambles on mobile browsers.
- **Keyboard focus:** Unaffected; `:focus-visible` outlines remain crisp across all interactive elements.
