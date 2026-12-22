import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, reduceGame, normalizeGame, gameForFirestore, actor, wealth } from '../online-engine.js';
const room = { host: 'zHost', players: { zHost: { name: 'Hôte' }, aGuest: { name: 'Invité' } }, goal: 3000, duration: 0 };
const fresh = () => createGame(room, 1000);
let sequence = 0;
const act = (s, type, payload = {}, r = 0, uid = s.playerIds[actor(s)], now = 2000) =>
  reduceGame(s, uid, { type, ...payload, id: 'test-' + sequence++ }, () => r, now);
const at = (pos, phase = 'roll') => {
  const s = fresh(); s.players[0].pos = pos; s.phase = phase; return s;
};
test('Guest first, host last: stable identities and playable first turn', () => {
  const s = fresh();
  assert.deepEqual(s.playerIds, ['aGuest', 'zHost']);
  assert.equal(s.players[0].name, 'Invité');
  assert.equal(act(s, 'roll').phase, 'purchase');
  assert.throws(() => act(s, 'roll', {}, 0, 'zHost'), /attente/);
  assert.equal(s.players[0].pos, 0);
});
test('Dice, purchase, handoff and replay on another phone', () => {
  let s = act(fresh(), 'roll'); assert.equal(s.roll, 1);
  s = act(s, 'buy'); assert.equal(s.properties[1].owner, 0); assert.equal(s.players[0].cash, 1380);
  s = act(s, 'next'); assert.equal(s.current, 1);
  const resumed = normalizeGame(JSON.parse(JSON.stringify(s)), room);
  s = act(resumed, 'roll'); assert.equal(s.players[1].cash, 1480);
  assert.equal(s.players[0].cash, 1400); assert.equal(s.phase, 'end');
});
test('Duplicate action id cannot apply purchase twice', () => {
  const s = act(fresh(), 'roll'), action = { id: 'buy-once', type: 'buy' };
  const next = reduceGame(s, 'aGuest', action);
  assert.deepEqual(reduceGame(next, 'aGuest', action), next);
});
test('A six grants exactly one extra roll', () => {
  let s = act(fresh(), 'roll', {}, .99); assert.equal(s.roll, 6);
  s = act(s, 'pass'); s = act(s, 'next'); assert.equal(s.current, 0); assert.equal(s.extraTurn, false);
});
test('Start bonus on crossing or exact landing', () => {
  assert.equal(act(at(31), 'roll', {}, .2).players[0].cash, 1700);
  assert.equal(act(at(31), 'roll').players[0].cash, 1900);
});
test('Tax and loot are shared', () => {
  const s = act(at(21), 'roll'); assert.equal(s.loot, 100); assert.equal(s.players[0].cash, 1400);
  s.players[0].pos = 7; s.phase = 'roll';
  const next = act(s, 'roll'); assert.equal(next.loot, 0); assert.equal(next.players[0].cash, 1500);
});
test('Every Chance outcome applies once', () => {
  for (const r of [0, .25, .45, .65, .85]) {
    const s = at(12), values = [r], next = reduceGame(s, 'aGuest', { type: 'roll', id: 'chance' }, () => values.length ? (values.shift(), 0) : r);
    assert.equal(next.phase, 'end');
  }
});
test('Jail entry has two skipped turns maximum and a 200/100 bail', () => {
  let s = act(at(15), 'roll'); assert.equal(s.phase, 'jail-choice');
  assert.equal(s.players[0].jail,2);assert.equal(s.pending.bail,200);
  s=act(s,'stay');s=act(s,'next');
  s.phase='end';s=act(s,'next');assert.equal(s.pending.bail,200);
  s=act(s,'stay');assert.equal(s.current,1);assert.equal(s.players[0].jail,1);
  s.phase='end';s=act(s,'next');assert.equal(s.pending.bail,100);
  s=act(s,'stay');assert.equal(s.players[0].jail,0);
  s.phase='end';s=act(s,'next');assert.equal(s.current,0);assert.equal(s.phase,'roll');
});
test('Bail at the start of a turn lets the captive roll', () => {
  const s = fresh(); s.phase = 'jail-choice'; s.players[0].jail = 2;
  s.pending = { type: 'jail-choice', actor: 0, bail: 200, resume: 'roll' };
  const next = act(s, 'bail'); assert.equal(next.phase, 'roll'); assert.equal(next.players[0].cash, 1300);
});
test('Property management, complete-family rent and upgrades', () => {
  let s = fresh(); s.properties[1].owner = 0; s.properties[3].owner = 0;
  s = act(s, 'upgrade', { cell: 1 }); assert.equal(s.properties[1].level, 1); assert.equal(s.players[0].cash, 1440);
  s = act(s, 'sell', { cell: 1 }); assert.equal(s.properties[1].owner, -1); assert.equal(s.properties[1].level, 0);
  assert.throws(() => act(s, 'upgrade', { cell: 1 }));
});
test('Mandatory debt liquidation resumes the turn', () => {
  const s = fresh(); s.phase = 'debt'; s.pending = { type: 'debt', actor: 0 }; s.players[0].cash = -30; s.properties[1].owner = 0;
  const next = act(s, 'sell', { cell: 1 }); assert.equal(next.players[0].cash, 50); assert.equal(next.phase, 'end');
});
test('Forced debt sales exclude improvements and repeat until solvent', () => {
  const s = at(21);
  s.players[0].cash = 35;
  s.properties[1] = { owner: 0, level: 3 };
  let next = act(s, 'roll');
  assert.equal(next.phase, 'debt');
  next = act(next, 'sell', { cell: 1 });
  assert.equal(next.players[0].cash, 15);
  assert.equal(next.phase, 'end');
});
test('Bankruptcy skips the player without adding their assets to the jackpot', () => {
  const expandedRoom = { ...room, players: { ...room.players, third: { name: 'Troisième' } } };
  const s = createGame(expandedRoom);
  s.players[0].pos = 21;
  s.players[0].cash = -400;
  s.properties[1].owner = 0;
  const next = act(s, 'roll');
  assert.equal(next.players[0].bankrupt, true);
  assert.equal(next.players[0].cash, -500);
  assert.equal(next.properties[1].owner, 0);
  assert.equal(next.loot, 100);
  assert.equal(next.current, 1);
});
test('A six still grants a replay when bail is paid on landing', () => {
  let s = act(at(10), 'roll', {}, .99);
  assert.equal(s.phase, 'jail-choice');
  s = act(s, 'bail');
  s = act(s, 'next');
  assert.equal(s.current, 0);
  assert.equal(s.phase, 'roll');
});
test('Unaffordable property and declined casino give automatic endings', () => {
  const s = fresh();
  s.players[0].cash = 25;
  assert.equal(act(s, 'roll').autoEnd, true);
  assert.equal(act(act(at(30), 'roll'), 'pass').autoEnd, true);
});
test('Casino validates stake, persists random result, checks victory', () => {
  const s = fresh(); s.phase = 'casino'; s.pending = { type: 'casino', actor: 0 };
  assert.throws(() => act(s, 'bet', { color: 'green', stake: -1 }));
  assert.throws(() => act(s, 'bet', { color: 'red', stake: 1501 }));
  const next = act(s, 'bet', { color: 'green', stake: 100 });
  assert.equal(next.players[0].cash, 5000); assert.equal(next.winner, 0); assert.equal(next.gameOver, true);
});
test('All wheel outcomes complete or produce a recoverable choice', () => {
  for (const r of [0, .2, .4, .55, .7, .9]) {
    const s = at(2, 'wheel'); s.pending = { type: 'wheel', actor: 0 };
    const next = act(s, 'wheel', {}, r);
    assert.ok(['end', 'purchase', 'jail-choice', 'deal', 'casino', 'rob'].includes(next.phase));
    assert.ok(!['rolling', 'moving'].includes(next.phase));
  }
});
test('Cash robbery success and failure', () => {
  const s = at(24, 'rob'); s.pending = { type: 'rob', actor: 0 };
  const success = act(s, 'rob-cash', { target: 1 }); assert.equal(success.players[0].cash, 1900); assert.equal(success.players[1].cash, 1100);
  const fail = act(s, 'rob-cash', { target: 1 }, .99); assert.equal(fail.players[0].jail, 1); assert.equal(fail.players[1].cash, 1650);
});
test('Failed property robbery restores both penalty choices after reload', () => {
  let s = at(24, 'rob'); s.pending = { type: 'rob', actor: 0 };
  s.properties[1].owner = 0; s.properties[3].owner = 0; s.properties[5].owner = 1;
  s = act(s, 'rob-property', { cell: 5 }, .99);
  assert.equal(s.pending.remaining, 2); s = normalizeGame(s, room);
  s = act(s, 'cede', { cell: 1 }); assert.equal(s.pending.remaining, 1);
  s = normalizeGame(s, room); s = act(s, 'cede', { cell: 3 }); assert.equal(s.phase, 'end');
  assert.equal(s.properties[1].owner, 1); assert.equal(s.properties[3].owner, 1);
});
const deal = () => { const s = fresh(); s.phase = 'deal'; s.pending = { type: 'deal', actor: 0 }; s.properties[5].owner = 1; s.properties[1].owner = 0; return s; };
test('Only seller can accept, only buyer can answer a counteroffer', () => {
  let s = act(deal(), 'offer', { cell: 5, price: 300 }); assert.equal(actor(s), 1);
  assert.throws(() => act(s, 'accept', {}, 0, 'aGuest'));
  s = act(s, 'counter', { price: 400 }); assert.equal(actor(s), 0);
  s = normalizeGame(s, room); s = act(s, 'accept');
  assert.equal(s.properties[5].owner, 0); assert.equal(s.players[0].cash, 1100); assert.equal(s.players[1].cash, 1900);
});
test('A counteroffer beyond the available cash ends the deal without a transfer', () => {
  let s = act(deal(), 'offer', { cell: 5, price: 300 });
  s = act(s, 'counter', { price: 2000 });
  s = act(s, 'accept');
  assert.equal(s.properties[5].owner, 1);
  assert.equal(s.players[0].cash, 1500);
  assert.equal(s.phase, 'end');
  assert.equal(s.autoEnd, true);
});
test('Exchange response belongs to the owner on their own phone', () => {
  let s = act(deal(), 'exchange', { cell: 1 }); assert.equal(actor(s), 1);
  s = act(s, 'exchange-answer', { cell: 5 }); assert.equal(actor(s), 0);
  s = act(s, 'exchange-pick', { cell: 5 }); assert.equal(s.properties[1].owner, 1); assert.equal(s.properties[5].owner, 0);
  assert.equal(s.players[0].cash, 1600); assert.equal(s.players[1].cash, 1600);
});
test('Four-player exchange collects all responses', () => {
  const r = { ...room, players: { a: { name: 'A' }, b: { name: 'B' }, c: { name: 'C' }, d: { name: 'D' } } };
  let s = createGame(r); s.phase = 'deal'; s.pending = { type: 'deal', actor: 0 };
  [1, 3, 5, 6].forEach((cell, i) => { s.properties[cell].owner = i; });
  s = act(s, 'exchange', { cell: 1 });
  s = act(s, 'exchange-answer', { cell: 3 }); assert.equal(actor(s), 2);
  s = act(s, 'exchange-answer', { cell: null }); assert.equal(actor(s), 3);
  s = act(s, 'exchange-answer', { cell: 6 }); assert.equal(s.pending.offers.length, 2); assert.equal(actor(s), 0);
});
test('Non-active player can abandon, active players and balances remain stable', () => {
  const s = fresh(); s.properties[5].owner = 1;
  const next = act(s, 'quit', {}, 0, 'zHost');
  assert.equal(next.players[1].bankrupt, true); assert.equal(next.properties[5].owner, -1);
  assert.equal(next.winner, 0); assert.equal(next.loot, 1500);
});
test('Timed victory uses wealth, not the first non-bankrupt player', () => {
  const s = fresh(); s.deadline = 1500; s.players[1].cash = 2200;
  const next = act(s, 'timeout'); assert.equal(next.winner, 1);
  assert.throws(() => act({ ...s, deadline: 5000 }, 'timeout'));
});
test('Legacy snapshot normalizes serialized decisions and identifies players', () => {
  const s = fresh(); delete s.version; delete s.playerIds; s.phase = 'purchase'; s.pending = { cell: 1 };
  assert.equal(normalizeGame(s, room).pending.actor, 0);
  s.phase = 'casino'; assert.equal(normalizeGame(s, room).phase, 'end');
});
test('Random tape gives deterministic transaction retries', () => {
  const s = at(12);
  const a = { type: 'roll', id: 'retry' };
  const random = () => { let i = 0; return () => [0, .8][i++]; };
  assert.deepEqual(reduceGame(s, 'aGuest', a, random(), 2000), reduceGame(s, 'aGuest', a, random(), 2000));
});
test('Complete automated games with 2–4 phones never strand a decision', () => {
  let seed = 3721;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const seen = new Set();
  for (let count = 2; count <= 4; count++) {
    for (let game = 0; game < 20; game++) {
      const r = { ...room, goal: 7000, players: Object.fromEntries(Array.from({ length: count }, (_, i) => ['p' + i, { name: 'Player ' + i }])) };
      let s = createGame(r);
      for (let step = 0; step < 2500 && !s.gameOver; step++) {
        seen.add(s.phase);
        const own = s.properties.map((p, i) => p.owner === actor(s) ? i : -1).filter(i => i >= 0);
        let type, payload = {};
        switch (s.phase) {
          case 'roll': type = 'roll'; break;
          case 'reroll': type = 'keep-roll'; break;
          case 'end': type = 'next'; break;
          case 'purchase': type = 'buy'; break;
          case 'jail-choice': type = s.players[s.current].cash >= s.pending.bail && random() < .5 ? 'bail' : 'stay'; break;
          case 'wheel': type = 'wheel'; break;
          case 'casino': type = 'bet'; payload = { color: 'red', stake: Math.min(100, Math.floor(s.players[s.current].cash)) }; break;
          case 'rob': type = 'rob-cash'; payload = { target: s.players.findIndex((p, i) => i !== s.current && !p.bankrupt) }; break;
          case 'rob-penalty': type = 'cede'; payload = { cell: own[0] }; break;
          case 'debt': type = 'sell'; payload = { cell: own[0] }; break;
          case 'deal': {
            if (s.pending.kind === 'third-pillar') { type = 'pillar-deposit'; payload = { amount: Math.min(100, Math.floor(s.players[s.current].cash)) }; }
            else { type = own.length ? 'exchange' : 'pass'; payload = { cell: own[0] }; }
            break;
          }
          case 'exchange-response': type = 'exchange-answer'; payload = { cell: own[0] ?? null }; break;
          case 'exchange-pick': type = 'exchange-pick'; payload = { cell: s.pending.offers[0].cell }; break;
          default: throw Error('Unhandled shared decision: ' + s.phase);
        }
        s = reduceGame(s, s.playerIds[actor(s)], { type, ...payload, id: 'bot-' + count + '-' + game + '-' + step }, random);
        s = normalizeGame(JSON.parse(JSON.stringify(s)), r);
        assert.ok(s.players.every(p => Number.isFinite(p.cash) && p.pos >= 0 && p.pos < 32));
        assert.ok(s.properties.every(p => p.owner >= -1 && p.owner < count && p.level >= 0 && p.level <= 3));
      }
      assert.ok(s.gameOver, 'Game must finish without a blocked decision');
    }
  }
  for (const phase of ['roll', 'purchase', 'end', 'wheel', 'jail-choice', 'casino', 'rob', 'deal', 'exchange-response', 'exchange-pick', 'debt']) assert.ok(seen.has(phase), phase);
});


test('Turbo activates on landing, boosts movement, and expires at Start', () => {
  let s = act(at(10), 'roll');
  assert.equal(s.players[0].turbo, true);
  s.phase = 'roll'; s.pending = null; s.players[0].pos = 29;
  s = act(s, 'roll');
  assert.equal(s.animation.roll, 1);
  assert.equal(s.animation.steps, 4);
  assert.equal(s.players[0].pos, 1);
  assert.equal(s.players[0].turbo, false);
});
test('Immunity cancels exactly three mixed penalties, persists across Start and refreshes on landing', () => {
  let s=act(at(3),'roll');assert.equal(s.players[0].immunity,3);
  const move=(pos,r=0)=>{s.players[0].pos=pos;s.phase='roll';s.pending=null;s.current=0;s.goal=100000;s=act(s,'roll',{},r);return s};
  move(31);assert.equal(s.players[0].immunity,3);
  s.properties[5].owner=1;s.properties[6].owner=1;const cash=s.players[0].cash,loot=s.loot;
  move(4);assert.equal(s.players[0].immunity,2);assert.equal(s.players[0].cash,cash);
  move(5);assert.equal(s.players[0].immunity,1);assert.equal(s.players[0].cash,cash);
  move(21);assert.equal(s.players[0].immunity,0);assert.equal(s.players[0].cash,cash);assert.equal(s.loot,loot);
  move(21);assert.equal(s.players[0].cash,cash-100);assert.equal(s.loot,loot+100);
  move(3);assert.equal(s.players[0].immunity,3);
});
test('Chance loss, GAV and wheel draw each consume one shield, rewards do not',()=>{
 const setup=(pos)=>{const s=at(pos);s.players[0].immunity=3;return s};
 const randomTape=(first,second)=>{const tape=[first,second];return ()=>tape.shift()??0};
 for(const [draw,remain,cash] of [[0,2,1500],[.99,3,1700]]){
  const n=reduceGame(setup(12),'aGuest',{type:'roll',id:'chance-'+draw},randomTape(0,draw));assert.equal(n.players[0].immunity,remain);assert.equal(n.players[0].cash,cash);
 }
 let s=act(setup(15),'roll');assert.equal(s.players[0].jail,0);assert.equal(s.players[0].immunity,2);
 for(const [prize,remain] of [[0,3],[3,2],[5,2]]){
  s=setup(2);s.phase='wheel';s.pending={type:'wheel',actor:0};s=act(s,'wheel',{},(prize+.1)/6);
  assert.equal(s.players[0].immunity,remain);assert.equal(s.players[0].jail,0);
 }
});
test('Immunity does not prevent the penalty for a failed robbery', () => {
  const s = at(24, 'rob'); s.pending = { type: 'rob', actor: 0 };
  s.players[0].immunity = 3;
  const fail = act(s, 'rob-cash', { target: 1 }, .99);
  assert.equal(fail.players[0].jail, 1);
  assert.equal(fail.players[0].pos, 16);
  assert.equal(fail.players[0].cash, 1350);
  assert.equal(fail.players[1].cash, 1650);
});
test('Immunity does not prevent the two-property failed robbery penalty', () => {
  const s = at(24, 'rob'); s.pending = { type: 'rob', actor: 0 };
  s.players[0].immunity = true;
  s.properties[1].owner = 0; s.properties[3].owner = 0; s.properties[5].owner = 1;
  const fail = act(s, 'rob-property', { cell: 5 }, .99);
  assert.equal(fail.players[0].jail, 2);
  assert.equal(fail.pending.remaining, 2);
});

const ownFamily=(s,ids,owner=0)=>{s.goal=100000;ids.forEach(i=>s.properties[i].owner=owner);return s;};
test('Catalogne doubles positive Chance and wheel prizes, not losses',()=>{
  let s=ownFamily(at(12),[1,3]);let seq=[0,.8];let n=reduceGame(s,'aGuest',{type:'roll',id:'cat'},()=>seq.shift());assert.equal(n.players[0].cash,1900);
  seq=[0,0];n=reduceGame(s,'aGuest',{type:'roll',id:'cat-negative'},()=>seq.shift());assert.equal(n.players[0].cash,1350);
  s.phase='wheel';s.pending={type:'wheel',actor:0};assert.equal(act(s,'wheel').players[0].cash,1600);
});
test('Paris adds 100 to both Start rewards; Swiss offers deposit on crossing and resumes landing',()=>{
  let s=ownFamily(at(31),[5,6,7,12,19]);let n=act(s,'roll',{},.2);assert.equal(n.players[0].cash,1800);assert.equal(n.players[0].pos,1);assert.equal(n.pending.kind,'third-pillar');
  n=act(n,'pillar-deposit',{amount:200});assert.equal(n.phase,'purchase');assert.equal(n.players[0].cash,1600);assert.equal(n.players[0].thirdPillar.remaining,3);
  assert.equal(act(s,'roll').players[0].cash,2000);
  n=act(act(s,'roll',{},.2),'pass');assert.equal(n.phase,'purchase');
});
test('London discount is 40% on improvements, nominal wealth unchanged',()=>{
  let s=ownFamily(fresh(),[9,10,1,3]);let n=act(s,'upgrade',{cell:1});assert.equal(n.players[0].cash,1464);assert.equal(n.properties[1].level,1);
});
test('Egypt earns extra 25% of any recovered jackpot without reducing other player payout',()=>{
 let s=ownFamily(at(7),[14,15],1);s.loot=400;let n=act(s,'roll');assert.equal(n.players[0].cash,1900);assert.equal(n.players[1].cash,1600);assert.equal(n.loot,0);
 s=ownFamily(at(7),[14,15]);s.loot=400;n=act(s,'roll');assert.equal(n.players[0].cash,2000);
});
test('Japanese reroll is optional, definitive, and resets at next Start',()=>{
 let s=ownFamily(at(0),[17,18]);let n=act(s,'roll');assert.equal(n.phase,'reroll');assert.equal(n.players[0].pos,0);
 n=act(n,'reroll',{},.2);assert.equal(n.roll,2);assert.equal(n.players[0].pos,2);assert.equal(n.players[0].rerollUsed,true);
 n.phase='roll';n.pending=null;n.players[0].pos=31;n=act(n,'roll');assert.equal(n.players[0].rerollUsed,false);assert.equal(n.phase,'end');
});
test('Istanbul sale at 150% including improvements; loss of family disables bonus',()=>{
 let s=ownFamily(fresh(),[21,23,1]);s.properties[1].level=1;
 let n=act(s,'sell',{cell:1});assert.equal(n.players[0].cash,1770);
 n=act(n,'sell',{cell:21});assert.equal(n.players[0].cash,2325);
 n=act(n,'sell',{cell:23});assert.equal(n.players[0].cash,2595);
});
test('New York success thresholds and Athens rent reduction',()=>{
 let s=ownFamily(at(24,'rob'),[25,26,27]);s.pending={type:'rob',actor:0};s.properties[5].owner=1;
 assert.equal(act(s,'rob-cash',{target:1},.54).players[0].cash,1900);
 assert.equal(act(s,'rob-cash',{target:1},.55).players[0].jail,1);
 assert.equal(act(s,'rob-property',{cell:5},.49).properties[5].owner,0);
 assert.equal(act(s,'rob-property',{cell:5},.5).players[0].jail,2);
 s=ownFamily(at(4),[29,30]);s.properties[5].owner=1;let n=act(s,'roll');assert.equal(n.players[0].cash,1485);assert.equal(n.players[1].cash,1515);
});

test('Swiss plans pay exactly ×2 after two laps or ×3 after three, with no early payout',()=>{
 for(const turns of [2,3]){
  let s=ownFamily(at(31),[12,19]);s=act(s,'roll');
  s=act(s,'pillar-deposit',{amount:100,turns});
  assert.deepEqual(s.players[0].thirdPillar,{amount:100,remaining:turns,multiplier:turns});
  assert.equal(s.players[0].cash,1800);
  for(let lap=1;lap<=turns;lap++){
   // Isolate each subsequent natural crossing; ordinary turns cannot mature the deposit.
   s.players[0].pos=31;s.phase='roll';s.pending=null;s.current=0;
   const before=s.players[0].cash;s=act(s,'roll');
   assert.equal(s.players[0].cash,before+400+(lap===turns?100*turns:0));
   if(lap<turns)assert.equal(s.players[0].thirdPillar.remaining,turns-lap);
   else {assert.equal(s.players[0].thirdPillar,null);assert.equal(s.pending.kind,'third-pillar');s=act(s,'pass');assert.equal(s.players[0].thirdPillar,null)}
  }
 }
});
test('Swiss passing or invalid plan leaves funds intact; legacy deposits retain original promise',()=>{
 const s=act(ownFamily(at(31),[12,19]),'roll');
 for(const turns of [1,4,0,null,'2'])assert.throws(()=>act(s,'pillar-deposit',{amount:100,turns}),/placement/);
 assert.equal(act(s,'pass').players[0].cash,s.players[0].cash);
 assert.equal(act(s,'pass').players[0].thirdPillar,null);
 let n=act(s,'pillar-deposit',{amount:100});assert.equal(n.players[0].thirdPillar.multiplier,2);
 n.players[0].thirdPillar={amount:100,remaining:1};n.players[0].pos=31;n.phase='roll';n.pending=null;
 const before=n.players[0].cash;n=act(n,'roll');assert.equal(n.players[0].cash,before+600);
});

test('Swiss principal is part of wealth; only earned profit is added at maturity',()=>{
 for(const turns of [2,3]){
  let s=act(ownFamily(at(31),[12,19]),'roll');const before=wealth(s,0);
  s=act(s,'pillar-deposit',{amount:200,turns});assert.equal(wealth(s,0),before);
  for(let lap=1;lap<=turns;lap++){
   s.players[0].pos=31;s.phase='roll';s.pending=null;s.current=0;
   const prior=wealth(s,0);s=act(s,'roll');
   assert.equal(wealth(s,0),prior+400+(lap===turns?200*(turns-1):0));
  }
 }
});
test('Legacy boolean shields and old GAV countdown migrate to new rules',()=>{
 const s=fresh();s.players[0].immunity=true;s.players[0].jail=3;s.phase='jail-choice';s.pending={actor:0,type:'jail-choice',bail:300,resume:'end'};
 const n=normalizeGame(s,room);assert.equal(n.players[0].immunity,3);assert.equal(n.players[0].jail,2);assert.equal(n.pending.bail,200);
});

test('Athens monuments cost €600, charge €150 incomplete or €340 complete, and retain the defensive bonus',()=>{
 for(const i of [29,30]){
  const n=act(at(i-1),'roll');assert.equal(n.pending.cell,i);
  const bought=act(n,'buy');assert.equal(bought.players[0].cash,900);assert.equal(bought.properties[i].owner,0);
  const s=at(i-1);s.properties[i].owner=1;
  let next=act(s,'roll');assert.equal(next.players[0].cash,1350);assert.equal(next.players[1].cash,1650);
  s.properties[29].owner=1;s.properties[30].owner=1;
  next=act(s,'roll');assert.equal(next.players[0].cash,1160);assert.equal(next.players[1].cash,1840);
  s.properties[i].level=1;
  next=act(s,'roll');assert.equal(next.players[0].cash,820);assert.equal(next.players[1].cash,2180);
 }
});

test('New York base rents follow board order: 100, 110, 120; complete family keeps its multiplier',()=>{
 for(const [i,base,full] of [[25,100,230],[26,110,250],[27,120,270]]){
  const s=at(i-1);s.properties[i].owner=1;
  let next=act(s,'roll');assert.equal(next.players[0].cash,1500-base);assert.equal(next.players[1].cash,1500+base);
  for(const id of [25,26,27])s.properties[id].owner=1;
  next=act(s,'roll');assert.equal(next.players[0].cash,1500-full);assert.equal(next.players[1].cash,1500+full);
 }
});


test('Japan reroll survives legacy Firestore phase validation and reconnect without changing the saved die',()=>{
  const s=ownFamily(at(0),[17,18]);
  const decision=act(s,'roll',{},0.7);
  const wire=gameForFirestore(decision);
  assert.equal(wire.phase,'roll');
  assert.equal(wire.pending.type,wire.phase);
  assert.equal(wire.pending.actor,s.current);
  assert.equal(wire.lastActionId,decision.lastActionId);
  assert.equal(wire.roll,decision.roll);
  const resumed=normalizeGame(JSON.parse(JSON.stringify(wire)),room);
  assert.deepEqual(resumed,decision);
  assert.throws(()=>act(resumed,'roll'),/ne correspond plus/);
  assert.throws(()=>act(resumed,'reroll',{},0,'zHost'),/attente/);
  assert.equal(act(resumed,'keep-roll').roll,decision.roll);
  assert.equal(act(resumed,'reroll',{},0.2).players[0].rerollUsed,true);
});
