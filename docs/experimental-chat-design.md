# Experimental chat design checkpoints

## V1 — initial redesign (December 10, 2026)

- Exact known revision: [d120c72](https://github.com/funbunv2/helloyoutfy/commit/d120c72f0744f5381cefc1d901bbd68ef2debf65).
- Dev only; Settings → Chat → Experimental Chat; off by default.
- Saved layout value: `experimental` in localStorage key `youtify_chat_layout`.
- Visual baseline: glass conversation workspace, segmented tabs, All/Unread filters, flat conversation rows, lightly tinted bubbles, bottom-of-group avatars, two-row composer, Latest buttons.
- User feedback: acceptable, but not great; continue iterating while retaining a way back.

## V2 — refinement (reverted at user request)

V2 was tried and rejected. Its archived commit is [cef249d](https://github.com/funbunv2/helloyoutfy/commit/cef249d6353233d3313333fe9df42cd4d5002aef). V1 was restored in [4f9b842](https://github.com/funbunv2/helloyoutfy/commit/4f9b8423f4e71ee9d9a7c0d8571777b07b06f72a). V2 deliberately retained the entire V1 CSS block, markup and behavior. Its separate CSS block in `app-dev.html` was marked `EXPERIMENTAL CHAT V2 — begin` and `EXPERIMENTAL CHAT V2 — end`. It changes the visual presentation only: cleaner tab hierarchy, clearer list selection, unread dots, more compact single-surface composer, date separators, quieter bubbles and desktop hover actions.

### Restore V1 without undoing other work

If revisiting the archived V2 commit, remove only the marked V2 CSS block (including its delimiters) from `app-dev.html`. Do not revert the entire branch, overwrite stable files or reset main. This retains newer unrelated changes and the same settings toggle.

## Current design

The conversation list sits below a settings-style navigation rail on desktop. Compact windows use the same sections in a horizontal bar. The conversation header and message composer use the app's existing panel spacing and control shapes. The selected conversation, unread filter, and bottom-of-group avatars work through the original chat code.

To restore V1, use the experimental CSS section and the corresponding chat markup from 4f9b842. Keep the rest of `app-dev.html` at its current revision.

### Instructions for Codex

Start from the current main revision. Use the current design as the starting point and refer to the checkpoints above for earlier layouts. Keep the experimental design scoped to `body.yc-experimental-chat #ycWorkspace #ycPanel`; preserve the regular workspace and classic chat, theme variables, performance mode and mobile behavior. Reuse live chat elements, message data and existing handlers. Do not add duplicate listeners or rebuild rows on every input event. Test chat controls and visually check narrow and wide layouts before shipping. Commit directly to main when requested; do not create a PR.

