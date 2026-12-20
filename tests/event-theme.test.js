import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createGame,reduceGame} from '../online-engine.js';
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('Both game modes share themed popups and compact cards without altering button names',()=>{
 const context=vm.createContext({});vm.runInContext(read('event-theme.js'),context);
 for(const [title,expected] of [['🤝 Deal','deal'],['💶 Offre de rachat','deal'],['🔁 Échange','deal'],['Contre-offre','deal'],['🥷 Choisir un braquage','rob'],['Céder 2 propriété(s) à A','rob'],['🚔 Garde à vue','jail'],['🎰 Casino','casino'],['🎡 Résultat','wheel'],['⚡ Turbo','turbo'],['🛡️ Immunité','immunity'],['Big Ben','']])assert.equal(context.eventThemeFor(title),expected);
 for(const f of ['index.html','online-game.html']){let s=read(f);assert.match(s,/event-theme\.css/);assert.match(s,/event-theme\.js/);assert.match(s,/themeEventModal\(\$\('modal'\),title\)/);}
 const s=read('online.js');assert.match(s,/window\.themeEventModal\(el,title\)/);assert.match(s,/window\.showCaseFeedback\(f\.type,f\.amount,f\.caption\)/);
 assert.match(read('event-theme.css'),/aspect-ratio:auto!important;height:82px/);
});
const room={host:'a',players:{a:{name:'A'},b:{name:'B'}},goal:5000};
function land(pos,random=[0],configure=()=>{}){const s=createGame(room);s.players[0].pos=pos;configure(s);let i=0;return reduceGame(s,'a',{type:'roll',id:'test'},()=>random[i++]??0);}
test('Tax feedback reflects real cash loss and immunity',()=>{
 const s=land(21);assert.equal(s.players[0].cash,1400);assert.equal(s.lastAction.caseFeedback.amount,-100);
 const t=land(21,[0],s=>s.players[0].immunity=true);assert.equal(t.players[0].cash,1500);assert.equal(t.lastAction.caseFeedback.amount,0);
});
test('Chance feedback reflects positive, negative and protected draws',()=>{
 for(const r of [0,.99]){const n=land(12,[0,r]);assert.equal(n.lastAction.caseFeedback.type,'chance');assert.equal(n.lastAction.caseFeedback.amount,n.players[0].cash-1500);}
 const n=land(12,[0,0],s=>s.players[0].immunity=true);assert.equal(n.lastAction.caseFeedback.amount,0);
});
test('Jackpot and start feedback reflect credited cash including bonuses',()=>{
 const s=land(7,[0],s=>{s.loot=400;s.properties[14].owner=0;s.properties[15].owner=0;});
 assert.equal(s.lastAction.caseFeedback.amount,500);assert.equal(s.players[0].cash,2000);
 const t=land(31,[0]);assert.equal(t.lastAction.caseFeedback.amount,400);assert.equal(t.players[0].cash,1900);
});

test('Wheel markup and rotation use the same six prize sectors in both modes',()=>{
 const context=vm.createContext({});vm.runInContext(read('event-theme.js'),context);
 const prizes=Array.from({length:6},(_,i)=>['★',String(i)]);
 const markup=context.brokeWheelMarkup(prizes);
 assert.equal((markup.match(/data-prize=/g)||[]).length,6);
 for(let i=0;i<6;i++){
  const disc={parentElement:{classList:{add(){}}},style:{}};
  context.spinBrokeWheel(disc,i);
  assert.equal(disc.style.transform,'rotate('+(1800-i*60)+'deg)');
  assert.match(markup,new RegExp('--angle:'+i*60+'deg'));
 }
 for(const f of ['index.html','online-game.html','online.js']) assert.match(read(f),/brokeWheelMarkup/);
});
test('Decision button colors classify the meaning of the choice',()=>{
 const context=vm.createContext({});vm.runInContext(read('event-theme.js'),context);
 for(const [label,expected] of [['Acheter • 140 €','event-accept'],['💶 Payer 300 €','event-accept'],['Refuser','event-reject'],['Passer','event-reject'],['Retour','event-secondary']]){
  const classes=[];context.themeEventAction({classList:{add:c=>classes.push(c)}},label);
  assert.ok(classes.includes(expected));
 }
});
test('Each salon changes the hint according to the join state',()=>{
 for(const f of ['salon.html','salon-v2.html']){
  const s=read(f),start=s.indexOf('function setJoinMode(joining)'),end=s.indexOf('\n}',start)+2;
  const nodes={'join-area':{classList:{toggle:(name,hidden)=>{nodes.hidden=hidden}}},'join-toggle':{setAttribute:(name,value)=>{nodes.expanded=value}},'entry-hint':{}};
  const context=vm.createContext({$:id=>nodes[id]});vm.runInContext(s.slice(start,end),context);
  context.setJoinMode(true);assert.equal(nodes.hidden,false);assert.equal(nodes.expanded,'true');assert.match(nodes['entry-hint'].textContent,/Saisis le code privé/);
  context.setJoinMode(false);assert.equal(nodes.hidden,true);assert.equal(nodes.expanded,'false');assert.match(nodes['entry-hint'].textContent,/Crée un salon/);
 }
});

test('Wheel result can be skipped immediately or on the three-second deadline, never twice',()=>{
 for(const file of ['index.html','online-game.html']){
  const source=read(file), start=source.indexOf('let rewardTimeout=null;'),end=source.indexOf('function wheelOfFortune()',start);
  for(const manual of [true,false]){
   let callback,deadline,prizeCount=0,ms,closed=0;
   const modal={classList:{add(){},contains(){return true}},querySelector(){return {remove(){}}}};
   const holder={};
   const context=vm.createContext({$:id=>id==='modal'?modal:holder,clearTimeout(){},setTimeout(fn,t){deadline=fn;ms=t;return 1},gameDelay(fn,t){deadline=fn;ms=t;return 1},close(){closed++},popup(title,body,items){assert.doesNotMatch(body,/Suite automatique/);assert.equal(items.length,1);assert.match(items[0][0],/Passer/);callback=items[0][1]}});
   vm.runInContext(read('event-theme.js'),context);vm.runInContext(source.slice(start,end),context);
   context.showWheelResult('Carte Chance',()=>prizeCount++);assert.equal(ms,3000);
   if(manual)callback();deadline();callback();assert.equal(prizeCount,1);
  }
 }
});
test('Local Swiss deposit options resume play, mature on the correct lap and preserve legacy rewards',()=>{
 for(const file of ['index.html','online-game.html']){
  const source=read(file),a=source.indexOf('function advanceThirdPillar('),b=source.indexOf('\nfunction land(',a);
  for(const choice of [0,1,2]){
   const player={cash:500,name:'Joueur'},players=[player];let options,resumed=0;
   const context=vm.createContext({players,current:0,active:()=>player,ownsSwissFamily:()=>true,$:()=>({value:'100'}),buttons(){},cashChange(i,v){players[i].cash+=v},addlog(){},say(){},money:String,finish(){resumed++},popup(title,body,items){options=items}});
   vm.runInContext(read('event-theme.js'),context);vm.runInContext(source.slice(a,b),context);
   context.thirdPillarPrompt();assert.equal(options.length,3);options[choice][1]();assert.equal(resumed,1);
   if(choice===2){assert.equal(player.cash,500);continue}
   const laps=choice===0?3:2;assert.equal(player.cash,400);
   for(let i=1;i<=laps;i++){context.advanceThirdPillar(0);assert.equal(player.cash,400+(i===laps?100*laps:0))}
   assert.equal(player.thirdPillar,null);context.advanceThirdPillar(0);assert.equal(player.cash,400+100*laps);
  }
 }
});

test('Both local game paths consume exactly three shield charges and leave the fourth penalty payable',()=>{
 for(const file of ['index.html','online-game.html']){
  const source=read(file),a=source.indexOf('function immunityCharges('),b=source.indexOf('function purchaseCardMarkup',a);
  let popupOptions,draw=0;const p={cash:1000,immunity:0,jail:0,name:'Joueur'},other={cash:1000,name:'Bot'};
  const property={type:'par',owner:1,price:200},players=[p,other],cells=[property];
  const ctx=vm.createContext({active:()=>p,prop:c=>!!c.price,current:0,cells,players,loot:0,
   say(){},finish(){},render(){},showImmunityBoost(){},showCaseFeedback(){},hasFamily:()=>false,ownsSwissFamily:()=>false,rentFor:()=>30,money:String,unlockAudio(){},soundRent(){},soundFailure(){},addlog(){},chanceGain:x=>x,Math:{max:Math.max,floor:Math.floor,random:()=>draw,round:Math.round},cashChange(i,amount){players[i].cash+=amount},charge(p,n,to){p.cash-=n;if(to!==undefined)players[to].cash+=n;return false},
   popup(title,body,items){popupOptions=items}});
  vm.runInContext(source.slice(a,b),ctx);
  ctx.land({type:'immunity'});assert.equal(p.immunity,3);
  ctx.land({type:'start'});assert.equal(p.immunity,3);
  draw=.99;ctx.land({type:'chance'});assert.equal(p.immunity,3);assert.equal(p.cash,1200);
  ctx.land(property);assert.equal(p.immunity,2);assert.equal(other.cash,1000);
  draw=0;ctx.land({type:'chance'});assert.equal(p.immunity,1);
  ctx.land({type:'tax'});assert.equal(p.immunity,0);assert.equal(ctx.loot,0);assert.equal(p.cash,1200);
  ctx.land({type:'tax'});assert.equal(p.cash,1100);assert.equal(ctx.loot,100);
  ctx.land({type:'jail'});assert.equal(p.jail,2);assert.match(popupOptions[0][0],/200 €/);
  popupOptions[0][1]();assert.equal(p.jail,0);assert.equal(p.cash,900);
  ctx.land({type:'immunity'});ctx.land({type:'jail'});assert.equal(p.jail,0);assert.equal(p.immunity,2);
  assert.match(source,/const wealth=i=>players\[i\]\.cash\+estate\(i\)\+\(players\[i\]\.thirdPillar\?\.amount\?\?0\)/);
  assert.doesNotMatch(source,/p\.turbo=false;p\.immunity=/);
 }
 for(const file of ['index.html','online-game.html','salon.html','salon-v2.html'])assert.match(read(file),/<option value="3000" selected>/);
});

test('Swiss family confirmation is separate and deposit buttons use aligned title and duration',()=>{
 const context=vm.createContext({});vm.runInContext(read('event-theme.js'),context);
 const markup=context.pillarDepositMarkup(900,'amount');
 assert.match(markup,/^<div class="pillar-family-note">Tu possèdes la famille suisse\.<\/div><p>À chaque passage/);
 assert.equal((markup.match(/Tu possèdes la famille suisse/g)||[]).length,1);
 for(const [label,title,duration] of [['Dépôt triplé · 3 tours','Dépôt triplé','3 tours'],['Dépôt doublé · 2 tours','Dépôt doublé','2 tours']]){
  const classes=[],attrs={},button={classList:{add:(...args)=>classes.push(...args)},setAttribute:(k,v)=>attrs[k]=v};
  context.themeEventAction(button,label);
  assert.deepEqual(classes,['event-accept','pillar-plan']);
  assert.equal(button.innerHTML,'<span class="pillar-plan-title">'+title+'</span><span class="pillar-plan-duration">'+duration+'</span>');
  assert.equal(attrs['aria-label'],title+', après '+duration+' complets');
 }
 for(const f of ['index.html','online-game.html','online.js']){
  const s=read(f);assert.match(s,/Dépôt triplé · 3 tours/);assert.match(s,/Dépôt doublé · 2 tours/);assert.doesNotMatch(s,/Déposer ×[23] ·/);
 }
 assert.match(read('index.html'),/b\.textContent\.includes\('Dépôt doublé'\)/);
 assert.match(read('event-theme.css'),/button\.pillar-plan\{[^}]*grid-template-rows:1fr auto/);
});
