import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {board} from '../online-board.js';
import {createGame,normalizeGame,reduceGame} from '../online-engine.js';
import {currentRoom,ROOM_GENERATION_START,ROOM_STORAGE_KEY,clearOldRoomCache} from '../room-generation.js';
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('Both game surfaces share the game theme and the menu artwork symbols',()=>{
 const files=['index.html','online-game.html'].map(read);
 const symbol=html=>html.match(/function boardSymbol\(type\)\{[\s\S]+?\n\}/)?.[0];
 assert.equal(symbol(files[0]),symbol(files[1]));
 for(const html of files){
  assert.match(html,/game-theme\.css\?v=/);
  assert.match(html,/class="logo game-wordmark">BROKE!/);
  assert.match(html,/\['Taxe','tax'\],\['Mosquée bleue','ist',620\]/);
  assert.match(html,/\$\{!prop\(c\)\?boardSymbol\(c.type\)/);
 }
 assert.equal(board[22].type,'tax');assert.equal(board[23].name,'Mosquée bleue');
 assert.equal(board[23].price,450);
});
const room={host:'a',players:{a:{name:'A'},b:{name:'B'}}};
test('Tax and Mosque keep their actions and amounts at their new positions',()=>{
 let s=createGame(room);s.players[0].pos=21;
 let n=reduceGame(s,'a',{type:'roll',id:'a'},()=>0);
 assert.equal(n.loot,100);assert.equal(n.players[0].cash,1400);
 s.players[0].pos=22;n=reduceGame(s,'a',{type:'roll',id:'b'},()=>0);
 assert.equal(n.pending.cell,23);assert.equal(n.phase,'purchase');
 n=reduceGame(n,'a',{type:'buy',id:'c'});assert.equal(n.properties[23].owner,0);assert.equal(n.players[0].cash,1050);
});
test('Old board snapshots migrate the Mosque ownership and pending cell once',()=>{
 const s=createGame(room);delete s.boardLayout;s.properties[22]={owner:1,level:2};s.players[1].pos=22;s.pending={type:'offer-response',cell:22};
 const n=normalizeGame(s,room);assert.equal(n.properties[23].owner,1);assert.equal(n.properties[23].level,2);
 assert.equal(n.properties[22].owner,-1);assert.equal(n.players[1].pos,23);assert.equal(n.pending.cell,23);assert.deepEqual(normalizeGame(n,room),n);
});
test('Old room timestamps are rejected and local room cache is generation-specific',()=>{
 assert.equal(currentRoom({createdAt:ROOM_GENERATION_START-1}),false);
 assert.equal(currentRoom({}),false);
 assert.equal(currentRoom({createdAt:ROOM_GENERATION_START}),true);
 assert.equal(currentRoom({createdAt:{toMillis:()=>ROOM_GENERATION_START}}),true);
 const removed=[];clearOldRoomCache({removeItem:key=>removed.push(key)});
 assert.deepEqual(removed,['brokeSalon']);assert.notEqual(ROOM_STORAGE_KEY,'brokeSalon');
 for(const f of ['salon.html','salon-v2.html','online.js'])assert.match(read(f),/currentRoom\(/);
});
