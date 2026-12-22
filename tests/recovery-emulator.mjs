// Explicit live integration test. Creates disposable anonymous players and private test rooms.
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { recoveryPatch } from '../room-recovery.js';
import { createGame, normalizeGame, reduceGame, actor } from '../online-engine.js';
const root = 'projects/demo-broke/databases/(default)/documents';
const api = 'http://' + (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080') + '/v1/';
const accounts = [];
function encode(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)])) } };
}
function decode(value) {
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return Date.parse(value.timestampValue);
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode);
  return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, decode(v)]));
}
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  const result = await response.json();
  if (!response.ok) { const error = Error(result.error?.message || response.statusText); error.status = response.status; throw error; }
  return result;
}
for (let i = 0; i < 4; i++) {
  const user = await request('http://' + (process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099') + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true })
  });
  accounts.push({ uid: user.localId, token: user.idToken, name: 'Test ' + (i + 1) });
}
async function read(name, account) {
  const result = await request(api + name, { headers: { Authorization: 'Bearer ' + account.token } });
  return { data: Object.fromEntries(Object.entries(result.fields).map(([k, v]) => [k, decode(v)])), updateTime: result.updateTime };
}
async function write(name, fields, account, mask, updateTime, timestamps = []) {
  const patch = { update: { name, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, encode(v)])) } };
  if (mask) patch.updateMask = { fieldPaths: mask };
  if (updateTime) patch.currentDocument = { updateTime };
  if (timestamps.length) patch.updateTransforms = timestamps.map(fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' }));
  return request(api + root + ':commit', {
    method: 'POST', headers: { Authorization: 'Bearer ' + account.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes: [patch] })
  });
}
async function setup(count) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
  const name = root + '/rooms/' + code, host = accounts[0], joined = accounts.slice(0, count);
  await write(name, { host: host.uid, status: 'waiting', goal: 3000, duration: 0, players: { [host.uid]: { name: host.name, ready: false } } }, host, null, null, ['createdAt']);
  for (const account of joined.slice(1)) {
    const snap = await read(name, host);
    await write(name, { players: { ...snap.data.players, [account.uid]: { name: account.name, ready: false } } }, account, ['players'], snap.updateTime);
  }
  for (const account of joined) {
    const snap = await read(name, account);
    snap.data.players[account.uid].ready = true;
    await write(name, { players: snap.data.players }, account, ['players'], snap.updateTime);
  }
  let snap = await read(name, host);
  await write(name, { status: 'playing', goal: 3000, duration: 0 }, host, ['status', 'goal', 'duration'], snap.updateTime, ['startedAt']);
  snap = await read(name, host);
  await write(name, { gameState: createGame(snap.data), gameRevision: 1 }, host, ['gameState', 'gameRevision'], snap.updateTime);
  console.log('Salon de test ' + code + ' initialisé avec ' + count + ' identités.');
  return { name, joined };
}
async function action(game, type, payload = {}, random = 0, accountOverride) {
  const snap = await read(game.name, game.joined[0]), state = normalizeGame(snap.data.gameState, snap.data);
  const account = accountOverride || game.joined.find(a => a.uid === state.playerIds[actor(state)]);
  const next = reduceGame(state, account.uid, { type, ...payload, id: randomUUID() }, () => random);
  await write(game.name, { gameState: next, gameRevision: snap.data.gameRevision + 1 }, account, ['gameState', 'gameRevision'], snap.updateTime);
  const received = await Promise.all(game.joined.map(a => read(game.name, a)));
  received.forEach(r => assert.deepEqual(r.data.gameState, next));
  return next;
}

const game=await setup(2);
let snap=await read(game.name,accounts[2]);
const original=snap.data.gameState;
let patch=recoveryPatch(snap.data,accounts[2].uid,accounts[0].name);
const fields=['players','host','gameState','gameRevision'];
const malicious=structuredClone(patch);malicious.gameState.players[0].cash+=9999;
await assert.rejects(write(game.name,malicious,accounts[2],fields,snap.updateTime),e=>e.status===403);
await write(game.name,patch,accounts[2],fields,snap.updateTime);
snap=await read(game.name,accounts[3]);
patch=recoveryPatch(snap.data,accounts[3].uid,accounts[1].name);
await write(game.name,patch,accounts[3],fields,snap.updateTime);
snap=await read(game.name,accounts[2]);
const ids=original.playerIds.map(id=>id===accounts[0].uid?accounts[2].uid:accounts[3].uid);
assert.deepEqual(snap.data.gameState,{...original,playerIds:ids});
assert.equal(snap.data.host,accounts[2].uid);
const active=accounts.find(a=>a.uid===ids[0]);
const replaced=accounts.find(a=>a.uid===original.playerIds[0]);
const next=reduceGame(snap.data.gameState,active.uid,{type:'roll',id:randomUUID()},()=>0);
await assert.rejects(write(game.name,{gameState:next,gameRevision:snap.data.gameRevision+1},replaced,['gameState','gameRevision'],snap.updateTime),e=>e.status===403);
await write(game.name,{gameState:next,gameRevision:snap.data.gameRevision+1},active,['gameState','gameRevision'],snap.updateTime);
console.log('Rules emulator: both players recovered, old IDs rejected, money preserved, next roll accepted.');
