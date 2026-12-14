const dev = process.env.YOUTIFY_TEST_BUILD === 'dev';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '..', dev ? 'app-main-dev.js' : 'app-main.js'), 'utf8');
const section = (start, end) => {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert(a >= 0 && b > a, 'Chat function boundaries exist');
  return source.slice(a, b);
};

function fixture() {
  const counts = { inserts: 0, removes: 0, rows: 0, scrolls: 0, people: 0, dms: 0 };
  class Element {
    constructor(id = '') {
      this.id = id; this.children = []; this.dataset = {}; this._text = '';
      this.parentElement = null; this.scrollTop = 0; this.scrollHeight = 100; this.clientHeight = 500;
      const classes = new Set();
      this.classList = {
        contains: name => classes.has(name),
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        toggle(name, on) { on ??= !classes.has(name); on ? classes.add(name) : classes.delete(name); return on; }
      };
    }
    set className(value) { value.split(' ').forEach(name => this.classList.add(name)); }
    get nextElementSibling() {
      const siblings = this.parentElement?.children;
      return siblings?.[siblings.indexOf(this) + 1] || null;
    }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children.at(-1) || null; }
    get textContent() { return this._text; }
    set textContent(value) { this._text = value; this.innerHTML = ''; }
    set innerHTML(value) { assert.equal(value, ''); for (const child of [...this.children]) this.removeChild(child); }
    insertBefore(node, before) {
      if (node === before) return node;
      if (node.parentElement) node.parentElement.children.splice(node.parentElement.children.indexOf(node), 1);
      const at = before ? this.children.indexOf(before) : this.children.length;
      assert(at >= 0, 'Insertion target belongs to the list');
      this.children.splice(at, 0, node); node.parentElement = this; counts.inserts++; return node;
    }
    appendChild(node) { return this.insertBefore(node, null); }
    removeChild(node) {
      const at = this.children.indexOf(node); assert(at >= 0);
      this.children.splice(at, 1); node.parentElement = null; counts.removes++; return node;
    }
  }
  const roots = ['ycPanel', 'ycThreadScroll', 'ycRoomScroll', 'ycNewsScroll'].map(id => new Element(id));
  const find = (id, nodes = roots) => {
    for (const node of nodes) { if (node.id === id) return node; const child = find(id, node.children); if (child) return child; }
    return null;
  };
  find('ycPanel').classList.add('open');
  const context = {
    Map, Set, Date, console, $: find, pfpFor: () => null, nameFor: uid => uid, classicChat: false, wideChat: {matches:false}, refreshThreadHead() {},
    document: { hidden: false, createElement: () => new Element() },
    state: { uid: 'me', view: 'thread', profiles: {}, openThread: { uid: 'peer' } },
    threadPage: { loading: false, hasMore: true },
    lastThreadMsgs: null, lastRoomMsgs: null, lastNewsMsgs: null,
    dayLabel: ts => String(Math.floor(ts / 86400000)), mentionsMe: () => false,
    receiptFor: m => m.receipt || null,
    buildMessageRow(m, ctx) { counts.rows++; const row = new Element(); row.dataset.key = m.key; row.grouped = !!ctx.grouped; row.continues = !!ctx.continues; row.textContent = m.text; return row; },
    scrollToBottom() { counts.scrolls++; },
    renderPeople() { counts.people++; }, renderThreads() { counts.dms++; },
    markRoomRead() {}, markNewsRead() {}, markThreadRead() {}, recountUnread() {}
  };
  vm.createContext(context);
  for (const [start, end] of [
    ['function persistentDmRail()', 'function renderThreads()'],
    ['function panelIsOpen() {', '/* ============================ LISTENING JAMS'],
    ['const EMOJI_ONLY_RE =', 'function personRow(p'],
    ['function paintThreadTop() {', 'async function loadOlderThread()'],
    ['function markVisibleRead() {', 'function recountUnread()']
  ]) vm.runInContext(section(start, end), context);
  const messages = n => Array.from({ length: n }, (_, i) => ({ key: String(i), uid: 'peer', ts: i * 1000, text: 'Message ' + i }));
  const reset = () => { for (const key of Object.keys(counts)) counts[key] = 0; };
  const render = msgs => context.renderMessages(find('ycThreadScroll'), msgs, 'Empty');
  return { context, counts, find, messages, reset, render };
}

let passed = 0;
function check(name, run) { run(); passed++; console.log('PASS ' + name); }

check('400 unchanged DM messages cause no DOM moves or scroll requests', () => {
  const f = fixture(), msgs = f.messages(400); f.render(msgs);
  const marker = f.find('ycThreadTop'), first = f.find('ycThreadScroll').children[2];
  f.reset(); f.render(msgs);
  assert.equal(f.counts.inserts, 0); assert.equal(f.counts.removes, 0);
  assert.equal(f.counts.rows, 0); assert.equal(f.counts.scrolls, 0);
  assert.equal(f.find('ycThreadTop'), marker); assert.equal(f.find('ycThreadScroll').children[2], first);
});

check('a read receipt replaces only its message row', () => {
  const f = fixture(), msgs = f.messages(100); msgs[50].uid = 'me'; f.render(msgs);
  f.reset(); msgs[50] = { ...msgs[50], receipt: 'Seen' }; f.render(msgs);
  assert.equal(f.counts.rows, 1); assert.equal(f.counts.inserts, 1); assert.equal(f.counts.removes, 1);
});

check('appending and removing a message preserves all unaffected rows', () => {
  const f = fixture(), msgs = f.messages(100); f.render(msgs);
  f.reset(); f.render([...msgs, { key: '100', uid: 'peer', ts: 100000, text: 'New' }]);
  assert.equal(f.counts.inserts, dev ? 2 : 1); assert.equal(f.counts.removes, dev ? 1 : 0);
  f.reset(); f.render(msgs.filter(m => m.key !== '50'));
  assert.equal(f.counts.inserts, dev ? 1 : 0); assert.equal(f.counts.removes, dev ? 3 : 2);
});

check('older messages keep chronological order and one pagination marker', () => {
  const f = fixture(), msgs = f.messages(60); f.render(msgs.slice(30));
  const marker = f.find('ycThreadTop'); f.render(msgs);
  const box = f.find('ycThreadScroll');
  assert.equal(box.firstElementChild, marker);
  assert.deepEqual(box.children.filter(e => e.dataset.key).map(e => e.dataset.key), msgs.map(m => m.key));
  f.context.threadPage.loading = true; f.context.paintThreadTop();
  assert.equal(marker.textContent, 'loading older messages…');
  f.context.threadPage.loading = false; f.context.threadPage.hasMore = false; f.context.paintThreadTop();
  assert.equal(marker.textContent, 'this is the start of your conversation');
  assert(marker.classList.contains('end'));
});

check('updating a scrolled-up conversation does not jump to the bottom', () => {
  const f = fixture(), msgs = f.messages(100); f.render(msgs);
  const box = f.find('ycThreadScroll'); box.scrollHeight = 5000; box.clientHeight = 500; box.scrollTop = 200;
  f.reset(); f.render([...msgs, { key: '100', uid: 'peer', ts: 100000, text: 'New' }]);
  assert.equal(box.scrollTop, 200); assert.equal(f.counts.scrolls, 0);
});

check('hidden room updates paint once with the newest data on opening', () => {
  const f = fixture(); f.context.state.view = 'room'; f.find('ycPanel').classList.remove('open');
  for (let n = 1; n <= 10; n++) {
    f.context.lastRoomMsgs = f.messages(n);
    f.context.renderMessages(f.find('ycRoomScroll'), f.context.lastRoomMsgs, 'Empty');
  }
  assert.equal(f.counts.rows, 0); assert.equal(f.counts.inserts, 0);
  f.find('ycPanel').classList.add('open');
  let readAfterPaint = false;
  f.context.markRoomRead = () => { readAfterPaint = f.find('ycRoomScroll').children.some(e => e.dataset.key === '9'); };
  f.context.markVisibleRead();
  assert.equal(f.counts.rows, 10); assert(readAfterPaint);
});

check('hidden tabs and background windows catch up without painting early', () => {
  const f = fixture(); f.context.lastNewsMsgs = f.messages(3);
  f.context.renderMessages(f.find('ycNewsScroll'), f.context.lastNewsMsgs, 'Empty');
  assert.equal(f.counts.rows, 0);
  f.context.state.view = 'announce'; f.context.document.hidden = true; f.context.renderVisibleChat();
  assert.equal(f.counts.rows, 0);
  f.context.document.hidden = false; f.context.markVisibleRead(); assert.equal(f.counts.rows, 3);
  f.context.lastThreadMsgs = f.messages(5); f.context.state.view = 'thread'; f.context.renderVisibleChat();
  assert.equal(f.counts.rows, 8); assert(f.find('ycThreadTop'));
});

check('people and DM lists refresh when reopening their panel', () => {
  const f = fixture(); f.context.state.view = 'people'; f.context.renderVisibleChat();
  f.context.state.view = 'dms'; f.context.renderVisibleChat();
  assert.equal(f.counts.people, 1); assert.equal(f.counts.dms, 1);
  f.find('ycPanel').classList.remove('open'); f.context.renderVisibleChat(); assert.equal(f.counts.dms, 1);
});

if (dev) check('avatars follow the last message of each sender group without rebuilding other rows', () => {
  const f = fixture(), msgs = f.messages(4);
  msgs[2].uid = 'me'; msgs[3].uid = 'me';
  f.render(msgs);
  const rows = () => f.find('ycThreadScroll').children.filter(e => e.dataset.key);
  assert.deepEqual(rows().map(e => [e.grouped,e.continues]), [[false,true],[true,false],[false,true],[true,false]]);
  const first = rows()[0], second = rows()[1];
  f.reset();
  f.render([...msgs,{key:'4',uid:'me',ts:4000,text:'New'}]);
  assert.equal(rows()[0], first); assert.equal(rows()[1], second);
  assert.deepEqual(rows().slice(-2).map(e => e.continues), [true,false]);
  assert.equal(f.counts.rows, 2);
  f.render([...msgs,{key:'4',uid:'me',ts:4*60*1000+4000,text:'Later'}]);
  assert.equal(rows().at(-2).continues,false);
  assert.equal(rows().at(-1).grouped,false);
});
async function checkRestoredSession() {
  const reads = [], writes = [], statuses = [];
  const data = new Map([['youtify/accountLinks/legacy', 'firebase-user']]);
  let started = 0;
  const context = vm.createContext({
    ROOT: 'youtify', db: {}, sessionStarted: false, console,
    state: { uid: 'legacy', authUid: 'firebase-user', name: 'Member' },
    dbfns: {
      ref: (_, path) => path,
      async get(path) { reads.push(path); return { val: () => data.get(path) ?? null }; },
      async set(path, value) { writes.push([path, value]); data.set(path, value); }
    },
    startSession() {
      assert.equal(data.get('youtify/authMap/firebase-user'), 'legacy');
      started++;
    },
    status(message) { statuses.push(message); },
    markLoaded() {}
  });
  vm.runInContext(section('let pendingChatSession = null;', 'function endSessionLocal()'), context);
  const pending = context.ensureSession();
  assert.equal(pending, context.ensureSession());
  await pending;
  assert.deepEqual(reads, ['youtify/accountLinks/legacy', 'youtify/authMap/firebase-user']);
  assert.deepEqual(writes, [['youtify/authMap/firebase-user', 'legacy']]);
  assert.equal(started, 1);

  context.sessionStarted = false;
  await context.ensureSession();
  assert.equal(started, 2);
  assert.equal(writes.length, 1);

  context.sessionStarted = false;
  data.set('youtify/accountLinks/legacy', 'different-account');
  await context.ensureSession();
  assert.equal(started, 2);
  assert.equal(writes.length, 1);
  assert.match(statuses.at(-1), /verification/);
  console.log('PASS restored chat waits for a verified reverse account link');
}

checkRestoredSession().then(() => {
  console.log(passed + 1 + ' chat regression checks passed');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
