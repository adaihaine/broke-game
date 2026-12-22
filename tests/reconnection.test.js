import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const source = readFileSync(new URL('../salon.html', import.meta.url), 'utf8');
const handler = source.split('\n').find(line => line.startsWith('$("join").onclick='));
async function join(status, members, uid) {
  const elements = { join:{}, 'join-code':{value:'NS85MT'} };
  const writes=[], opened=[], errors=[];
  runInNewContext(handler, {
    $:id=>elements[id], uid, db:{}, validName:()=>'Oui-oui',
    roomRef:id=>id, currentRoom:()=>true,
    runTransaction:async (_, f)=>f({get:async()=>({exists:()=>true,data:()=>({status,players:members})}),update:(...args)=>writes.push(args)}),
    observe:id=>opened.push(id), showError:e=>errors.push(e.message)
  });
  await elements.join.onclick();
  return {writes,opened,errors};
}
test('Existing authenticated player can rejoin a live room without mutating its state', async()=>{
  const result=await join('playing',{original:{name:'Oui-oui',ready:true}},'original');
  assert.deepEqual(result,{writes:[],opened:['NS85MT'],errors:[]});
});
test('Unknown account cannot enter or take over an active room', async()=>{
  const result=await join('playing',{original:{name:'Oui-oui',ready:true}},'unknown');
  assert.equal(result.writes.length,0);assert.equal(result.opened.length,0);
  assert.match(result.errors[0],/Seuls les joueurs inscrits/);
});
test('Fresh participant can join a waiting room', async()=>{
  const result=await join('waiting',{original:{name:'Oui-oui',ready:true}},'new');
  assert.equal(result.writes.length,1);assert.deepEqual(result.opened,['NS85MT']);assert.equal(result.errors.length,0);
});
