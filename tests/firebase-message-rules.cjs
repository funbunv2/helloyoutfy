const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const project = 'demo-youtify-' + randomUUID().slice(0, 8);
const port = Number(process.env.FIREBASE_TEST_PORT || 9000);
const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'database.rules.json'), 'utf8'));
const accounts = { author: 'auth-author', peer: 'auth-peer', outside: 'auth-outside', admin: 'auth-admin' };
const message = { uid: 'author', ts: 42, text: 'original', image: 'original-picture', reactions: {} };
const notice = { uid: 'author', ts: 42, system:true, kind:'deleted', text:'Message deleted.' };
const thread = 'author_peer';
const group = 'g_example';

function token(uid) {
  const now = Math.floor(Date.now() / 1000);
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return encode({ alg: 'none', typ: 'JWT' }) + '.' + encode({
    sub: uid, user_id: uid, aud: project, iss: 'https://securetoken.google.com/' + project,
    iat: now, exp: now + 3600, auth_time: now,
    email: uid + '@users.youtify.chat', firebase: { sign_in_provider: 'password', identities: {} }
  }) + '.';
}

async function request(method, location, uid, value) {
  const headers = { 'Content-Type': 'application/json' };
  if (uid === 'owner') headers.Authorization = 'Bearer owner';
  const query = new URLSearchParams({ns: project});
  if (uid && uid !== 'owner') query.set('auth', token(uid));
  return fetch('http://127.0.0.1:' + port + '/' + location + '.json?' + query, {
    method, headers, body: value === undefined ? undefined : JSON.stringify(value)
  });
}

async function check(method, location, uid, value, allowed) {
  const response = await request(method, location, uid, value);
  const data = await response.json();
  assert.equal(response.ok, allowed, method + ' ' + location + ' as ' + uid + ' returned ' + JSON.stringify(data));
  return data;
}

test('server rules restrict message deletion to the author', async () => {
  await check('PUT', '.settings/rules', 'owner', rules, true);
  await check('PUT', 'youtify', 'owner', {
    accountLinks: accounts,
    authMap: Object.fromEntries(Object.entries(accounts).map(([id, uid]) => [uid, id])),
    features: { ownMessageDeletion: true },
    security: { admins: { [accounts.admin]: true } },
    room: { m: message },
    dm: { [thread]: { m: message } },
    groups: { [group]: { info: { name: 'Group', owner: 'peer', ownerAuth: accounts.peer, members: {author:'Author',peer:'Peer'} }, msgs: { m: message } } }
  }, true);

  const messages = ['youtify/room/m', 'youtify/dm/' + thread + '/m', 'youtify/groups/' + group + '/msgs/m'];
  for (const location of messages) {
    const threadLocation = location.slice(0, -2);
    await check('GET', location, accounts.peer, undefined, true);
    await check('PUT', location, null, notice, false);
    await check('PUT', location, accounts.peer, notice, false);
    await check('DELETE', location, accounts.peer, undefined, false);
    await check('PATCH', threadLocation, accounts.peer, { m: null }, false);
    await check('PATCH', location, accounts.peer, { uid: 'peer' }, false);
    await check('PATCH', location, accounts.author, { text: 'edited first' }, true);
    await check('PUT', location + '/reactions/heart/peer', accounts.peer, true, true);
    await check('PUT', location, accounts.author, notice, true);
    assert.deepEqual(await check('GET', location, accounts.peer, undefined, true), notice);
    await check('PATCH', location, accounts.author, { text: 'restored' }, false);
    await check('PUT', location + '/reactions/heart/peer', accounts.peer, true, false);
    await check('PUT', threadLocation + '/own-new', accounts.author, message, true);
    await check('DELETE', threadLocation + '/own-new', accounts.author, undefined, true);
  }

  await check('GET', 'youtify/dm/' + thread, accounts.outside, undefined, false);
  await check('GET', 'youtify/groups/' + group, accounts.outside, undefined, false);
  await check('PUT', 'youtify/accountLinks/author', accounts.peer, accounts.peer, false);
  await check('PUT', 'youtify/authMap/' + accounts.peer, accounts.peer, 'author', false);
  await check('PUT', 'youtify/features/ownMessageDeletion', accounts.peer, true, false);
  await check('PUT', 'youtify/keys/author', accounts.author, {value:'private fixture'}, true);
  await check('GET', 'youtify/keys/author', accounts.peer, undefined, false);
  await check('PUT', 'youtify/commands/example', accounts.peer, {type:'toast'}, false);
  await check('PUT', 'youtify/commands/example', accounts.admin, {type:'toast'}, true);
  await check('PUT', 'youtify/room/moderation-example', accounts.author, message, true);
  await check('DELETE', 'youtify/room/moderation-example', accounts.admin, undefined, true);

  const newUid = 'new-account';
  await check('PUT', 'youtify/usernames/' + newUid, newUid, {uid:newUid, authUid:newUid}, true);
  await check('PUT', 'youtify/accountLinks/' + newUid, newUid, newUid, true);
  await check('PUT', 'youtify/authMap/' + newUid, newUid, newUid, true);
  await check('PUT', 'youtify/features/ownMessageDeletion', accounts.admin, false, true);
  await check('PUT', 'youtify/room/m', 'owner', message, true);
  await check('PUT', 'youtify/room/m', accounts.author, notice, false);
});

test('readers can react only as themselves on existing announcements', async () => {
  await check('PUT', '.settings/rules', 'owner', rules, true);
  const post = 'youtify/news/announcement';
  const announcement = { uid: 'system', ts: 42, text: 'Update', kind: 'announce', system: true };
  const heart = post + '/reactions/' + encodeURIComponent('❤️');
  await check('PUT', 'youtify', 'owner', {
    accountLinks: accounts,
    security: { admins: { [accounts.admin]: true } },
    moderation: { outside: { muted: true } }
  }, true);
  await check('PUT', post, accounts.admin, announcement, true);
  await check('PUT', post + '/text', accounts.peer, 'Different text', false);
  await check('DELETE', post, accounts.peer, undefined, false);
  await check('PUT', heart + '/peer', null, true, false);
  await check('PUT', heart + '/peer', accounts.peer, 'true', false);
  await check('PUT', heart + '/peer', accounts.peer, true, true);
  await check('PUT', heart + '/author', accounts.peer, true, false);
  await check('PUT', heart + '/author', accounts.author, true, true);
  await check('PUT', heart + '/outside', accounts.outside, true, false);
  await check('DELETE', heart + '/author', accounts.peer, undefined, false);
  await check('DELETE', heart + '/peer', accounts.peer, undefined, true);
  assert.deepEqual(await check('GET', post, accounts.peer, undefined, true), {
    ...announcement, reactions: { '❤️': { author: true } }
  });
  await check('DELETE', post, accounts.admin, undefined, true);
  await check('PUT', heart + '/peer', accounts.peer, true, false);
});

test('pins live in the conversation meta node, open to its people only', async () => {
  await check('PUT', '.settings/rules', 'owner', rules, true);
  await check('PUT', 'youtify', 'owner', {
    accountLinks: accounts,
    authMap: Object.fromEntries(Object.entries(accounts).map(([id, uid]) => [uid, id])),
    dm: { [thread]: { m: message } },
    groups: { [group]: { info: { name: 'Group', owner: 'peer', ownerAuth: accounts.peer, members: {author:'Author',peer:'Peer'} }, msgs: { m: message } } }
  }, true);
  const pin = { uid: 'author', name: 'Author', text: 'original', ts: 42, by: 'peer', byName: 'Peer', at: 43 };
  for (const meta of ['youtify/dmMeta/' + thread, 'youtify/groups/' + group + '/meta']) {
    await check('PUT', meta + '/pins/m', accounts.peer, pin, true);
    assert.deepEqual(await check('GET', meta + '/pins', accounts.author, undefined, true), { m: pin });
    await check('PATCH', meta + '/pins/m', accounts.author, { text: 'edited' }, true);
    await check('PUT', meta + '/pins/m', accounts.outside, pin, false);
    await check('GET', meta + '/pins', accounts.outside, undefined, false);
    await check('DELETE', meta + '/pins/m', accounts.outside, undefined, false);
    // The cache revision written next to them uses update, which leaves pins alone.
    await check('PATCH', meta, accounts.author, { k: 'm', r: 44 }, true);
    assert.equal((await check('GET', meta + '/pins/m', accounts.peer, undefined, true)).text, 'edited');
    await check('DELETE', meta + '/pins/m', accounts.author, undefined, true);
  }
});
