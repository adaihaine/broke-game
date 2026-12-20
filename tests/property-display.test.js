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
test('Local Grand bazar grants 150% of value including improvements only while Istanbul is complete',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const fn=html.match(/const saleValue=\(c,debt=false\)=>[^;]+;/)?.[0];
 assert.ok(fn);assert.match(html,/Grand bazar : revente à la banque à 150 %/);
 let complete=true;
 const ctx=vm.createContext({hasFamily:(owner,type)=>owner===0&&type==='ist'&&complete,baseUpgradeCost:c=>220,round10:n=>Math.round(n/10)*10});
 vm.runInContext(fn+'this.saleValue=saleValue;',ctx);
 const c={owner:0,price:430,level:1};
 assert.equal(ctx.saleValue(c),975);assert.equal(ctx.saleValue(c,true),975);
 complete=false;assert.equal(ctx.saleValue(c),450);assert.equal(ctx.saleValue(c,true),300);
});

test('15 other properties retain their rents; Athens and New York have explicit base rents',()=>{
 const old=[0,140,0,160,0,260,240,270,0,300,320,0,340,0,380,400,0,380,400,360,0,430,0,450,0,470,490,500,0,580,610,0];
 const high=new Set(['jap','ist','ny','ath']);
 const round10=n=>Math.round(n/10)*10;
 const expectedPrice=old.map((n,i)=>[29,30].includes(i)?600:Math.round(n*85/1000)*10);
 assert.deepEqual(board.map(c=>c.price),expectedPrice);
 assert.deepEqual(board.map(c=>c.rentBase),old);
 const expectedRent=(i,full,level)=>round10(([25,26,27,29,30].includes(i)?({25:100,26:110,27:120,29:150,30:150})[i]*(full?2.25:1):old[i]*(high.has(board[i].type)?(full?.36:.16):(full?.3:.12)))*(1+level));
 for(const file of ['index.html','online-game.html']){
  const html=fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const a=html.indexOf('const rebalancedFamilies'),b=html.indexOf('\n',html.indexOf('].map((a,i)=>',a));
  const rentFn=html.match(/const rentFor=c=>[^;]+;/)[0];
  const ctx=vm.createContext({round10,complete:()=>false});
  vm.runInContext(html.slice(a,b)+'\n'+rentFn+'\nthis.board=cells;this.rentFor=rentFor;',ctx);
  assert.deepEqual(Array.from(ctx.board,c=>c.price),expectedPrice);
  assert.deepEqual(Array.from(ctx.board,c=>c.rentBase),old);
  for(const full of [false,true])for(let i=0;i<32;i++)if(old[i]){
   ctx.complete=()=>full;
   const state={properties:board.map((c,j)=>({owner:j===i||full&&c.type===board[i].type?0:-1,level:0}))};
   for(let level=0;level<=3;level++){
    assert.equal(rent(state,i,level),expectedRent(i,full,level),board[i].name);
    assert.equal(ctx.rentFor({...ctx.board[i],level}),expectedRent(i,full,level),file+' '+board[i].name);
   }
  }
 }
});
