const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'app-main-dev.js'), 'utf8');
function section(from, to) {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert(start >= 0 && end > start, from);
  return source.slice(start, end);
}

class Element {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.events = {};
    this.style = { removeProperty() {} };
    this.classes = new Set();
    this.classList = { contains: c => this.classes.has(c), add: c => this.classes.add(c), remove: c => this.classes.delete(c) };
    this.isConnected = true;
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(fragment) { this.children = fragment.children; }
  addEventListener(type, fn) { this.events[type] = fn; }
  setAttribute(key, value) { this[key] = value; }
  querySelector() { return null; }
  remove() { this.isConnected = false; }
  focus() {}
  click() { this.events.click({target:this, stopPropagation() {}, preventDefault() {}}); }
  find(id) { return this.id === id ? this : this.children.map(node => node.find(id)).find(Boolean); }
}

function fixture() {
  const body = new Element(), sidebar = new Element();
  sidebar.id = 'sidebar';
  body.append(sidebar);
  const byId = id => body.find(id);
  for (const id of ['ycPanel', 'ycWorkspace', 'ycInput', 'ycComposer', 'ycRoomScroll']) {
    const node = new Element();
    node.id = id;
    body.append(node);
  }
  const storage = new Map(), subscriptions = new Map(), frames = new Map();
  const alerts = [], reads = [], jumps = [];
  let frame = 0;
  const ctx = vm.createContext({
    console, window: {}, BOOT: Date.now() - 10000, BASE_TITLE: 'Test player', ROOT: 'chat',
    $: byId, document: { body, head: new Element(), hidden: false,
      getElementById: byId, addEventListener() {}, createElement: () => new Element(),
      createDocumentFragment: () => new Element() },
    setTimeout() {}, clearTimeout() {}, queueMicrotask,
    requestAnimationFrame(fn) { frames.set(++frame, fn); return frame; },
    cancelAnimationFrame(id) { frames.delete(id); },
    CSS: { escape: s => s },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    state: { uid: 'me', view: 'room', authUid: 'me', name: 'Tester', threads: {}, groups: {} },
    sessionStarted: true, classicChat: false, chatLoaded: true, wideChat: {matches:true},
    lastRoomMsgs: [], lastThreadMsgs: [], lastNewsMsgs: [], NEWS_UNREAD_WINDOW: 604800000,
    mentionsMe: m => m.mentions?.includes('me'), nameFor: uid => uid,
    previewText: s => s, plainFmt: s => s, imageSrcOf: () => null, say() {},
    showView(view) { ctx.state.view = view; }, openThread(uid) { ctx.state.view = 'thread'; ctx.state.openThread = {uid}; },
    refreshVisible() { reads.push(ctx.state.view); }, sizeMobileChat() {}, renderThreads() {},
    publishRead(uid, stamp) { reads.push([uid, stamp]); },
    db: {}, dbfns: {
      ref: (_, path) => path, query: (path, ...opts) => ({path, ...Object.assign({}, ...opts)}),
      orderByKey: () => ({}), limitToLast: limit => ({limit}), endBefore: before => ({before}), startAt: start => ({start}),
      onValue(target, fn) {
        const path = target.path || target;
        subscriptions.set(path, fn);
        return () => subscriptions.delete(path);
      }
    },
    Notification: class {
      static permission = 'granted';
      constructor(title) { alerts.push(title); }
      close() {}
    }
  });
  byId('ycRoomScroll').querySelector = selector => ({
    scrollIntoView() { jumps.push(selector); }, classList: {remove() {}}
  });
  for (const [from, to] of [
    ['const AppNotifications =', 'window.YoutifyNotificationLayout ='],
    ['function devMotionEnabled()', 'function showDevInputError('],
    ['function isGroupId(', 'function localUid()'],
    ['const _sched =', 'const ROOM_LIMIT'],
    ['function channelReadKey(', '/* ============================ LISTENING JAMS'],
    ['const NOTIF_KEY =', '/* ---------- typing indicators'],
    ['function markRoomRead()', 'function refreshThreadHead()'],
    ['function groupEntries()', 'async function cacheDelete('],
    ['function open(navigate)', 'function close(restoreFocus']
  ]) vm.runInContext(section(from, to), ctx);
  vm.runInContext('this.center = AppNotifications; center.init()', ctx);
  function flush() {
    while (frames.size) {
      const jobs = [...frames.values()];
      frames.clear();
      jobs.forEach(fn => fn());
    }
  }
  return { ctx, storage, subscriptions, alerts, reads, jumps, flush, byId, badge: byId('ynNav').children.at(-1) };
}

test('routine feedback has no badge and opening one DM does not clear a similar id', () => {
  const {ctx, badge, byId, reads} = fixture();
  ctx.center.show('Loaded 45 tracks');
  assert.equal(badge.hidden, true);
  for (const uid of ['alex2', 'alex']) {
    ctx.maybeNotify({uid, ts:Date.now(), text:'hello'}, 'dm', uid);
  }
  assert.equal(badge.textContent, '2');
  ctx.markThreadRead('alex', Date.now());
  assert.equal(badge.textContent, '1');
  byId('ynNav').click();
  byId('ynList').children[0].click();
  assert.equal(ctx.state.openThread.uid, 'alex2');
  assert.equal(badge.hidden, true);
  assert.equal(byId('ynCenter').hidden, true);
  assert.equal(reads.includes('room'), false);
});

test('two mentions by one person keep separate links and edits never replay an alert', () => {
  const {ctx, byId, flush, jumps} = fixture();
  for (const key of ['first', 'second', 'second']) {
    ctx.maybeNotify({uid:'alex', key, text:'hey', mentions:['me'], ts:Date.now()}, 'room');
  }
  byId('ynNav').click();
  const rows = byId('ynList').children;
  assert.equal(rows.length, 2);
  rows[1].click();
  flush();
  assert.deepEqual(jumps, ['[data-key="first"]']);
});

test('hidden tabs update without animation frames and ignore old session work', async () => {
  const {ctx, alerts} = fixture();
  ctx.document.hidden = true;
  const events = [];
  ctx.schedule('thread', () => events.push('cancelled'));
  ctx.schedule('room', () => events.push('old session'));
  ctx.cancelAllChatUpdates();
  ctx.schedule('room', () => events.push('stale'));
  ctx.schedule('room', () => events.push('current'));
  ctx.maybeNotify({uid:'other', key:'new', ts:Date.now()}, 'dm', 'other');
  ctx.maybeNotify({uid:'other', key:'old', ts:ctx.BOOT-1}, 'dm', 'other');
  await Promise.resolve();
  assert.deepEqual(events, ['current']);
  assert.deepEqual(alerts, ['other']);
});

test('legacy read markers migrate once and never leak across accounts or move backwards', () => {
  const {ctx, storage} = fixture();
  storage.set('yc_read_room', '120');
  storage.set('yc_read_g_one', '130');
  assert.equal(ctx.readStamp(ctx.channelReadKey('room')), 120);
  assert.equal(ctx.readStamp(ctx.readKey('g_one')), 130);
  ctx.bumpRead(ctx.readKey('g_one'), 200);
  storage.set(ctx.readKey('g_one'), '150');
  assert.equal(ctx.readStamp(ctx.readKey('g_one')), 200);
  ctx.state.uid = 'other';
  assert.equal(ctx.readStamp(ctx.channelReadKey('room')), ctx.BOOT);
  assert.equal(ctx.readStamp(ctx.readKey('g_one')), ctx.BOOT);
});

test('a different tab reading the room clears mentions but leaves announcements and custom titles intact', () => {
  const {ctx, storage} = fixture();
  storage.set('youtifiy_title', 'Custom');
  const ts = Date.now();
  ctx.lastRoomMsgs = [{uid:'peer', mentions:['me'], ts}];
  ctx.lastNewsMsgs = [{uid:'me',ts}, {uid:'peer',ts}];
  ctx.recountUnread();
  assert.equal(ctx.document.title, '(2) Custom');
  assert.equal(ctx.baseTitle(), 'Custom');
  const key = ctx.channelReadKey('room');
  storage.set(key, String(ts));
  ctx.syncReadFromTab({key,newValue:String(ts)});
  assert.equal(ctx.document.title, '(1) Custom');
  ctx.markAllRead();
  assert.equal(ctx.document.title, 'Custom');
});

test('title counts incoming messages across pages and follows remote reads and deletions', async () => {
  const {ctx, subscriptions} = fixture();
  const messages = Array.from({length:46}, (_, i) => ({uid:i === 5 ? 'me':'peer', ts:ctx.BOOT+i+1}));
  const snapshot = items => ({size:items.length, forEach:fn => items.forEach(m => fn({key:String(m.ts),val:()=>m}))});
  ctx.dbfns.get = async q => snapshot(messages.filter(m => !q.before || m.ts < Number(q.before)).slice(-q.limit));
  ctx.state.threads.peer = {lastFrom:'peer',lastTs:messages.at(-1).ts};
  ctx.recountUnread();
  await new Promise(setImmediate);
  assert.equal(ctx.document.title, '(45) Test player');
  assert.equal(ctx.state.unreadDms, 1);
  const update = subscriptions.get('chat/dm/me_peer');
  update(snapshot(messages.slice(1)));
  assert.equal(ctx.document.title, '(44) Test player');
  subscriptions.get('chat/reads/me_peer/me')({val:()=>messages.at(-1).ts});
  assert.equal(ctx.document.title, 'Test player');
  assert.equal(subscriptions.size, 0);
  update(snapshot(messages));
  assert.equal(ctx.document.title, 'Test player');
});

test('a first DM received while away counts without replaying notifications at startup', () => {
  const {ctx, storage, badge} = fixture();
  storage.set('yc_first_visit:me', String(ctx.BOOT - 500));
  const message = {uid:'new', key:'first', ts:ctx.BOOT - 200};
  ctx.maybeNotify(message, 'dm', 'new');
  assert.equal(badge.hidden, true);
  assert(ctx.readStamp(ctx.readKey('new')) < message.ts);
  ctx.state.groups.g_empty = {name:'Empty', ts:Date.now()};
  ctx.recountUnread();
  assert.equal(ctx.state.unreadDms, 0);
});

test('mark all read acknowledges each new thread once and ignores empty groups', () => {
  const {ctx, reads} = fixture();
  const ts = Date.now();
  ctx.state.threads = {peer:{lastTs:ts,lastFrom:'peer'}};
  ctx.state.groups.g_empty = {name:'Empty',ts};
  ctx.markAllRead();
  ctx.markAllRead();
  assert.deepEqual(reads, [['peer',ts]]);
  assert.equal(ctx.state.unreadDms, 0);
});

test('notifications show each message preview and clicking removes only the opened alert', () => {
  const {ctx, badge, byId} = fixture();
  const ts = Date.now();
  ctx.maybeNotify({uid:'alex', key:'one', ts, text:'first message'}, 'dm', 'alex');
  ctx.document.hidden = true;
  ctx.maybeNotify({uid:'alex', key:'two', ts:ts+1, text:'second message'}, 'dm', 'alex');
  ctx.document.hidden = false;
  assert.equal(badge.textContent, '2');
  byId('ynNav').click();
  assert.equal(badge.textContent, '2');
  const rows = byId('ynList').children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children[1].children.find(n=>n.className==='yn-preview').textContent, 'second message');
  assert.equal(rows[1].children[1].children.find(n=>n.className==='yn-preview').textContent, 'first message');
  rows[0].click();
  assert.equal(ctx.state.openThread.uid, 'alex');
  assert.equal(badge.textContent, '1');
  byId('ynNav').click();
  assert.equal(byId('ynList').children.length, 1);
  ctx.center.markChatRead('yc:me:thread:alex', false, ts);
  assert.equal(badge.hidden, true);
  assert.equal(byId('ynList').children[0].className, 'yn-empty');
});

test('dismissing a notification does not navigate or mark the chat read', () => {
  const {ctx, byId, badge, reads} = fixture();
  ctx.maybeNotify({uid:'peer',key:'one',ts:Date.now(),text:'hello'}, 'dm', 'peer');
  byId('ynNav').click();
  byId('ynList').children[0].children.at(-1).click();
  assert.equal(badge.hidden, true);
  assert.equal(ctx.state.openThread, undefined);
  assert.deepEqual(reads, []);
});

test('partial read markers retain newer notifications from the same thread', () => {
  const {ctx, badge, byId} = fixture();
  const ts = Date.now();
  ctx.maybeNotify({uid:'peer',key:'older',ts,text:'older'}, 'dm', 'peer');
  ctx.maybeNotify({uid:'peer',key:'newer',ts:ts+100,text:'newer'}, 'dm', 'peer');
  ctx.markThreadRead('peer',ts);
  assert.equal(badge.textContent, '1');
  byId('ynNav').click();
  assert.equal(byId('ynList').children.length, 1);
  assert.equal(byId('ynList').children[0].children[1].children.find(n=>n.className==='yn-preview').textContent, 'newer');
});

test('the unread message listener alerts for each actual message without index truncation or duplicates', async () => {
  const {ctx, subscriptions, badge, byId} = fixture();
  const ts = Date.now();
  const body = 'A message longer than the old sixty character index preview '.repeat(3);
  const messages = [
    {uid:'peer',key:'a',ts,text:body},
    {uid:'peer',key:'b',ts:ts+1,text:'Second message'}
  ];
  const snapshot = {size:messages.length, forEach:fn=>messages.forEach(m=>fn({key:m.key,val:()=>m}))};
  ctx.dbfns.get = async () => snapshot;
  ctx.state.threads.peer = {lastFrom:'peer',lastTs:ts+1,lastText:'Truncated'};
  ctx.recountUnread();
  await new Promise(setImmediate);
  const update = subscriptions.get('chat/dm/me_peer');
  assert.equal(typeof update,'function');
  update(snapshot);
  update(snapshot);
  assert.equal(badge.textContent,'2');
  byId('ynNav').click();
  const rows = byId('ynList').children;
  assert.equal(rows.length,2);
  assert.equal(rows[1].children[1].children.find(n=>n.className==='yn-preview').textContent,body);
});
