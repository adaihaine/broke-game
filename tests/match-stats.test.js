import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,reduceGame,normalizeGame,actor} from '../online-engine.js';
const room={host:'a',players:{a:{name:'A'},b:{name:'B'}},goal:5000,duration:0};
let n=0;
const act=(s,type,payload={},r=0)=>reduceGame(s,s.playerIds[actor(s)],{id:'stat-'+n++,type,...payload},()=>r);
test('Activity statistics record rent by property and survive synchronization',()=>{
 let s=createGame(room);
 assert.equal(s.players[0].matchStats.received,0);
 s=act(s,'roll');s=act(s,'buy');s=act(s,'next');
 const before=s.players[1].cash;
 s=act(s,'roll');
 const rent=before-s.players[1].cash;
 assert.equal(s.players[0].matchStats.rentIn,rent);
 assert.equal(s.players[0].matchStats.rents[1],rent);
 assert.equal(s.players[1].matchStats.rentOut,rent);
 assert.equal(s.players[0].matchStats.received,rent);
 assert.equal(s.players[1].matchStats.spent,rent);
 assert.deepEqual(normalizeGame(JSON.parse(JSON.stringify(s)),room).players[0].matchStats,s.players[0].matchStats);
});
test('Robbery results and casino stake/payout are tracked once',()=>{
 let s=createGame(room);s.phase='rob';s.pending={type:'rob',actor:0};
 let a=act(s,'rob-cash',{target:1},.1);assert.equal(a.players[0].matchStats.robWon,1);assert.equal(a.players[0].matchStats.received,400);
 let b=act(s,'rob-cash',{target:1},.95);assert.equal(b.players[0].matchStats.robLost,1);
 s.phase='casino';s.pending={type:'casino',actor:0};
 let c=act(s,'bet',{color:'green',stake:10},0);assert.equal(c.players[0].matchStats.received,360);assert.equal(c.players[0].matchStats.spent,10);
});
test('Old rooms record only subsequent activity, flagged partial',()=>{
 let s=createGame(room);delete s.players[0].matchStats;s.players[0].pos=31;s=act(s,'roll');
 assert.equal(s.players[0].matchStats.partial,true);assert.equal(s.players[0].matchStats.received,400);
});
