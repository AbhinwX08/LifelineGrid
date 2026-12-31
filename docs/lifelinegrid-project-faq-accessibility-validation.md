# Lifeline Grid — Project FAQ Accessibility Validation

**Status:** **`PASS`**

- Semantic `<Link>` used for navigation to known destination (`data-testid="trust-back-link"`, explicit `aria-label`).
- Semantic `<button type="button">` used for FAQ dialog launcher and close controls (`aria-expanded={false}` on launcher).
- Visible `:focus-visible` outline (`2px solid` teal/cyan) on back button and dialog close button.
- Focus moves to FAQ input on open and returns to launcher on close (`Escape` or `X`).
- Comfortable touch target (`min-h-[38px]`) and clear icon-label alignment (`ArrowLeft` + visible text).
- Limitation: Full manual VoiceOver / NVDA screen-reader session not run.
