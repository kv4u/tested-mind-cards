/*
 * Tested Mind Cards: user interface.
 * All data is kept in localStorage in this browser. Nothing is sent over the network.
 */
(function () {
  'use strict';

  var T = window.TMC;
  var STORE_KEY = 'tested-mind-cards.v1';
  var PREVIEW_LIMIT = 20;
  var BACKUP_NUDGE_DAYS = 7;
  var BATCH = 10;        // size of the smaller batch offered when many cards are due
  var THREAD_MAX = 16;   // up to this many cards, the progress thread shows one ring per card
  var LONG_TEXT = 160;   // longer card text is set smaller and left-aligned

  /* ---------- Small helpers ---------- */

  function $(id) { return document.getElementById(id); }

  function show(el, on) { el.hidden = !on; }

  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

  function announce(id, msg) {
    var region = $(id);
    region.textContent = '';
    // A short delay makes screen readers notice repeated messages.
    setTimeout(function () { region.textContent = msg; }, 50);
  }

  function niceDate(key) {
    var p = key.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    try {
      return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    } catch (e) { return key; }
  }

  function whenText(key) {
    var n = T.daysBetween(T.today(), key);
    if (n <= 0) return 'today';
    if (n === 1) return 'tomorrow';
    return 'in ' + n + ' days (' + niceDate(key) + ')';
  }

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function svgEl(tag, attrs, text) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // The app's own question box. Without onYes it is a plain message with one button.
  var onAskYes = null;
  function ask(title, text, yesLabel, onYes) {
    $('ask-title').textContent = title;
    $('ask-text').textContent = text;
    $('ask-yes').textContent = yesLabel;
    show($('ask-no'), !!onYes);
    onAskYes = onYes || null;
    $('ask').showModal();
    (onYes ? $('ask-no') : $('ask-yes')).focus();
  }
  $('ask-no').addEventListener('click', function () { $('ask').close(); });
  $('ask-yes').addEventListener('click', function () {
    var fn = onAskYes;
    $('ask').close();
    if (fn) fn();
  });

  /* ---------- Storage ---------- */

  var state = { cards: [], lastBackup: null, askedPersist: false };
  var storageOK = true;

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var data = JSON.parse(raw);
        if (data && Array.isArray(data.cards)) {
          state.cards = data.cards;
          state.lastBackup = data.lastBackup || null;
          state.askedPersist = !!data.askedPersist;
        }
      }
    } catch (e) {
      storageOK = false;
      storageError('This browser is not letting the app read saved cards. If you are in a private window, cards will not be kept.');
    }
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        version: 1,
        cards: state.cards,
        lastBackup: state.lastBackup,
        askedPersist: state.askedPersist
      }));
      if (storageOK) show($('storage-error'), false);
      return true;
    } catch (e) {
      storageError('Your last change could not be saved. The browser may be out of space or in a private window. Download a backup to keep your cards.');
      return false;
    }
  }

  function storageError(msg) {
    var box = $('storage-error');
    box.textContent = msg;
    show(box, true);
  }

  // Ask the browser to keep this site's data (some browsers show a prompt).
  function askPersist() {
    if (state.askedPersist) return;
    state.askedPersist = true;
    save();
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(function () {});
    }
  }

  // Keep several open tabs in step. During a review only the data is refreshed,
  // so an answer given here never overwrites cards added in another tab.
  window.addEventListener('storage', function (e) {
    if (e.key !== STORE_KEY) return;
    load();
    if (!session && !editing) render();
  });

  // A tab left open overnight shows the new day's cards when you come back to it.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && current === 'review' && !session) renderReview();
  });

  function addCards(pairs) {
    var day = T.today();
    pairs.forEach(function (p) { state.cards.push(T.newCard(p.q, p.a, day)); });
    var ok = save();
    if (ok) askPersist();
    return ok;
  }

  /* ---------- Views ---------- */

  var VIEWS = ['review', 'add', 'cards', 'backup', 'about'];
  var current = null;

  function route(focus) {
    var name = (location.hash || '#review').slice(1);
    if (VIEWS.indexOf(name) === -1) name = 'review';
    if (session && name !== 'review') endSession(false);
    VIEWS.forEach(function (v) { show($('view-' + v), v === name); });
    var links = document.querySelectorAll('[data-nav]');
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute('data-nav') === name) links[i].setAttribute('aria-current', 'page');
      else links[i].removeAttribute('aria-current');
    }
    current = name;
    document.body.setAttribute('data-view', name);
    render();
    var titles = { review: 'Review', add: 'Add cards', cards: 'My cards', backup: 'Backup and export', about: 'About' };
    document.title = titles[name] + ' \u2013 Tested Mind Cards';
    if (focus) $(name + '-title').focus();
  }

  window.addEventListener('hashchange', function () { route(true); });

  function render() {
    if (current === 'review') renderReview();
    else if (current === 'cards') renderCards();
    else if (current === 'backup') renderBackup();
    else if (current === 'about') renderAbout();
  }

  /* ---------- Review ---------- */

  var session = null; // { queue, index, reviewed, missed: [], practice, last }

  function setTitle(text) { $('review-title').textContent = text; }

  // part: 'home', 'session' or 'done'
  function showPart(part) {
    show($('review-home'), part === 'home');
    show($('session-done'), part === 'done');
    show($('boxes'), part !== 'session');
    show($('session'), part === 'session');
    $('review-title').classList.toggle('visually-hidden', part === 'session');
    document.body.classList.toggle('in-session', part === 'session');
  }

  function renderReview() {
    if (session) return;
    showPart('home');

    var cards = state.cards;
    var due = T.dueCards(cards);
    show($('review-empty'), cards.length === 0);
    show($('review-ready'), cards.length > 0 && due.length > 0);
    show($('review-none'), cards.length > 0 && due.length === 0);

    if (due.length) {
      setTitle(plural(due.length, 'card') + ' to review today');
      show($('start-batch'), due.length > BATCH);
      $('start-batch').textContent = 'Review ' + BATCH + ' for now';
    } else if (cards.length) {
      setTitle('Nothing to review today');
      var nd = T.nextDue(cards);
      $('next-due').textContent = nd
        ? 'Your next ' + (nd.count === 1 ? 'card is' : nd.count + ' cards are') + ' due ' + whenText(nd.date) + '.'
        : '';
    } else {
      setTitle('You don\u2019t have any cards yet');
    }

    var needTip = cards.length > 0 && (!state.lastBackup ||
      T.daysBetween(state.lastBackup, T.today()) >= BACKUP_NUDGE_DAYS);
    show($('backup-tip'), needTip);
    renderTree();
  }

  /* The five boxes as five branches, in the style of the book's cover. A branch is lit
     when its box holds cards. An empty one is gray and broken. */
  var BRANCHES = [ // x of the ring, y of the ring, x where the line leaves the book
    [34, 176, 164], [106, 136, 172], [180, 104, 180], [254, 74, 188], [326, 46, 196]
  ];

  function renderTree() {
    var svg = $('tree');
    var counts = T.boxCounts(state.cards);
    svg.textContent = '';

    counts.forEach(function (n, i) {
      var x = BRANCHES[i][0], y = BRANCHES[i][1], x0 = BRANCHES[i][2];
      var low = 252 + Math.abs(i - 2) * 9; // outer branches bend first, so none cross
      var d = 'M' + x0 + ' 306V' + low +
        'C' + x0 + ' ' + (low - 40) + ' ' + x + ' ' + (low - 18) + ' ' + x + ' ' + (low - 66) + 'V' + (y + 7);
      var g = svgEl('g', { 'class': n ? 'branch lit' : 'branch' });
      (n ? ['glow wide', 'glow', 'line'] : ['line']).forEach(function (cls) {
        g.appendChild(svgEl('path', { d: d, 'class': cls, pathLength: 1 }));
        g.appendChild(svgEl('circle', { cx: x, cy: y, r: 7, 'class': cls }));
      });
      if (n) g.appendChild(svgEl('text', { x: x, y: y - 34, 'class': 'count' }, n));
      g.appendChild(svgEl('text', { x: x, y: y - 16, 'class': 'name' }, 'Box ' + (i + 1)));
      svg.appendChild(g);
    });

    // The open book the branches grow from
    svg.appendChild(svgEl('path', { 'class': 'pages under', d: 'M180 334C150 306 104 304 66 322C104 288 152 288 180 318C208 288 256 288 294 322C256 304 210 306 180 334Z' }));
    svg.appendChild(svgEl('path', { 'class': 'pages', d: 'M180 324C152 294 108 290 72 306C108 274 154 276 180 304C206 276 252 274 288 306C252 290 208 294 180 324Z' }));

    svg.setAttribute('aria-label', 'Cards in each box: ' +
      counts.map(function (n, i) { return 'box ' + (i + 1) + ', ' + (n || 'none'); }).join('; ') + '.');
  }

  function startSession(queue, practice) {
    session = { queue: queue.slice(), index: 0, reviewed: 0, missed: [], marks: [], practice: !!practice, last: null };
    setTitle('Review');
    showPart('session');
    show($('last'), false);
    showCard(true);
  }

  // The gold thread between question and answer: one ring per card.
  function renderThread() {
    var box = $('thread'), total = session.queue.length, i;
    box.textContent = '';
    box.className = total > THREAD_MAX ? 'thread long' : 'thread';
    if (total > THREAD_MAX) {
      var bar = el('span', null, 'done');
      bar.style.width = (100 * session.index / total) + '%';
      box.appendChild(bar);
      return;
    }
    for (i = 0; i < total; i++) {
      var cls = 'ring';
      if (i === session.index) cls += ' now';
      else if (i < session.index) cls += session.marks[i] === false ? ' missed' : ' got';
      box.appendChild(el('span', null, cls));
    }
  }

  function setCardText(node, text) {
    node.textContent = text;
    node.classList.toggle('long', text.length > LONG_TEXT || text.indexOf('\n') !== -1);
  }

  function showCard(focusButton) {
    var card = session.queue[session.index];
    $('session-progress').textContent =
      (session.practice ? 'Extra practice: card ' : 'Card ') + (session.index + 1) + ' of ' + session.queue.length;
    setCardText($('q-text'), card.q);
    setCardText($('a-text'), card.a);
    $('painting').classList.remove('lit');
    show($('before-reveal'), true);
    show($('after-reveal'), false);
    show($('grade-buttons'), false);
    show($('practice-buttons'), false);
    renderThread();
    if (focusButton) $('reveal').focus({ preventScroll: true });
    window.scrollTo(0, 0); // always start at the top of the question
  }

  function reveal() {
    $('painting').classList.add('lit');
    show($('before-reveal'), false);
    show($('after-reveal'), true);
    show($('grade-buttons'), !session.practice);
    show($('practice-buttons'), session.practice);
    show($('last'), false);
    // Move focus to the answer so screen readers read it next.
    $('a-label').focus({ preventScroll: true });
    var row = session.practice ? $('practice-buttons') : $('grade-buttons');
    var top = $('a-label').getBoundingClientRect().top;
    // Bring the buttons into view, unless that would push the start of a long answer off the screen.
    if (row.getBoundingClientRect().bottom - top < window.innerHeight) row.scrollIntoView({ block: 'nearest' });
    else $('a-label').scrollIntoView({ block: 'start' });
  }

  function findIndex(id) {
    for (var i = 0; i < state.cards.length; i++) if (state.cards[i].id === id) return i;
    return -1;
  }

  function answer(gotIt) {
    var card = session.queue[session.index];
    var idx = findIndex(card.id);
    if (idx === -1) { nextCard(); return; } // deleted in another tab
    var before = state.cards[idx];
    var after = T.grade(before, gotIt);
    state.cards[idx] = after;
    save();

    session.last = { before: before, index: session.index, reviewed: session.reviewed, missed: session.missed.slice() };
    session.marks[session.index] = gotIt;
    session.reviewed++;
    if (!gotIt) session.missed.push(after);
    var note = (gotIt ? 'Got it. ' : 'Missed it. ') + 'That card comes back ' + whenText(after.due) + '.';
    $('last-note').textContent = note;
    show($('last'), true);
    announce('review-status', note);
    nextCard();
  }

  function nextCard() {
    session.index++;
    if (session.index >= session.queue.length) finishSession();
    else showCard(true);
  }

  function undo() {
    if (!session || !session.last) return;
    var last = session.last;
    var idx = findIndex(last.before.id);
    if (idx !== -1) { state.cards[idx] = last.before; save(); }
    session.index = last.index;
    session.reviewed = last.reviewed;
    session.missed = last.missed;
    session.last = null;
    setTitle('Review');
    showPart('session');
    show($('last'), false);
    showCard(true);
    announce('review-status', 'Last answer undone.');
  }

  function finishSession() {
    var s = session;
    var left = T.dueCards(state.cards).length;
    showPart('done');
    if (s.practice) {
      setTitle('Extra practice finished');
      $('done-summary').textContent = 'Your schedule has not changed.';
      show($('done-missed'), false);
      show($('practice-missed'), false);
    } else {
      setTitle(left ? 'Done for now' : 'Done for today');
      $('done-summary').textContent = 'You reviewed ' + plural(s.reviewed, 'card') + '.' +
        (left ? ' ' + plural(left, 'more card') + (left === 1 ? ' is' : ' are') + ' due today.' : '');
      var m = s.missed.length;
      show($('done-missed'), m > 0);
      show($('practice-missed'), m > 0);
      if (m) {
        $('done-missed').textContent = plural(m, 'card') + ' will come back tomorrow. ' +
          'You can look at ' + (m === 1 ? 'it' : 'them') + ' once more now; this does not change the schedule.';
        $('practice-missed').textContent = 'Look at ' + (m === 1 ? 'it' : 'them') + ' once more';
      }
    }
    // Undo stays possible right after the last card of a normal session.
    show($('done-undo'), !s.practice && !!s.last);
    renderTree();
    window.scrollTo(0, 0);
    $('review-title').focus();
  }

  function endSession(rerender) {
    session = null;
    document.body.classList.remove('in-session');
    if (rerender !== false) renderReview();
  }

  $('load-sample').addEventListener('click', function () {
    var res = T.parseCards(T.SAMPLE.map(function (p) { return p[0] + ' | ' + p[1]; }).join('\n'), state.cards);
    if (addCards(res.cards)) {
      renderReview();
      announce('review-status', 'Added the 4 sample cards.');
      $('start-review').focus();
    }
  });

  $('start-review').addEventListener('click', function () {
    var due = T.dueCards(state.cards);
    if (due.length) startSession(due, false);
  });
  $('start-batch').addEventListener('click', function () {
    var due = T.dueCards(state.cards).slice(0, BATCH);
    if (due.length) startSession(due, false);
  });
  $('reveal').addEventListener('click', reveal);
  $('got-it').addEventListener('click', function () { answer(true); });
  $('missed-it').addEventListener('click', function () { answer(false); });
  $('practice-next').addEventListener('click', nextCard);
  $('undo').addEventListener('click', undo);
  $('done-undo').addEventListener('click', undo);
  $('stop').addEventListener('click', function () {
    var n = session ? session.reviewed : 0;
    endSession();
    if (n) announce('review-status', 'Stopped. Your answers so far are saved.');
    $('review-title').focus();
  });
  $('practice-missed').addEventListener('click', function () {
    var ids = {};
    var queue = [];
    session.missed.forEach(function (c) {
      if (!ids[c.id]) { ids[c.id] = true; queue.push(c); }
    });
    startSession(queue, true);
  });
  $('done-back').addEventListener('click', function () {
    endSession();
    $('review-title').focus();
  });

  /* ---------- Add ---------- */

  var pending = null;

  var REASONS = {
    'no-separator': 'no | between the question and the answer',
    'no-question': 'the question is empty',
    'no-answer': 'the answer is empty'
  };

  function shorten(s, n) { return s.length > n ? s.slice(0, n - 1) + '\u2026' : s; }

  $('check-paste').addEventListener('click', function () {
    var text = $('paste').value;
    var res = T.parseCards(text, state.cards);
    pending = res;
    var lines = text.split(/\r\n|\r|\n/);

    var box = $('paste-result');
    show(box, true);

    var parts = [];
    if (res.cards.length) parts.push(plural(res.cards.length, 'card') + ' ready to add.');
    else parts.push('No cards to add yet.');
    if (res.problems.length) parts.push(plural(res.problems.length, 'line') + (res.problems.length === 1 ? ' needs' : ' need') + ' fixing.');
    if (res.duplicates.length) parts.push(plural(res.duplicates.length, 'card') + ' you already have will be skipped.');
    if (!text.trim()) parts = ['The box is empty. Paste one card per line, as question | answer.'];
    $('paste-summary').textContent = parts.join(' ');

    var pl = $('paste-problem-list');
    pl.textContent = '';
    res.problems.forEach(function (p) {
      pl.appendChild(el('li', 'Line ' + p.line + ': ' + REASONS[p.reason] + '. \u201c' + shorten(p.text, 80) + '\u201d'));
    });
    show($('paste-problems'), res.problems.length > 0);

    var dl = $('paste-dupe-list');
    dl.textContent = '';
    res.duplicates.slice(0, PREVIEW_LIMIT).forEach(function (d) {
      dl.appendChild(el('li', 'Line ' + d.line + ': ' + shorten(d.q, 80)));
    });
    if (res.duplicates.length > PREVIEW_LIMIT) {
      dl.appendChild(el('li', 'and ' + (res.duplicates.length - PREVIEW_LIMIT) + ' more'));
    }
    show($('paste-dupes'), res.duplicates.length > 0);

    var ol = $('paste-preview-list');
    ol.textContent = '';
    res.cards.slice(0, PREVIEW_LIMIT).forEach(function (c) {
      var li = el('li');
      li.appendChild(el('span', c.q, 'pq'));
      li.appendChild(el('span', c.a, 'pa'));
      ol.appendChild(li);
    });
    show($('paste-preview'), res.cards.length > 0);
    var more = res.cards.length - PREVIEW_LIMIT;
    $('paste-more').textContent = more > 0 ? 'and ' + plural(more, 'more card') + '.' : '';
    show($('paste-more'), more > 0);

    var btn = $('confirm-add');
    btn.textContent = 'Add ' + plural(res.cards.length, 'card');
    show(btn, res.cards.length > 0);

    // Keep the problem lines so they can be fixed in the box after adding.
    pending.problemText = res.problems.map(function (p) { return lines[p.line - 1]; }).join('\n');
    box.focus();
  });

  $('paste').addEventListener('input', function () {
    if (pending) { pending = null; show($('paste-result'), false); }
  });

  $('confirm-add').addEventListener('click', function () {
    if (!pending || !pending.cards.length) return;
    var n = pending.cards.length;
    var left = pending.problemText;
    if (!addCards(pending.cards)) return;
    pending = null;
    $('paste').value = left;
    show($('paste-result'), false);
    var msg = 'Added ' + plural(n, 'card') + '.';
    if (left) msg += ' The lines that need fixing are still in the box.';
    announce('add-status', msg);
    $('paste-summary').textContent = msg;
    show($('paste-result'), true);
    show($('paste-problems'), false);
    show($('paste-dupes'), false);
    show($('paste-preview'), false);
    show($('confirm-add'), false);
    $('paste-result').focus();
  });

  $('copy-prompt').addEventListener('click', function () {
    var node = $('prompt-text');
    function byHand() {
      var range = document.createRange();
      range.selectNodeContents(node);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      $('copy-note').textContent = 'The prompt is selected. Copy it the way you usually copy text.';
    }
    if (!navigator.clipboard || !navigator.clipboard.writeText) { byHand(); return; }
    navigator.clipboard.writeText(node.textContent).then(function () {
      $('copy-note').textContent = 'Prompt copied.';
    }, byHand);
  });

  /* ---------- My cards ---------- */

  var editing = null;

  function renderCards() {
    var cards = state.cards;
    $('cards-summary').textContent = cards.length
      ? 'You have ' + plural(cards.length, 'card') + '.'
      : 'You don\u2019t have any cards yet.';
    show($('cards-tools'), cards.length > 0);
    show($('danger'), cards.length > 0);

    var term = T.normalizeKey($('search').value || '');
    var list = $('card-list');
    list.textContent = '';
    var shown = 0;
    cards.forEach(function (c) {
      if (term && (c.q + ' ' + c.a).toLowerCase().indexOf(term) === -1) return;
      shown++;
      list.appendChild(editing === c.id ? editRow(c) : cardRow(c));
    });
    show($('cards-none'), cards.length > 0 && shown === 0);
  }

  function cardRow(c) {
    var li = el('li');
    li.appendChild(el('p', c.q, 'pq'));
    li.appendChild(el('p', c.a, 'pa'));
    var meta = el('p', null, 'meta');
    var rings = el('span', null, 'rings r' + c.box);
    rings.setAttribute('aria-hidden', 'true');
    meta.appendChild(rings);
    meta.appendChild(el('span', 'Box ' + c.box + ', next review ' + whenText(c.due)));
    li.appendChild(meta);
    var actions = el('div', null, 'actions');
    var edit = el('button', 'Edit', 'link');
    edit.type = 'button';
    edit.setAttribute('aria-label', 'Edit card: ' + shorten(c.q, 60));
    edit.addEventListener('click', function () {
      editing = c.id;
      renderCards();
      var f = document.getElementById('edit-q-' + c.id);
      if (f) f.focus();
    });
    var del = el('button', 'Delete', 'link');
    del.type = 'button';
    del.setAttribute('aria-label', 'Delete card: ' + shorten(c.q, 60));
    del.addEventListener('click', function () {
      ask('Delete this card?', c.q, 'Delete card', function () {
        var idx = findIndex(c.id);
        if (idx !== -1) { state.cards.splice(idx, 1); save(); }
        renderCards();
        announce('cards-status', 'Card deleted.');
        $('cards-title').focus();
      });
    });
    actions.appendChild(edit);
    actions.appendChild(del);
    li.appendChild(actions);
    return li;
  }

  function editRow(c) {
    var li = el('li', null, 'editing');
    var lq = el('label', 'Question');
    lq.htmlFor = 'edit-q-' + c.id;
    var q = document.createElement('textarea');
    q.id = 'edit-q-' + c.id;
    q.rows = 2;
    q.value = c.q;
    var la = el('label', 'Answer');
    la.htmlFor = 'edit-a-' + c.id;
    var a = document.createElement('textarea');
    a.id = 'edit-a-' + c.id;
    a.rows = 2;
    a.value = c.a;
    var msg = el('p', '', 'error');
    msg.setAttribute('role', 'alert');
    var actions = el('div', null, 'actions');
    var saveBtn = el('button', 'Save', 'primary');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', function () {
      var nq = q.value.trim(), na = a.value.trim();
      if (!nq || !na) { msg.textContent = 'The question and the answer both need some text.'; return; }
      var idx = findIndex(c.id);
      if (idx !== -1) {
        state.cards[idx] = Object.assign({}, state.cards[idx], { q: nq, a: na });
        save();
      }
      editing = null;
      renderCards();
      announce('cards-status', 'Card saved.');
      $('cards-title').focus();
    });
    var cancel = el('button', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', function () {
      editing = null;
      renderCards();
      $('cards-title').focus();
    });
    actions.appendChild(saveBtn);
    actions.appendChild(cancel);
    [lq, q, la, a, msg, actions].forEach(function (n) { li.appendChild(n); });
    return li;
  }

  $('search').addEventListener('input', function () { editing = null; renderCards(); });

  $('delete-all').addEventListener('click', function () {
    var n = state.cards.length;
    ask('Delete all ' + plural(n, 'card') + '?', 'They will be removed from this browser. This cannot be undone.', 'Delete all cards', function () {
      state.cards = [];
      save();
      renderCards();
      announce('cards-status', 'All cards deleted.');
      $('cards-title').focus();
    });
  });

  /* ---------- Backup ---------- */

  function renderBackup() {
    $('last-backup').textContent = state.lastBackup
      ? 'Last backup downloaded: ' + niceDate(state.lastBackup) + '.'
      : 'You haven\u2019t downloaded a backup yet.';
  }

  $('download-backup').addEventListener('click', function () {
    download('tested-mind-cards-backup-' + T.today() + '.json', T.makeBackup(state.cards), 'application/json');
    state.lastBackup = T.today();
    save();
    renderBackup();
    announce('backup-status', 'Backup downloaded with ' + plural(state.cards.length, 'card') + '.');
  });

  $('download-csv').addEventListener('click', function () {
    download('tested-mind-cards-for-anki-' + T.today() + '.csv', T.toAnkiCSV(state.cards), 'text/csv;charset=utf-8');
    announce('backup-status', 'CSV downloaded with ' + plural(state.cards.length, 'card') + '.');
  });

  $('restore-file').addEventListener('change', function () {
    var input = this;
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var res;
      try { res = T.parseBackup(String(reader.result)); } catch (e) {
        ask('That file did not work', e.message, 'Close');
        input.value = '';
        return;
      }
      var msg = 'Your ' + plural(state.cards.length, 'card') + ' in this browser will be replaced with the ' +
        plural(res.cards.length, 'card') + ' in this backup.';
      if (res.skipped) msg += ' ' + plural(res.skipped, 'damaged card') + ' in the file will be left out.';
      input.value = '';
      ask('Replace your cards?', msg, 'Replace cards', function () {
        state.cards = res.cards;
        if (save()) askPersist();
        var done = 'Restored ' + plural(res.cards.length, 'card') + ' from the backup.';
        $('restore-note').textContent = done;
        announce('backup-status', done);
      });
    };
    reader.onerror = function () {
      ask('That file did not work', 'The file could not be read.', 'Close');
      input.value = '';
    };
    reader.readAsText(file);
  });

  /* ---------- About ---------- */

  function renderAbout() {
    var counts = T.boxCounts(state.cards);
    $('box-counts').textContent = state.cards.length
      ? 'Your cards now: ' + counts.map(function (n, i) { return 'box ' + (i + 1) + ', ' + (n || 'none'); }).join('; ') + '.'
      : '';
  }

  /* ---------- Start ---------- */

  load();
  route(false);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
