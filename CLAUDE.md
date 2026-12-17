# Youtify: what it actually is

Ignore anything you think you know about "Youtify" from training. This file is the source of truth.
Brand is spelled "Youtify" (UI title says "Youtifiy", and older localStorage keys use `youtifiy_`).

## The files that ARE Youtify (only these 8 matter)

| Release (stable)  | Dev               | Role |
|-------------------|-------------------|------|
| `gate.js`         | `gate-dev.js`     | Firebase config + login wall + layout editor; fetches and boots the app after login |
| `app.html`        | `app-dev.html`    | App markup fragment (no `<html>`/`<head>`), injected into the gate page's `<body>` |
| `app-main.js`     | `app-main-dev.js` | All app logic (~22k lines): player, library, lyrics, chat, admin, etc. |
| `style1.css`      | `style1-dev.css`  | All styling, including the login gate (`#gate`, `.g-*`) |

Everything else in the repo (`app.js`, `chat.js`, `fr.js`, `thejs.js`, `stupidcs.js`, `css.css`, `style.css`,
`*.bak`, svgs, `index.js`, `package.json` deps, etc.) is old or unrelated leftovers. Don't treat it as Youtify.

Dev = release + experimental work. Keep changes in sync deliberately: dev first, then port to release when asked.
Dev-only things: `YoutifyExperimentalMotion` (huge motion API, `html.ym-experimental` / `.ym-advanced` CSS),
"Experimental Animations" and "Advanced Animations" toggles in Settings > Appearance, and spring/rubber-band drag in the layout editor.

## Hosting and boot flow

- Hosted on Vercel at `helloyoutfyi.vercel.app` (`vercel.json`, output dir `.`).
- The gate page (HTML with `#gate`, `#gForm`, `#gName`, `#gPass`, `#gPass2`, `#gSubmit`, `#gSwitch`, `#gNote`, `#gLoading`)
  is NOT in this repo. It loads `style1.css` and `gate.js`.
- `gate.js`:
  1. Sets `window.YOUTIFY_CHAT_CONFIG` (Firebase project `youtify-server-2`, RTDB), `YOUTIFY_CHAT_ROOT = "youtify"`,
     `YOUTIFY_GATE` (`appHtml`, `appJs`, libs `jsmediatags` + `html2canvas`, `signupsOpen: false` = invite-only).
  2. Loads Firebase 10.12.5 modular SDK from gstatic. Auth is email/password with pseudo-emails `<username>@users.youtify.chat`.
  3. On login: reads `youtify/usernames/<key>`, sets `localStorage.yc_uid` / `yc_name`, refreshes `accountLinks` / `authMap`.
  4. `loadApp()`: fetches `app.html` (cache-busted), appends to body, loads libs + `app-main.js`,
     re-dispatches `DOMContentLoaded` and `load`, runs `setupLayoutEditor()`, removes `#gate`.
  5. Logging out inside the app triggers `location.reload()`.
- `setupLayoutEditor()` (in gate.js, not app-main) = free-form layout editor dialog `#devLayoutCanvas`
  (Settings > Appearance > "Edit app layout", or Ctrl+Shift+L). Pieces: content, art, info, controls, tools, mini, nav,
  plus addable widget copies. Presets (default, lyrics, minimal, library, right) + custom presets.
  Saved in localStorage `youtify.dev.pieces.v2` and `youtify.dev.custom-presets.v1`. Uses CSS vars `--piece-x/y/w/h/z`.

## app.html layout

- `#artBg` blobs, `#bigLyricsLayoutBackdrop` (artwork backdrop + canvas), several inline `<style>` blocks.
- `#app` > `aside#sidebar` (nav: Home, Search YouTube, Downloads, Stats, Albums, Playlists; Import Folder, Changelog,
  Sidecar, Chat, Dev console, Admin (hidden unless admin), Settings) + `main#mainContent`
  (`#homeView` hero + songs queue list, `#searchView`, `#downloadsView`, `#statsView`).
- `section#ycWorkspace` = chat (views: Gate, DMs, Room, Thread, Group, New group, News, People, Me, Profile).
- `#player` bottom player, `#playerEmbed` (mini panel with lyrics / EQ / queue faces), `#uqPanel` (Up Next queue).
- `#fullLyricsPlayer` (Big Lyrics, layouts classic/minimal/immersive/compact), lyrics source + settings dialogs.
- Audio Effects dialog (speed, bass/mid/treble EQ, crossfade, gain boost).
- `#sidecarDialog` = local file manager (File System Access API) with help/prompt/editor sub-dialogs.
- `#settingsModal` tabs: Appearance (themes default/dark/darkgreen/coffee/og/violet/red/darkred, theme maker/import),
  Player (performance mode, preferred lyrics source, hybrid lyrics), Library (reset saved folder, auto-restore), API Keys (RapidAPI).
- Dev console window, changelog dialog, track context menu, announcement bar, image lightbox.

## app-main.js map (concatenated "files", marked by `/* ===== name.js ===== */` banners)

1. `changelog.js`: `var version = "2.2"` and `CHANGELOG_DATA` (Release 1.0.0 to 2.2). Changelog voice is casual
   lowercase-ish with `(<( ... )>)` asides.
2. `app.js`, sections in order: BOOTSTRAP, UTILS (`AppNotifications`, `window.YoutifyNotificationLayout`, `Utils`, `window.toast`),
   DEV CONSOLE (`DevConsoleClass`), STATE & CONFIGURATION (`queue` = library, `userQueue` = real Up Next),
   YOUTUBE API (`YouTubeAPI`: RapidAPI `youtube-v2` search with key rotation, downloads via backend `foryoutify.vercel.app`),
   STREAMING AUDIO MANAGER, STORAGE INFO, AUDIO ENGINE (WebAudio EQ/effects/speed/crossfade), THEME MANAGER,
   `theme-sync.js` (`ThemeSync`), PLAYER CONTROLLER, PLAYBACK, STATS, PLAYER UI, MINI PLAYER, QUEUE MANAGER
   (+ queue sorting, JAM PLAYER BRIDGE `window.YoutifyPlayer`), TRACK MANAGER (file import, jsmediatags metadata),
   ALBUM MANAGER, PLAYLIST MANAGER, STATS MANAGER/VIEW, SETTINGS MANAGER, YOUTUBE SEARCH & DOWNLOADS, VIEW MANAGER,
   KEYBOARD SHORTCUTS, MEMORY PROFILER, CHANGELOG MANAGER, LYRICS MANAGER (`YoutifyKaraoke`, `UnifiedLyricsManager`,
   `am-lyrics` web component integration), LYRICS SETTINGS UI, DEV SETTINGS PREFERENCES, FOLDER PICKER, FILE IMPORT,
   EVENT LISTENERS, INITIALIZATION, FULL-SCREEN LYRICS PLAYER (`LyricsBackdrop`, `FullLyricsPlayer`, `BigLyricsMorph`),
   EMBEDDED PLAYER (`PlayerEmbed`), `LyricsPopout`.
3. `chat.js` (Firebase RTDB under `youtify/`): profiles, presence, public room, announcements/news, DMs, group chats,
   listening Jams (host/guest sync), desktop notifications, typing, read receipts, local message cache, DM pagination,
   share cards (songs + themes), @mentions, `/` commands, emoji picker (twemoji), reactions, Discord-style formatting,
   reply/edit, pictures (`chat-image-worker.js`), ADMIN panel (`ADMIN_UIDS = ["uu9n8ldd2"]`), COMMAND RECEIVER
   (`youtify/commands`: toast, announce, etc.), API keys saved with the account, login/signup, `window.YoutifyChat`.
   RTDB paths: accountLinks announcement authMap commands dm dmIndex dmMeta features groups handles jams keys lastSeen
   moderation news presence profiles reads room stats statsFull typing userGroups usernames. Rules in `database.rules.json`.
4. `topbar.js`: keeps the search box in the header; patches `document.getElementById('searchInput')`.
5. Christmas theme + `WinterSnakeGame` easter egg.

Lyrics sources: auto, lrc.red, Apple Music, BiniLyrics (binimum.org), Spicy Lyrics, Unison, LyricsPlus, LRCLIB, Genius
(+ RapidAPI spotify-scraper / musixmatch fallbacks). "Hybrid lyrics" = syllables from one provider, background vocals from another (prefers Spicy).

Most localStorage keys: `youtifiy_*` (older) and `youtify_*` / `youtify.dev.*` (newer); chat uses `yc_*`.

## style1.css

Starts with Margarine font import, then login gate styles, then app (`:root` vars), then many appended blocks
(sidebar-on-top, refinements, Christmas/Snake, "Dev motion studies" passes 1-7). Dev css adds `.ym-experimental`,
`.ym-advanced`, `.performance-mode` overrides.

## Tests

`npm test` -> `tests/run.cjs` runs suites against both builds (`YOUTIFY_TEST_BUILD=stable|dev`):
app/chat/lyrics/big-lyrics-morph regressions, dev-chat-layout; dev also runs notifications, reply-race, chat-loading,
experimental-motion. `.github/scripts/dev-browser-test.cjs` = Playwright perf test (manual workflow).
