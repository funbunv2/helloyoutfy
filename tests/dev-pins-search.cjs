// Pinned messages and search inside a chat (dev build): matching, highlights'
// position mapping, what a message reads as, pin order and what a pin stores.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'app-main-dev.js'), 'utf8');
const section = (start, end) => {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert(a >= 0 && b > a, 'Missing test boundaries: ' + start);
  return source.slice(a, b);
};
const code = [
  section('const CARD_PREFIX =', '/* what to show where'),
  section('function previewText(text) {', 'function mk(tag, cls, text) {'),
  section('const LEGACY_IMG_TAG =', '/* ---------- @mentions'),
  section('const URL_RE =', 'function looksLikeImageUrl('),
  section('/* ---------- discord-style formatting', 'function fmtRender('),
  section('function fmtFlatten(text) {', 'function richPreview('),
  section('const PIN_LIMIT = 50;', 'function afterChatPaint(box) {')
].join('\n');

function fixture({ pins = {}, msgs = [], view = 'thread', uid = 'me', name = 'Me' } = {}) {
  const state = { uid, name, view, threadPins: pins, profiles: {}, people: {} };
  const env = {
    state, window: {}, document: {}, sessionStarted: true, db: {}, dbfns: {},
    lastThreadMsgs: msgs, lastRoomMsgs: msgs, threadPage: null,
    $: () => null, say() {}, nameFor: (u, fallback) => fallback || u, mentionCandidates: () => [],
    isFirebaseMessageKey: (k) => typeof k === 'string' && /^[-\w]{20}$/.test(k), metaPath: (tid) => 'meta/' + tid,
    threadId: (a, b) => [a, b].sort().join('_')
  };
  const names = ['findFoldMap', 'findFold', 'findRanges', 'findTextOf', 'findHaystack', 'pinnedMessages', 'pinPreviewOf',
    'pinRecord', 'computeFindResults', 'findUi', 'pinsPath', 'PIN_LIMIT'];
  return new Function(...Object.keys(env), code + '\nreturn {' + names.join(',') + '};')(...Object.values(env));
}

let checks = 0;
const check = (label, fn) => { fn(); checks++; console.log('PASS ' + label); };
const key = (n) => '-P8e' + String(n).padStart(16, '0');

check('folding ignores case and accents and keeps a map back to the original text', () => {
  const { findFoldMap, findFold } = fixture();
  assert.deepEqual(findFoldMap('Hello'), { text: 'hello', map: null });
  const { text, map } = findFoldMap('Café ÅNGSTRÖM');
  assert.equal(text, 'cafe angstrom');
  assert.equal(map.length, text.length + 1);
  assert.equal(findFold('  Crème\n  BRÛLÉE  '), 'creme brulee');
  assert.equal(findFold('ｆｕｌｌｗｉｄｔｈ'), 'fullwidth');
});

check('matches map back to the exact original characters, emoji and all', () => {
  const { findRanges, findFold } = fixture();
  assert.deepEqual(findRanges('Café au lait, CAFE noir', findFold('cafe')), [[0, 4], [14, 18]]);
  const text = '😀 crème brûlée 😀 CREME';
  const ranges = findRanges(text, findFold('creme'));
  assert.deepEqual(ranges.map(([a, b]) => text.slice(a, b)), ['crème', 'CREME']);
  assert.deepEqual(findRanges('aaaa', 'aa'), [[0, 2], [2, 4]], 'matches never overlap');
  assert.deepEqual(findRanges('anything', ''), []);
});

check('a message reads the way it looks: no formatting marks, captions for pictures, titles for cards', () => {
  const { findTextOf } = fixture();
  assert.equal(findTextOf({ text: 'the **second** _track_ is ~~bad~~ ||secret|| `code`' }), 'the second track is bad secret code');
  assert.equal(findTextOf({ text: '> quoted\n- listed' }), 'quoted listed');
  assert.equal(findTextOf({ image: 'data:image/png;base64,AA', caption: 'beach day' }), 'beach day');
  assert.equal(findTextOf({ image: 'data:image/png;base64,AA' }), '');
  assert.equal(findTextOf({ text: '[[youtify:song]]' + JSON.stringify({ t: 'Glimpse', a: 'Some Band' }) }), 'Glimpse Some Band');
  assert.equal(findTextOf({ system: true, text: 'alice joined' }), '');
  assert.equal(findTextOf({ kind: 'deleted', system: true, text: 'Message deleted.' }), '');
});

check('results come newest first and skip system and deleted messages', () => {
  const msgs = [
    { key: key(1), uid: 'a', ts: 1, text: 'friday?' },
    { key: key(2), uid: 'b', ts: 2, text: 'alice set the topic to friday', system: true },
    { key: key(3), uid: 'b', ts: 3, text: 'Message deleted.', system: true, kind: 'deleted' },
    { key: key(4), uid: 'b', ts: 4, text: 'FRIDAY works' },
    { key: key(5), uid: 'a', ts: 5, text: 'cool' }
  ];
  const f = fixture({ msgs });
  f.findUi.view = 'thread';
  f.findUi.q = 'friday';
  assert.deepEqual(f.computeFindResults().map((m) => m.key), [key(4), key(1)]);
  f.findUi.view = null;
  assert.deepEqual(f.computeFindResults(), [], 'nothing without an open search');
});

check('pins sort by message time, prefer the loaded copy and drop deleted messages', () => {
  const pins = {
    [key(10)]: { uid: 'a', name: 'alice', text: 'old copy', ts: 10, by: 'me' },
    [key(30)]: { uid: 'b', name: 'bob', text: 'newest', ts: 30, by: 'b' },
    [key(20)]: { uid: 'a', name: 'alice', text: 'gone soon', ts: 20, by: 'me' }
  };
  const msgs = [
    { key: key(10), uid: 'a', ts: 10, text: 'edited copy' },
    { key: key(20), uid: 'a', ts: 20, system: true, kind: 'deleted', text: 'Message deleted.' }
  ];
  const list = fixture({ pins, msgs }).pinnedMessages();
  assert.deepEqual(list.map((p) => p.key), [key(30), key(10)]);
  assert.equal(list[1].live.text, 'edited copy');
  assert.equal(list[0].live, null, 'a pin whose page has not loaded keeps its saved copy');
  assert.deepEqual(fixture({ pins: null }).pinnedMessages(), []);
});

check('a pin saves a short readable copy with no undefined fields', () => {
  const f = fixture();
  const long = 'x'.repeat(500);
  assert.equal(f.pinPreviewOf({ text: long }).length, 200);
  assert.equal(f.pinPreviewOf({ image: 'data:image/png;base64,AA', caption: 'sunset' }), 'Picture: sunset');
  assert.equal(f.pinPreviewOf({ image: 'data:image/gif;base64,AA' }), 'GIF');
  assert.equal(f.pinPreviewOf({ text: '[[youtify:song]]' + JSON.stringify({ t: 'Glimpse', a: 'x' }) }), '🎵 Glimpse');
  assert.equal(f.pinPreviewOf({ text: '# big\n**bold** line' }), 'big **bold** line', 'keeps inline marks for the rich preview');
  const rec = f.pinRecord({ key: key(1), uid: 'peer', name: 'Peer', ts: 5, text: 'hi' });
  assert.deepEqual(Object.keys(rec).sort(), ['at', 'by', 'byName', 'name', 'text', 'ts', 'uid']);
  assert(Object.values(rec).every((v) => v !== undefined), 'Firebase rejects undefined values');
  assert.equal(rec.by, 'me'); assert.equal(rec.ts, 5); assert.equal(rec.name, 'Peer');
  assert.equal(f.pinRecord({ key: key(2), uid: 'me', text: 'mine' }).name, 'Me');
  assert.equal(f.pinsPath('a_b'), 'meta/a_b/pins');
});

console.log(checks + ' pin and search checks passed');
