const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../app-main-dev.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../app-dev.html'), 'utf8');
const part = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const make = () => ({
  attrs: {},
  listeners: {},
  setAttribute(key, value) { this.attrs[key] = value; },
  addEventListener(event, fn) { this.listeners[event] = fn; },
  appendChild() {},
  remove() {}
});

const code = part('function filterThreads()', '/* ============================ GROUP CHATS')
  + part('function applyChatLayout()', 'function sizeMobileChat()')
  + part('  try {\n    experimentalChat = localStorage.getItem(CHAT_LAYOUT_KEY)', '  wideChat.addEventListener("change"');

const run = new Function(
  '$', 'document', 'localStorage', 'state', 'closeReactPicker', 'closeEmoji', 'closeShare', 'closeMentionPop',
  'persistentDmRail', 'showView', 'placeDmList', 'renderThreads', 'sizeMobileChat', 'scrollToBottom',
  'let experimentalChat = false, unreadChatOnly = false; const CHAT_LAYOUT_KEY = "layout";' + code
);

function setup(savedLayout) {
  const ids = Object.fromEntries([
    'ycPanel', 'experimentalChatToggle', 'ycAllThreadsFilter', 'ycUnreadThreadsFilter', 'ycDmSearch',
    'ycDmList', 'ycRoomLatest', 'ycThreadLatest', 'ycNewsLatest', 'ycRoomScroll', 'ycThreadScroll', 'ycNewsScroll'
  ].map(id => [id, make()]));
  const heading = { textContent: 'Conversations' };
  const rows = [
    { dataset: { threadName: 'alice', threadUnread: 'true' } },
    { dataset: { threadName: 'bob', threadUnread: 'false' } }
  ];
  ids.ycPanel.querySelector = () => heading;
  ids.ycDmList.querySelector = () => null;
  ids.ycDmList.querySelectorAll = () => rows;
  ids.experimentalChatToggle.attrs['aria-checked'] = 'false';
  const classes = new Set();
  const document = { body: { classList: { toggle(key, on) { on ? classes.add(key) : classes.delete(key); } } }, createElement: make };
  const storage = new Map([['layout', savedLayout]]);
  const localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  const state = { view: 'thread' };
  const noop = () => {};
  const result = { ids, heading, rows, classes, storage };
  run(id => ids[id], document, localStorage, state, noop, noop, noop, noop, () => false, noop, noop, noop, noop, node => {
    result.latest = node;
  });
  return result;
}

assert.doesNotMatch(html, /classicChatToggle|yc-classic-close/);
const legacy = setup('classic');
const { ids, heading, rows, classes, storage } = legacy;
assert.equal(heading.textContent, 'Conversations');
assert.equal(ids.experimentalChatToggle.attrs['aria-checked'], 'false');
assert.equal(classes.size, 0);
// Dev ignores the legacy selection without rewriting the shared setting.
assert.equal(storage.get('layout'), 'classic');
ids.ycDmSearch.value = 'alice';
ids.ycDmSearch.listeners.input();
assert.equal(rows[0].hidden, false);
assert.equal(rows[1].hidden, true);
ids.ycDmSearch.value = '';
ids.ycDmSearch.listeners.input();

ids.experimentalChatToggle.listeners.click();
assert.equal(storage.get('layout'), 'experimental');
assert(classes.has('yc-experimental-chat'));
assert.equal(heading.textContent, 'Messages');
ids.ycUnreadThreadsFilter.listeners.click();
assert.equal(rows[0].hidden, false);
assert.equal(rows[1].hidden, true);
ids.ycAllThreadsFilter.listeners.click();
assert.equal(rows[1].hidden, false);
ids.ycThreadLatest.listeners.click();
assert.equal(legacy.latest, ids.ycThreadScroll);

ids.experimentalChatToggle.listeners.click();
assert.equal(storage.get('layout'), 'workspace');
assert(!classes.has('yc-experimental-chat'));
assert.equal(heading.textContent, 'Conversations');
assert.equal(ids.experimentalChatToggle.attrs['aria-checked'], 'false');

const experimental = setup('experimental');
assert(experimental.classes.has('yc-experimental-chat'));
assert.equal(experimental.ids.experimentalChatToggle.attrs['aria-checked'], 'true');
console.log('Dev chat layout and legacy preference checks passed');
