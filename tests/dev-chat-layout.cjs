const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dev = process.env.YOUTIFY_TEST_BUILD === 'dev';
const source = fs.readFileSync(path.join(__dirname, dev ? '../app-main-dev.js' : '../app-main.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, dev ? '../app-dev.html' : '../app.html'), 'utf8');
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
  + part('  // The redesigned chat is the only layout.', '  wideChat.addEventListener("change"');

const run = new Function(
  '$', 'document', 'localStorage', 'state', 'closeReactPicker', 'closeEmoji', 'closeShare', 'closeMentionPop',
  'persistentDmRail', 'showView', 'placeDmList', 'renderThreads', 'sizeMobileChat', 'scrollToBottom',
  'let unreadChatOnly = false;' + code
);

function setup(savedLayout) {
  const ids = Object.fromEntries([
    'ycPanel', 'ycAllThreadsFilter', 'ycUnreadThreadsFilter', 'ycDmSearch',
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

assert.doesNotMatch(html, /classicChatToggle|yc-classic-close|experimentalChatToggle|settings-tab-chat/);
assert.doesNotMatch(source, /CHAT_LAYOUT_KEY|experimentalChatToggle/);
for (const saved of [undefined, 'classic', 'workspace', 'experimental']) {
  const fixture = setup(saved);
  const { ids, heading, rows, classes, storage } = fixture;
  assert(classes.has('yc-experimental-chat'));
  assert.equal(heading.textContent, 'Messages');
  assert.equal(storage.get('layout'), saved);
  ids.ycDmSearch.value = 'alice';
  ids.ycDmSearch.listeners.input();
  assert.equal(rows[0].hidden, false);
  assert.equal(rows[1].hidden, true);
  ids.ycDmSearch.value = '';
  ids.ycDmSearch.listeners.input();
  ids.ycUnreadThreadsFilter.listeners.click();
  assert.equal(rows[0].hidden, false);
  assert.equal(rows[1].hidden, true);
  ids.ycAllThreadsFilter.listeners.click();
  assert.equal(rows[1].hidden, false);
  ids.ycThreadLatest.listeners.click();
  assert.equal(fixture.latest, ids.ycThreadScroll);
}
console.log('Default chat layout, legacy preference and unread-filter checks passed');
