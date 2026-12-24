# Contributing

Thanks for helping. This app is meant to stay small enough for one person to maintain, so a few rules apply to every change.

## House rules

- **No network calls with user data.** No analytics, trackers, ads, accounts, remote fonts or scripts. The Content Security Policy in `index.html` (`connect-src 'none'`) should stay as it is.
- **No build step and no dependencies.** Plain HTML, CSS and JavaScript that runs as served.
- **Describe only what the app does.** No claims that it is better than another app, and no claims that its schedule is optimal.
- **Keep it accessible.** Every control works with a keyboard and has a visible label; text keeps at least 4.5:1 contrast.
- **Keep text on paint readable.** Text on the painted fields uses `--cream`, `--gold` or lighter. If you repaint the art, use `tools/paint.html` and keep its `MAX_LUM` limit.
- **Insert user text with `textContent`, never `innerHTML`.**

## Before you open a pull request

1. Run `node tests/core.test.js` and make sure every test passes. Add a test for any change to `js/core.js`.
2. Serve the folder (`python3 -m http.server 8000`) and try the change on a narrow window and with the keyboard alone.
3. If you add a file the app needs offline, add it to the `FILES` list in `sw.js` and change the `CACHE` name (raise the number at the end), so browsers fetch a fresh copy.

Changes reach visitors on their second visit after you publish, because the service worker answers from its cache first and updates in the background.

## Reporting bugs

Use [GitHub Issues](../../issues). Include your device, browser and the steps to see the problem. Please don't paste private study material.
