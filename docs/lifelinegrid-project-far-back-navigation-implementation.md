# Lifeline Grid — Project FAR Back-Navigation Implementation

**Status:** **`BLOCKED`**

- **Reason:** Per owner confirmation, **Project FAR** is a separate / not-yet-added project or route.
- **Code changes made:** **None.** Implementing a back-navigation button without an actual Project FAR component or route would violate Prompt 7.1's boundary rules (*"Do not invent an unrelated destination"* / *"Do not rebuild Project FAR"*).
- **Ready-to-integrate pattern:** When Project FAR is added (internal route or separate origin), integrate a semantic `<Link>` (when returning to a known fallback route `/`) or history-aware `<button>` that validates an internal allow-listed `state.from` path before navigating.
