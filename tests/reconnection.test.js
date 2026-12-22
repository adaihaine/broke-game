import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { recoveryPatch } from '../room-recovery.js';
import { createGame, reduceGame, actor, normalizeGame } from '../online-engine.js';
const source = readFileSync(new URL('../salon.html', import.meta.url), 'utf8');
const handler = source.split('\n').find(line => line.startsWith('$("join").onclick='));
const initial=()=>{const r={host:'a',players:{a:{name:'Oui-oui',ready:true},z:{name:'AdLaurent',ready:true}},status:'playing',goal:5000,duration:0,gameRevision:5};r.gameState=createGame(r);r.gameState.players[0].cash=420;r.gameState.properties[17].owner=0;r.gameState.properties[18].owner=0;return r};
async function join(room, uid, name='Oui-oui') {
  const elements = { join:{}, 'join-code':{value:'NS85MT'} };
  const writes=[], opened=[], errors=[];
  runInNewContext(handler, {
    $:id=>elements[id], uid, db:{}, validName:()=>name, recoveryPatch,
    roomRef:id=>id, currentRoom:()=>true,
    runTransaction:async (_, f)=>f({get:async()=>({exists:()=>true,data:()=>room}),update:(...args)=>writes.push(args)}),
    observe:id=>opened.push(id), showError:e=>errors.push(e.message)
  });
  await elements.join.onclick();
  return {writes,opened,errors};
}
test('Existing authenticated player resumes without modifying the room', async()=>{
  const result=await join(initial(),'a');
  assert.deepEqual(result,{writes:[],opened:['NS85MT'],errors:[]});
});
test('Both players can recover with exact nicknames even if both anonymous identities are lost', async()=>{
  let r=initial(), original=r.gameState;
  const first=await join(r,'zz');
  assert.equal(first.writes.length,1);assert.deepEqual(first.opened,['NS85MT']);assert.equal(first.errors.length,0);
  r={...r,...first.writes[0][1]};assert.equal(r.host,'zz');
  const second=await join(r,'aa','AdLaurent');
  assert.equal(second.writes.length,1);assert.deepEqual(second.opened,['NS85MT']);assert.equal(second.errors.length,0);
  r={...r,...second.writes[0][1]};
  assert.deepEqual(r.gameState,{...original,playerIds:['zz','aa']});
  assert.equal(r.gameRevision,7);assert.equal(r.host,'zz');assert.deepEqual(Object.keys(r.players).sort(),['aa','zz']);
  const s=normalizeGame(r.gameState,r);
  assert.equal(actor(s),0);assert.throws(()=>reduceGame(s,'a',{type:'roll',id:'old'}),/ne fais pas partie/);
  const next=reduceGame(s,'zz',{type:'roll',id:'new'},()=>0);
  assert.equal(next.phase,'reroll');
});
test('Unknown nickname cannot take a slot', async()=>{
  const result=await join(initial(),'unknown','Intrus');
  assert.equal(result.writes.length,0);assert.equal(result.opened.length,0);
  assert.match(result.errors[0],/Aucun joueur actif/);
});
test('Bankrupt or ambiguous nickname cannot reclaim a slot',()=>{
  let r=initial();r.gameState.players[0].bankrupt=true;assert.throws(()=>recoveryPatch(r,'new','Oui-oui'),/Aucun joueur actif/);
  r=initial();r.players.z.name='Oui-oui';assert.throws(()=>recoveryPatch(r,'new','Oui-oui'),/Plusieurs joueurs/);
});
test('Fresh participant can join a waiting room, duplicate nickname is refused', async()=>{
  const room={status:'waiting',players:{a:{name:'Oui-oui',ready:true}}};
  const result=await join(room,'new','Nouveau');
  assert.equal(result.writes.length,1);assert.deepEqual(result.opened,['NS85MT']);assert.equal(result.errors.length,0);
  const duplicate=await join(room,'new','Oui-oui');assert.equal(duplicate.writes.length,0);assert.match(duplicate.errors[0],/déjà utilisé/);
});
