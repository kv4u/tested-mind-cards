# Notes for Claude: Tested Mind Cards

A free, open-source flashcard web app that is a companion to the book *The Tested Mind: Using AI to Find Your Gaps and Make Learning Stick* by Keyvan RabinejadGanji (capital G). Keyvan is the maintainer and approves every change.

## Standing rules
- Real, sourced facts only. No invented numbers or claims. Never say the app is better than Anki or any other app, and never say its schedule is optimal. Describe only what it does.
- No tracking, analytics, ads, accounts, cookies, remote fonts or scripts, and no network calls with user data. Keep the Content Security Policy in `index.html` (`connect-src 'none'`).
- No build step and no dependencies: plain HTML, CSS and JavaScript, served as is.
- Don't call the app "official", and don't use any AI company's name or logo in it.
- Insert user text with `textContent`, never `innerHTML`.
- Keep it accessible: works with the keyboard alone, every control has a visible label, text contrast at least 4.5:1, phone width 320 px with no sideways scrolling.
- Keep the look of the book's cover (Keyvan's choice, 23 Dec 2026; it replaced the white page with cream callouts): soft Rothko-style color fields, teal above and ember below, Georgia in cream `#fbebc8`, thin gold `#ffe2a0` lines ending in rings. The ideas to protect: a card is a painting (teal question, ember answer that stays dark until shown), the `|` is the gold progress thread, and the five boxes are five branches in the style of the cover's (the cover itself has four, one of them broken and unlit), unlit when empty. No bordered card boxes, uppercase labels or pale backgrounds.
- Use American spelling in the app and docs.
- Plan first and wait for approval before anything that is hard to undo: pushing, publishing, deleting, or changing the schedule or the backup format.
- Say plainly what you could not test.

## Layout
- `js/core.js`: parsing of `question | answer` lines, the Leitner schedule (`INTERVALS = [1, 2, 4, 8, 16]` days, `grade`), the Anki CSV and backups. Has no user interface.
- `js/app.js`: the user interface and localStorage (key `tested-mind-cards.v1`).
- `art/`: the painted ground and the two fields. Made by `tools/paint.html`, which caps brightness (`MAX_LUM`) so cream and gold text keep 4.5:1. Don't copy artwork from the book into this repo; it is MIT-licensed.
- `sw.js`: offline cache of the app's own files. When a cached file changes, change the `CACHE` name (now `tested-mind-cards-v6`). When a file is added, also add it to `FILES`.
- `tests/core.test.js`: run it with `node tests/core.test.js`. All tests must pass.

## Status (as of 24 Dec 2026)
Published on 24 Dec 2026: code at https://github.com/kv4u/tested-mind-cards, app at https://kv4u.github.io/tested-mind-cards/ (GitHub Pages, main branch). A push to main updates the live app, so ask Keyvan before every push. The interface was redesigned on 23 Dec 2026; `js/core.js` (parsing, schedule, CSV, backup format) was not changed.

Passed on Keyvan's Windows computer with the new design:
- 16 logic tests
- browser checks at 320 px wide in Chrome 159, Firefox 162 (Playwright build) and WebKit 27.2 (Playwright build, the engine Safari uses): import, review, undo, edit, delete, backup and restore, CSV download, two open tabs, only same-site GET requests
- offline reload in Chrome and Firefox
- axe-core with 0 issues on every view (Chrome)
- text contrast at least 4.9:1 on the brightest painted pixel
- the four sample cards and the Chapter 7 card prompt match the final ebook (`The_Tested_Mind_ebook_final.epub`) word for word; title, subtitle and author name match too
- the live site on 24 Dec 2026: the same browser checks in Chrome, Firefox and WebKit, offline reload in Chrome and Firefox, and every file identical to the commit

Passed earlier, in the cloud workspace: a 1,007-card CSV import with Anki's Python library 26.11.

Not tested:
- the Anki desktop app, AnkiDroid and AnkiMobile
- Safari itself, and offline use in WebKit
- a real phone and Home Screen install
- a real screen reader (VoiceOver, NVDA)

No placeholders left. The GitHub links use the account `kv4u`; the README, the footer and the About page link to the book on amazon.com (link from Keyvan, 23 Dec 2026; not opened by Claude).
