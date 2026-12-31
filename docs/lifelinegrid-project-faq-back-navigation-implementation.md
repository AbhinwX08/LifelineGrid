# Lifeline Grid — Project FAQ Back-Navigation Implementation

## Files Created & Modified
- **Created:** `frontend/src/utils/safe-return-navigation.ts` — allow-listed `resolveSafeReturnTarget(rawState)` validator.
- **Created:** `tests/frontend/project-faq-navigation.test.ts` — `3` unit tests covering valid internal paths, hash preservation, fallback behavior, self-loop rejection, and open-redirect blocking.
- **Modified:** `frontend/src/pages/TrustPortalPage.tsx` — added semantic `<Link to={returnTarget.to} data-testid="trust-back-link">` with `ArrowLeft` icon, `min-h-[38px]` target, visible focus outline, and instant scroll-to-top on non-hashed arrival.
- **Modified:** `frontend/src/components/interactive/FlipLink.tsx` — passes `state={{ from: location.pathname + location.hash }}` strictly when navigating internally to `/trust`.
- **Modified:** `frontend/src/components/public/PublicHeader.tsx` — passes `state={{ from: pathname + hash }}` from mobile drawer link to `/trust`.
- **Modified:** `frontend/src/components/chatbot/ProjectFaqChatbot.tsx` — added Escape-key dismissal, input focus on open, `aria-expanded={false}`, and launcher focus return on close (zero changes to FAQ content or matching logic).
