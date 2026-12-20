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
