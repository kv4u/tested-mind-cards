# Tested Mind Cards

A small, free flashcard web app that keeps your cards in your own browser. Paste cards as `question | answer`, review them one at a time, and let a simple box schedule decide when each card comes back.

It is a companion to the book *The Tested Mind: Using AI to Find Your Gaps and Make Learning Stick* by Keyvan RabinejadGanji ([Amazon](https://www.amazon.com/dp/B0HWH2THKF)). Chapter 7 of the book shows how to have an AI draft flashcards in this format.

**Open the app:** https://kv4u.github.io/tested-mind-cards/

## What it does

- **Import:** paste one card per line as `question | answer`. Before anything is added, the app shows which lines are ready, which lines need fixing (and why), and which cards you already have.
- **Review:** see a question, answer it out loud or on paper, then show the answer and mark it **Got it** or **Missed it**. You can undo your last answer. If more than 10 cards are due, you can also review just 10 for now; the rest stay due.
- **Schedule:** five boxes. Cards you get right come back after longer gaps; cards you miss come back the next day. See [How the schedule works](#how-the-schedule-works).
- **See your boxes:** the Review page draws the five boxes as five branches growing from a book. A branch is lit when its box holds cards and unlit when it is empty.
- **Card prompt:** the Add page shows the card-making prompt from Chapter 7 with a copy button. The app itself does not contact any AI tool.
- **Export:** download a CSV file that Anki can import, so you are never locked in. You can also download and restore a backup file that keeps your schedule.
- **Sample deck:** four cards from the book's photosynthesis example, so you can try it in seconds.
- **Offline:** after the first visit the app works without an internet connection.
- **Accessible:** works with a keyboard alone, readable on a phone, and the text colors meet the WCAG AA contrast minimum. It is built for screen readers (labeled controls, spoken status messages, focus moved to the answer when it appears) and passes the axe-core automated check, but it has not yet been tried with a real screen reader.

## Privacy

Your cards and progress are saved only in this browser on this device. The app never sends them anywhere.

- There are no accounts, ads, analytics, trackers, cookies or third-party files (no outside fonts or scripts).
- The page's Content Security Policy sets `connect-src 'none'`, so the browser itself blocks the app from making network requests with your data.
- Cards are kept in the browser's `localStorage`. Nothing leaves your device unless you download a backup or CSV file yourself.
- **The website host is a separate matter.** When the page loads from GitHub Pages, GitHub logs visitors' IP addresses for security purposes, as [GitHub's documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) explains. The app itself collects nothing.

### Keeping your cards safe

- Clearing your browser's data for this site deletes your cards. Download a backup now and then (the app reminds you after 7 days without one).
- Safari deletes a site's script-written storage, including `localStorage`, after seven days of Safari use without the user interacting with that site. WebKit says web apps added to the iPhone or iPad Home Screen have their own day counter and does not expect their first-party data to be deleted ([WebKit blog](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)). So on iPhone and iPad, add the app to your Home Screen (**Share**, then **Add to Home Screen**), open it from there, and keep a backup.
- Cards don't sync between devices. Use a backup file to move them.

## Card format

One card per line:

```text
Which pigment absorbs the light? | Chlorophyll.
Where in plant cells is chlorophyll found? | In the chloroplasts.
```

The importer also copes with common variations in AI output:

| Input | What happens |
| --- | --- |
| Blank lines and extra spaces | Ignored |
| A header line such as `Question | Answer` | Skipped |
| Markdown table rows (`| q | a |`) and divider rows (`|---|---|`) | Read as cards / skipped |
| List markers (`1.`, `-`, `*`) | Removed |
| `Q:` and `A:` labels, quotes around the whole question or answer | Removed |
| A line with no `|` | Not added; listed with its line number so you can fix it |
| An empty question or answer | Not added; listed with its line number |
| A question you already have (ignoring case and spacing) | Skipped and listed |
| More than one `|` | The first `|` splits the card; the rest stays in the answer |

After you add cards, the lines that need fixing stay in the paste box.

## How the schedule works

The app uses a simple version of the **Leitner system**, a box-based method for spaced review of flashcards described by Sebastian Leitner in his 1972 book *So lernt man lernen* ([Wikipedia: Leitner system](https://en.wikipedia.org/wiki/Leitner_system); [University of York Library guide](https://subjectguides.york.ac.uk/study-revision/leitner-system)).

- New cards start in box 1 and are due the day you add them.
- **Got it:** the card moves up one box (box 5 is the top).
- **Missed it:** the card goes back to box 1.
- The card's next review date is set from the box it lands in:

| Box | Next review |
| --- | --- |
| 1 | 1 day later |
| 2 | 2 days later |
| 3 | 4 days later |
| 4 | 8 days later |
| 5 | 16 days later (cards stay in box 5 and keep coming back every 16 days) |

A card answered correctly every time comes back after 2, 4, 8, 16, 16, … days. Days are calendar days in your device's time zone. If you skip days, every card that has come due waits for you, oldest first.

Some honest notes:

- **These gaps are a design choice for this app, not a research finding**, and they are not claimed to be optimal. Leitner's original method was not based on fixed days at all; according to the Wikipedia article above, the review rhythm came from the sizes of the compartments in his learning box. Fixed doubling gaps are a common, simple digital version.
- After a session you can look at the cards you missed once more. That extra practice does not change the schedule.
- **Undo** puts the last card back exactly as it was.

The code for all of this is short and lives in [`js/core.js`](js/core.js) (`INTERVALS` and `grade`).

## Export to Anki

1. In the app, open **Backup and export** (**Backup** on a phone) and choose **Download CSV for Anki**.
2. In Anki on a computer, open **File**, then **Import**, and choose the file.

The file starts with Anki's file-header lines (`#separator:Comma`, `#html:false`, `#notetype:Basic`, `#columns:Front,Back`). The [Anki manual](https://docs.ankiweb.net/importing/text-files.html) says these headers work in Anki 2.1.54 and later; older versions ask you for the settings instead. `#notetype:Basic` only takes effect if your collection has a note type with that exact name.

The cards arrive in Anki as new cards: your review schedule from this app is not carried over. To keep the schedule, use the backup file instead.

The app can't open Anki files. To use cards you have in Anki, write or paste them on the **Add cards** page as `question | answer` lines.

**What was tested:** a 1,007-card export (with commas, quotes, accents, emoji and HTML-like text) was imported with Anki's own Python library, version 26.11, which detected the comma separator, the Basic note type and the two columns, and created 1,007 notes whose text matched the CSV exactly. It was **not** tested in the Anki desktop window, AnkiDroid or AnkiMobile.

## Backup file

**Download backup** saves a `.json` file with every card and its schedule. **Restore from a backup** replaces the cards in this browser with the cards in the file (the app asks first). Cards that are damaged in the file are left out and counted.

## Report a problem

Open an issue at https://github.com/kv4u/tested-mind-cards/issues. Please say which device and browser you use and what you expected to happen. Don't paste personal study material you'd rather keep private.

## Run it yourself

There is no build step and nothing to install.

```sh
# Serve the folder locally (offline support needs http://localhost, not file://)
python3 -m http.server 8000
# then open http://localhost:8000

# Run the tests (Node.js, no packages needed)
node tests/core.test.js
```

To host your own copy, fork the repository and turn on GitHub Pages for the main branch (Settings, Pages, Deploy from a branch).

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page |
| `css/style.css` | Styles (color fields after the book's cover: teal above, ember below, thin gold lines) |
| `art/` | The three painted pictures the styles use |
| `tools/paint.html` | The program that painted `art/` and the PNG icons. Not part of the app; open it in a browser to repaint them |
| `js/core.js` | Parsing, schedule, CSV export, backups (no user interface) |
| `js/app.js` | The user interface and browser storage |
| `sw.js` | Service worker that caches the app's own files for offline use |
| `manifest.webmanifest`, `icons/` | Home Screen name and icons |
| `tests/core.test.js` | Tests for `core.js` |

## The look

The app is painted after the cover of the book. A card is a painting with two fields: the question is teal, and the answer is an ember field that stays dark until you show it. The `|` in `question | answer` becomes the gold thread between them, with one ring for each card in the review (or a plain line when there are more than 16).

The pictures are drawn by code in [`tools/paint.html`](tools/paint.html); no artwork from the book is included in this repository. The code limits how bright the paint can get, so text on it keeps at least 4.5:1 contrast.

## Not affiliated

This is an independent project. It is not made by or affiliated with Anki or any company whose apps can open its files.

## License

[MIT](LICENSE)
