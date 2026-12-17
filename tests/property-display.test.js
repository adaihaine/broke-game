import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {board} from '../online-board.js';
import {rent} from '../online-engine.js';
for(const file of ['index.html','online-game.html']){
 test(file+' shows purchase price before acquisition and real rent after acquisition, upgrades, family completion and sale',()=>{
  const html=fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const fn=html.match(/function boardPropertyAmount\(c\)\{.*?\} (?=const active)/)?.[0];
  assert.ok(fn);assert.ok(html.includes('${boardPropertyAmount(c)}'));
  const props=board.map(()=>({owner:-1,level:0}));
  const state={properties:props};
  const cells=board.map((c,i)=>({...c,...props[i],i}));
  const ctx=vm.createContext({money:n=>n+' €',rentFor:c=>rent(state,c.i)});
  vm.runInContext(fn,ctx);
  const c=cells[6],set=(owner,level=0)=>{Object.assign(c,{owner,level});Object.assign(props[c.i],{owner,level})};
  const markup=()=>ctx.boardPropertyAmount(c);
  assert.match(markup(),new RegExp('Prix d’achat : '+c.price+' €'));
  assert.doesNotMatch(markup(),/rent-price/);
  set(0);assert.match(markup(),new RegExp('Loyer : '+rent(state,c.i)+' €'));assert.match(markup(),/rent-price/);
  set(0,1);const upgraded=markup();assert.match(upgraded,new RegExp('Loyer : '+rent(state,c.i)+' €'));
  board.forEach((v,i)=>{if(v.type===c.type)props[i].owner=0});
  assert.notEqual(markup(),upgraded);assert.match(markup(),new RegExp('Loyer : '+rent(state,c.i)+' €'));
  set(-1);assert.match(markup(),new RegExp('Prix d’achat : '+c.price+' €'));assert.doesNotMatch(markup(),/rent-price/);
 });
}
