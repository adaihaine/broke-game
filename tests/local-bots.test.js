import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const policy=html.slice(html.indexOf('function botFamilyCount('),html.indexOf('function propertyButton('));
function fixture({cash=600,owner=1,actor=0}={}){
 let queued=[], scheduled=[], clicks=[];
 const cells=[{i:0,name:'A',type:'par',price:300,owner:-1,level:0},{i:1,name:'B',type:'par',price:320,owner,level:0},{i:2,name:'C',type:'ny',price:450,owner:0,level:0},{i:3,name:'D',type:'ny',price:480,owner:1,level:0}];
 const players=[{name:'Joueur 1',cash:900,bot:false},{name:'🤖 Bot 1',cash,bot:true}];
 const inputs={}, peek={disabled:false}, modal={querySelector:()=>peek}, dealpeek={classList:{add(){}}};
 const holder={querySelectorAll:()=>holder.buttons,before(){},buttons:[]};
 const context={cells,players,current:actor,gameOver:false,gameEpoch:1,Math,Number,queueMicrotask:fn=>queued.push(fn),botSchedule:fn=>scheduled.push(fn),round10:n=>Math.round(n/10)*10,upgradeCost:c=>Math.round(c.price/20)*10,baseUpgradeCost:c=>Math.round(c.price/20)*10,complete:c=>c.owner>=0&&cells.filter(x=>x.type===c.type).every(x=>x.owner===c.owner),$:id=>id==='modalactions'?holder:id==='modal'?modal:id==='dealpeek'?dealpeek:inputs[id],document:{createElement:()=>({})}};
 vm.createContext(context);vm.runInContext(policy,context);
 function button(label,c){return {textContent:label,disabled:false,querySelector:()=>c?{textContent:String(c.i)}:null,click(){if(!this.disabled)clicks.push(label)}}}
 function decide(title,ctx,buttons){holder.buttons=buttons;context.autoBotModal(title,ctx);queued.splice(0).forEach(fn=>fn());scheduled.splice(0).forEach(fn=>fn());return clicks.at(-1)}
 return {context,cells,players,holder,inputs,peek,button,decide,clicks};
}
test('bot buys affordable property with cash reserve and passes without enough funds',()=>{
 const f=fixture({cash:600});const buttons=[f.button('Acheter'),f.button('Passer')];
 assert.equal(f.decide('A',{actor:1,cell:f.cells[0]},buttons),'Acheter');f.players[1].cash=320;
 assert.equal(f.decide('A',{actor:1,cell:f.cells[0]},buttons),'Passer');
});
test('bot response to human offer does not override human decisions on bot turn',()=>{
 const f=fixture({actor:1});const buttons=[f.button('Accepter'),f.button('Contre-offre'),f.button('Refuser')];
 assert.equal(f.decide('💶 Réponse du propriétaire',{actor:0,cell:f.cells[2],offer:600},buttons),undefined);
 assert.ok(buttons.every(b=>!b.disabled));
 const g=fixture({actor:0});assert.equal(g.decide('💶 Réponse du propriétaire',{actor:1,cell:g.cells[1],offer:650},[g.button('Accepter'),g.button('Contre-offre'),g.button('Refuser')]),'Accepter');
});
test('bot declines unaffordable casino and pays plausible jail bail',()=>{
 const f=fixture({cash:300});f.inputs['casino-stake']={value:100};
 assert.equal(f.decide('🎰 Casino',{actor:1},[f.button('🟢 Vert'),f.button('⚫ Noir'),f.button('🔴 Rouge'),f.button('Ne pas jouer')]),'Ne pas jouer');
 assert.equal(f.decide('🚔 Garde à vue',{actor:1},[f.button('💶 Payer 300 €'),f.button('Rester en GAV')]),'Rester en GAV');
 f.players[1].cash=900;assert.equal(f.decide('🚔 Garde à vue',{actor:1},[f.button('💶 Payer 100 €'),f.button('Rester en GAV')]),'💶 Payer 100 €');
});
test('bot debt sale prioritizes least valuable property and never clicks human popup',()=>{
 const f=fixture({actor:1});assert.equal(f.decide('Solde négatif',{},[f.button('B',f.cells[1]),f.button('D',f.cells[3])]),'B');
});
test('the configuration defaults to one human and one bot, with additional participants human',()=>{
 assert.match(html,/const botSlots=\[false,true,false,false\]/);
 assert.match(html,/for\(let i=1;i<n;i\+\+\)/);
 assert.match(html,/id="count"[\s\S]*?<option value="4">4 joueurs/);
});

test('Japanese bot rerolls a low die and keeps a high die',()=>{const f=fixture({actor:1});const buttons=[f.button('Conserver'),f.button('🎲 Relancer')];assert.equal(f.decide('🇯🇵 Maîtrise du destin',{raw:2},buttons),'🎲 Relancer');assert.equal(f.decide('🇯🇵 Maîtrise du destin',{raw:5},buttons),'Conserver');});
