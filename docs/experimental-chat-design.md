# Experimental chat design checkpoints

## V1 — initial redesign (December 10, 2026)

- Exact known revision: [d120c72](https://github.com/funbunv2/helloyoutfy/commit/d120c72f0744f5381cefc1d901bbd68ef2debf65).
- Dev only; Settings → Chat → Experimental Chat; off by default.
- Saved layout value: `experimental` in localStorage key `youtify_chat_layout`.
- Visual baseline: glass conversation workspace, segmented tabs, All/Unread filters, flat conversation rows, lightly tinted bubbles, bottom-of-group avatars, two-row composer, Latest buttons.
- User feedback: acceptable, but not great; continue iterating while retaining a way back.

## V2 — refinement

V2 deliberately retains the entire V1 CSS block, markup and behavior. A separate CSS block in `app-dev.html` is marked `EXPERIMENTAL CHAT V2 — begin` and `EXPERIMENTAL CHAT V2 — end`. It changes the visual presentation only: cleaner tab hierarchy, clearer list selection, unread dots, more compact single-surface composer, date separators, quieter bubbles and desktop hover actions.

### Restore V1 without undoing other work

Remove only the marked V2 CSS block (including its delimiters) from `app-dev.html`. Do not revert the entire branch, overwrite stable files or reset main. This retains newer unrelated changes and the same settings toggle.

### Instructions for Codex

Start from the current main revision. Treat V1 above as the exact visual reference. Inspect the original CSS at d120c72 if needed. Keep the experimental design scoped to `body.yc-experimental-chat #ycWorkspace #ycPanel`; preserve the regular workspace and classic chat, theme variables, performance mode and mobile behavior. Reuse live chat elements, message data and existing handlers. Do not add duplicate listeners or rebuild rows on every input event. Test chat controls and visually check narrow and wide layouts before shipping. Commit directly to main when requested; do not create a PR.

