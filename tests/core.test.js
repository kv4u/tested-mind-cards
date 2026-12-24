// Run with: node tests/core.test.js   (no installs needed)
'use strict';
var assert = require('assert');
var T = require('../js/core.js');

var passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; }
}

/* ---------- Import ---------- */

test('basic lines', function () {
  var r = T.parseCards('Which pigment absorbs the light? | Chlorophyll.\nWhere in plant cells is chlorophyll found? | In the chloroplasts.');
  assert.strictEqual(r.cards.length, 2);
  assert.strictEqual(r.cards[0].q, 'Which pigment absorbs the light?');
  assert.strictEqual(r.cards[0].a, 'Chlorophyll.');
});

test('messy input: blanks, extra spaces, tabs, CRLF, missing separator', function () {
  var text = '\r\n   \n  What gas is released?   |    Oxygen.   \r\n\tNo separator here\r\n' +
             'Q:  Two   raw materials? |A: Carbon dioxide  and water.\n | answer only\nquestion only |\n';
  var r = T.parseCards(text);
  assert.strictEqual(r.cards.length, 2);
  assert.strictEqual(r.cards[0].q, 'What gas is released?');
  assert.strictEqual(r.cards[0].a, 'Oxygen.');
  assert.strictEqual(r.cards[1].q, 'Two raw materials?');
  assert.strictEqual(r.cards[1].a, 'Carbon dioxide and water.');
  assert.deepStrictEqual(r.problems.map(function (p) { return [p.line, p.reason]; }),
    [[4, 'no-separator'], [6, 'no-question'], [7, 'no-answer']]);
  assert.strictEqual(r.blank, 3);
});

test('header row, markdown table and list markers are handled', function () {
  var text = 'Question | Answer\n| Question | Answer |\n|---|---|\n| What gas? | Oxygen. |\n' +
             '1. Which pigment? | Chlorophyll.\n- Where is it? | In the chloroplasts.\n* Raw materials? | CO2 and water.';
  var r = T.parseCards(text);
  assert.deepStrictEqual(r.cards.map(function (c) { return c.q; }),
    ['What gas?', 'Which pigment?', 'Where is it?', 'Raw materials?']);
  assert.strictEqual(r.ignored, 3);
  assert.strictEqual(r.problems.length, 0);
});

test('surrounding quotes are removed, inner quotes kept', function () {
  var r = T.parseCards('"Photosynthesis?" | \u201cA process.\u201d\nWhat does "ATP" stand for? | Adenosine triphosphate.');
  assert.strictEqual(r.cards[0].q, 'Photosynthesis?');
  assert.strictEqual(r.cards[0].a, 'A process.');
  assert.strictEqual(r.cards[1].q, 'What does "ATP" stand for?');
});

test('only the first | separates; later ones stay in the answer', function () {
  var r = T.parseCards('Absolute value of x? | |x|');
  assert.strictEqual(r.cards[0].a, '|x|');
});

test('empty deck / empty paste', function () {
  var r = T.parseCards('');
  assert.strictEqual(r.cards.length, 0);
  assert.strictEqual(r.problems.length, 0);
  r = T.parseCards('\n\n   \n');
  assert.strictEqual(r.cards.length, 0);
  assert.strictEqual(r.blank, 4);
  assert.strictEqual(T.dueCards([]).length, 0);
  assert.strictEqual(T.nextDue([]), null);
  assert.strictEqual(T.toAnkiCSV([]), '#separator:Comma\n#html:false\n#notetype:Basic\n#columns:Front,Back\n');
});

test('duplicates are skipped (within the paste and against existing cards)', function () {
  var existing = [T.newCard('Which pigment absorbs the light?', 'Chlorophyll.')];
  var r = T.parseCards('which  pigment absorbs the LIGHT? | x\nNew one? | y\nNew one? | z', existing);
  assert.strictEqual(r.cards.length, 1);
  assert.deepStrictEqual(r.duplicates.map(function (d) { return d.line; }), [1, 3]);
});

test('special characters: quotes, commas, accents, emoji, HTML-like text', function () {
  var text = 'Qu\u2019est-ce que la photosynth\u00e8se, en bref? | La lumi\u00e8re \u2192 \u00e9nergie, "chimique".\n' +
             'Emoji test \ud83c\udf31? | Plant \ud83c\udf3f\ud83d\udc4d\n' +
             'Is <b>bold</b> safe? | Yes & no, 5 < 6\n' +
             '\u4e2d\u6587\u95ee\u9898? | \u0627\u0644\u0639\u0631\u0628\u064a\u0629';
  var r = T.parseCards(text);
  assert.strictEqual(r.cards.length, 4);
  assert.strictEqual(r.cards[1].a, 'Plant \ud83c\udf3f\ud83d\udc4d');
  var csv = T.toAnkiCSV(r.cards.map(function (c) { return T.newCard(c.q, c.a); }));
  assert.ok(csv.indexOf('"La lumi\u00e8re \u2192 \u00e9nergie, ""chimique""."') !== -1, 'quotes doubled, comma inside quotes');
  assert.ok(csv.indexOf('"Is <b>bold</b> safe?","Yes & no, 5 < 6"') !== -1, 'HTML-like text kept as text');
});

test('1,000-card deck imports quickly', function () {
  var lines = [];
  for (var i = 1; i <= 1000; i++) lines.push('Question number ' + i + ', with a comma? | Answer ' + i + ' "quoted" \u00e9');
  var t0 = Date.now();
  var r = T.parseCards(lines.join('\n'));
  var cards = r.cards.map(function (c) { return T.newCard(c.q, c.a, '2026-12-18'); });
  var due = T.dueCards(cards, '2026-12-18');
  var csv = T.toAnkiCSV(cards);
  var back = T.parseBackup(T.makeBackup(cards));
  var ms = Date.now() - t0;
  assert.strictEqual(r.cards.length, 1000);
  assert.strictEqual(due.length, 1000);
  assert.strictEqual(csv.split('\n').length, 4 + 1000 + 1);
  assert.strictEqual(back.cards.length, 1000);
  assert.ok(ms < 1000, 'took ' + ms + ' ms');
  console.log('     (1,000 cards: parse + schedule + CSV + backup round trip in ' + ms + ' ms)');
});

/* ---------- Schedule ---------- */

test('Leitner schedule: got it moves up, missed goes to box 1', function () {
  var day = '2026-12-18';
  var c = T.newCard('q', 'a', day);
  assert.strictEqual(c.box, 1);
  assert.strictEqual(c.due, day);
  var expect = [[2, '2026-12-20'], [3, '2026-12-22'], [4, '2026-12-26'], [5, '2027-01-03'], [5, '2027-01-03']];
  expect.forEach(function (e) {
    c = T.grade(c, true, day);
    assert.deepStrictEqual([c.box, c.due], e);
  });
  c = T.grade(c, false, day);
  assert.deepStrictEqual([c.box, c.due, c.misses, c.reviews], [1, '2026-12-19', 1, 6]);
});

test('grade does not change the original card', function () {
  var c = T.newCard('q', 'a', '2026-12-18');
  T.grade(c, true, '2026-12-18');
  assert.strictEqual(c.box, 1);
});

test('due order: oldest due first, then lower box, then added order', function () {
  var a = { id: 'a', q: 'a', a: 'a', box: 3, due: '2026-12-10' };
  var b = { id: 'b', q: 'b', a: 'b', box: 1, due: '2026-12-18' };
  var c = { id: 'c', q: 'c', a: 'c', box: 2, due: '2026-12-18' };
  var d = { id: 'd', q: 'd', a: 'd', box: 1, due: '2026-12-19' };
  assert.deepStrictEqual(T.dueCards([c, d, b, a], '2026-12-18').map(function (x) { return x.id; }), ['a', 'b', 'c']);
  assert.deepStrictEqual(T.nextDue([c, d, b, a], '2026-12-18'), { date: '2026-12-19', count: 1 });
});

test('dates: month and year ends, leap years, daylight-saving changes', function () {
  assert.strictEqual(T.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(T.addDays('2028-02-28', 1), '2028-02-29');
  assert.strictEqual(T.addDays('2026-03-07', 2), '2026-03-09');
  assert.strictEqual(T.addDays('2026-10-31', 16), '2026-11-16');
  assert.strictEqual(T.daysBetween('2026-03-07', '2026-03-09'), 2);
  assert.ok(T.isDateKey('2028-02-29'));
  assert.ok(!T.isDateKey('2026-02-29'));
  assert.ok(!T.isDateKey('2026-1-5'));
});

/* ---------- Backup ---------- */

test('backup round trip keeps the schedule', function () {
  var c = T.grade(T.grade(T.newCard('Q, "x"', 'A \ud83c\udf31', '2026-12-18'), true, '2026-12-18'), true, '2026-12-20');
  var r = T.parseBackup(T.makeBackup([c]));
  assert.strictEqual(r.skipped, 0);
  assert.deepStrictEqual(r.cards[0], c);
});

test('bad backups are refused or cleaned', function () {
  assert.throws(function () { T.parseBackup('not json'); }, /not a Tested Mind Cards backup/);
  assert.throws(function () { T.parseBackup('{"cards":[]}'); }, /not a Tested Mind Cards backup/);
  assert.throws(function () { T.parseBackup('{"format":"tested-mind-cards-backup","version":99,"cards":[]}'); }, /newer version/);
  var r = T.parseBackup(JSON.stringify({ format: 'tested-mind-cards-backup', version: 1, cards: [
    { id: 'x', q: 'ok', a: 'ok', box: 9, due: 'soon' },
    { id: 'x', q: 'dup id', a: 'fine', box: '3', due: '2026-12-01' },
    { q: '', a: 'no question' },
    null
  ] }));
  assert.strictEqual(r.cards.length, 2);
  assert.strictEqual(r.skipped, 2);
  assert.strictEqual(r.cards[0].box, 1);
  assert.ok(T.isDateKey(r.cards[0].due));
  assert.strictEqual(r.cards[1].box, 3);
  assert.notStrictEqual(r.cards[1].id, 'x');
});

test('sample deck has the four photosynthesis cards', function () {
  assert.strictEqual(T.SAMPLE.length, 4);
  var r = T.parseCards(T.SAMPLE.map(function (p) { return p[0] + ' | ' + p[1]; }).join('\n'));
  assert.strictEqual(r.cards.length, 4);
});

console.log('\n' + passed + ' tests passed' + (process.exitCode ? ', some FAILED' : ''));
