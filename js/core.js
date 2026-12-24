/*
 * Tested Mind Cards: core logic (no user interface, no network).
 * Parsing pasted cards, the Leitner schedule, CSV export and backups.
 * Works in the browser (as window.TMC) and in Node (for tests).
 */
(function (root) {
  'use strict';

  // Days until the next review for each box. Box 1 holds new and missed cards.
  // A correct answer moves a card up one box; a miss sends it back to box 1.
  var INTERVALS = [1, 2, 4, 8, 16];
  var MAX_BOX = INTERVALS.length;
  var BACKUP_FORMAT = 'tested-mind-cards-backup';
  var BACKUP_VERSION = 1;

  /* ---------- Dates (local calendar days, stored as YYYY-MM-DD) ---------- */

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function dateKey(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function today() { return dateKey(new Date()); }

  function isDateKey(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return dateKey(d) === s;
  }

  function addDays(key, n) {
    var p = key.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2] + n);
    return dateKey(d);
  }

  function daysBetween(fromKey, toKey) {
    var a = fromKey.split('-'), b = toKey.split('-');
    var ua = Date.UTC(+a[0], +a[1] - 1, +a[2]);
    var ub = Date.UTC(+b[0], +b[1] - 1, +b[2]);
    return Math.round((ub - ua) / 86400000);
  }

  /* ---------- Text helpers ---------- */

  function cleanText(s) {
    return String(s).replace(/[\s\u00a0]+/g, ' ').trim();
  }

  function stripQuotes(s) {
    var pairs = [['"', '"'], ['\u201c', '\u201d'], ["'", "'"], ['\u2018', '\u2019']];
    for (var i = 0; i < pairs.length; i++) {
      var o = pairs[i][0], c = pairs[i][1];
      if (s.length >= 2 && s.charAt(0) === o && s.charAt(s.length - 1) === c) {
        var inner = s.slice(1, -1);
        if (inner.indexOf(o) === -1 && inner.indexOf(c) === -1) return inner.trim();
      }
    }
    return s;
  }

  function normalizeKey(q) {
    return cleanText(q).toLowerCase();
  }

  var HEADER_Q = ['question', 'questions', 'front', 'q'];
  var HEADER_A = ['answer', 'answers', 'back', 'a'];

  /*
   * Parse pasted text: one card per line, "question | answer".
   * existing: array of existing cards (to skip duplicate questions).
   * Returns { cards: [{q, a, line}], problems: [{line, text, reason}],
   *           duplicates: [{line, q}], blank: n, ignored: n }
   */
  function parseCards(text, existing) {
    var seen = {};
    (existing || []).forEach(function (c) { seen[normalizeKey(c.q)] = true; });

    var out = { cards: [], problems: [], duplicates: [], blank: 0, ignored: 0 };
    var lines = String(text || '').split(/\r\n|\r|\n/);

    lines.forEach(function (raw, i) {
      var lineNo = i + 1;
      var line = raw.trim();
      if (!line) { out.blank++; return; }

      // Markdown table row: "| question | answer |"
      if (line.charAt(0) === '|' && line.charAt(line.length - 1) === '|' && line.length > 1) {
        line = line.slice(1, -1).trim();
      }
      // Markdown table divider: "--- | ---"
      if (/^:?-{2,}:?(\s*\|\s*:?-{2,}:?)*$/.test(line)) { out.ignored++; return; }

      // List markers: "- ", "* ", "• ", "1. ", "1) "
      line = line.replace(/^(?:[-*\u2022]\s+|\d{1,3}[.)]\s+)/, '');

      var bar = line.indexOf('|');
      if (bar === -1) {
        out.problems.push({ line: lineNo, text: raw.trim(), reason: 'no-separator' });
        return;
      }

      var q = cleanText(line.slice(0, bar));
      var a = cleanText(line.slice(bar + 1));
      q = stripQuotes(q.replace(/^(?:q|question)\s*[:.]\s*/i, ''));
      a = stripQuotes(a.replace(/^(?:a|answer)\s*[:.]\s*/i, ''));

      if (HEADER_Q.indexOf(q.toLowerCase()) !== -1 && HEADER_A.indexOf(a.toLowerCase()) !== -1) {
        out.ignored++;
        return;
      }
      if (!q) { out.problems.push({ line: lineNo, text: raw.trim(), reason: 'no-question' }); return; }
      if (!a) { out.problems.push({ line: lineNo, text: raw.trim(), reason: 'no-answer' }); return; }

      var key = normalizeKey(q);
      if (seen[key]) { out.duplicates.push({ line: lineNo, q: q }); return; }
      seen[key] = true;
      out.cards.push({ q: q, a: a, line: lineNo });
    });

    return out;
  }

  /* ---------- Cards and the schedule ---------- */

  function makeId() {
    if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function newCard(q, a, day) {
    var d = day || today();
    return { id: makeId(), q: q, a: a, box: 1, due: d, added: d, last: null, reviews: 0, misses: 0 };
  }

  // Returns a new card object; does not change the one passed in.
  function grade(card, gotIt, day) {
    var d = day || today();
    var c = {};
    for (var k in card) if (Object.prototype.hasOwnProperty.call(card, k)) c[k] = card[k];
    c.reviews = (c.reviews || 0) + 1;
    c.last = d;
    if (gotIt) {
      c.box = Math.min((c.box || 1) + 1, MAX_BOX);
    } else {
      c.box = 1;
      c.misses = (c.misses || 0) + 1;
    }
    c.due = addDays(d, INTERVALS[c.box - 1]);
    return c;
  }

  function dueCards(cards, day) {
    var d = day || today();
    return cards
      .map(function (c, i) { return { c: c, i: i }; })
      .filter(function (x) { return x.c.due <= d; })
      .sort(function (x, y) {
        if (x.c.due !== y.c.due) return x.c.due < y.c.due ? -1 : 1;
        if (x.c.box !== y.c.box) return x.c.box - y.c.box;
        return x.i - y.i;
      })
      .map(function (x) { return x.c; });
  }

  function nextDue(cards, day) {
    var d = day || today();
    var next = null, count = 0;
    cards.forEach(function (c) {
      if (c.due > d) {
        if (next === null || c.due < next) { next = c.due; count = 1; }
        else if (c.due === next) count++;
      }
    });
    return next ? { date: next, count: count } : null;
  }

  function boxCounts(cards) {
    var counts = [];
    for (var i = 0; i < MAX_BOX; i++) counts.push(0);
    cards.forEach(function (c) { counts[(c.box || 1) - 1]++; });
    return counts;
  }

  /* ---------- Export: CSV for Anki ---------- */

  function csvField(s) {
    return '"' + String(s).replace(/"/g, '""') + '"';
  }

  // Anki 2.1.54+ reads the #key:value header lines; older versions ask instead.
  function toAnkiCSV(cards) {
    var rows = [
      '#separator:Comma',
      '#html:false',
      '#notetype:Basic',
      '#columns:Front,Back'
    ];
    cards.forEach(function (c) { rows.push(csvField(c.q) + ',' + csvField(c.a)); });
    return rows.join('\n') + '\n';
  }

  /* ---------- Backup file ---------- */

  function makeBackup(cards) {
    return JSON.stringify({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exported: new Date().toISOString(),
      cards: cards
    }, null, 1);
  }

  // Returns { cards: [...], skipped: n } or throws an Error with a plain message.
  function parseBackup(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) {
      throw new Error('This file is not a Tested Mind Cards backup (it could not be read).');
    }
    if (!data || data.format !== BACKUP_FORMAT || !Array.isArray(data.cards)) {
      throw new Error('This file is not a Tested Mind Cards backup.');
    }
    if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
      throw new Error('This backup was made by a newer version of the app. Reload the page to update, then try again.');
    }
    var cards = [], skipped = 0, ids = {};
    data.cards.forEach(function (c) {
      if (!c || typeof c.q !== 'string' || typeof c.a !== 'string' || !cleanText(c.q) || !cleanText(c.a)) {
        skipped++;
        return;
      }
      var box = parseInt(c.box, 10);
      if (!(box >= 1 && box <= MAX_BOX)) box = 1;
      var due = isDateKey(c.due) ? c.due : today();
      var id = typeof c.id === 'string' && c.id && !ids[c.id] ? c.id : makeId();
      ids[id] = true;
      cards.push({
        id: id,
        q: c.q,
        a: c.a,
        box: box,
        due: due,
        added: isDateKey(c.added) ? c.added : due,
        last: isDateKey(c.last) ? c.last : null,
        reviews: Math.max(0, parseInt(c.reviews, 10) || 0),
        misses: Math.max(0, parseInt(c.misses, 10) || 0)
      });
    });
    return { cards: cards, skipped: skipped };
  }

  /* ---------- Sample deck (the book's photosynthesis example) ---------- */

  var SAMPLE = [
    ['What two raw materials do plants turn into glucose?', 'Carbon dioxide and water.'],
    ['What gas is released as a by-product?', 'Oxygen.'],
    ['Which pigment absorbs the light?', 'Chlorophyll.'],
    ['Where in plant cells is chlorophyll found?', 'In the chloroplasts.']
  ];

  var api = {
    INTERVALS: INTERVALS,
    MAX_BOX: MAX_BOX,
    SAMPLE: SAMPLE,
    today: today,
    dateKey: dateKey,
    isDateKey: isDateKey,
    addDays: addDays,
    daysBetween: daysBetween,
    cleanText: cleanText,
    normalizeKey: normalizeKey,
    parseCards: parseCards,
    newCard: newCard,
    grade: grade,
    dueCards: dueCards,
    nextDue: nextDue,
    boxCounts: boxCounts,
    toAnkiCSV: toAnkiCSV,
    makeBackup: makeBackup,
    parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TMC = api;
})(typeof self !== 'undefined' ? self : this);
