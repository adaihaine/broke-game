/* Shared family guide, read-only board browser and post-game statistics. */
(function(){
'use strict';
let cfg,dialog,body,title,settingsButton,exitProvider;
const $=id=>document.getElementById(id);
const money=n=>Math.round(Number(n)||0).toLocaleString('fr-FR')+' €';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const flags={esp:'🇪🇸',par:'🇫🇷',lon:'🇬🇧',ch:'🇨🇭',egy:'🇪🇬',jap:'🇯🇵',ist:'🇹🇷',ny:'🇺🇸',ath:'🇬🇷'};
const specials={
 start:['🚀','À chaque passage : +200 €. Si tu tombes exactement sur Départ : +400 €. Les familles Paris et Suisse peuvent apporter un bonus supplémentaire.'],
 loot:['💰','Récupère la cagnotte alimentée par les taxes et certaines pertes. La famille Égypte offre un bonus sur le Butin.'],
 jail:['⛓️','Garde à vue : jusqu’à 2 tours. Caution de 200 €, puis 100 € selon le nombre de tours restants.'],
 turbo:['⚡','Ajoute +3 à chaque lancer jusqu’au prochain passage par Départ. Un 6 naturel permet toujours de rejouer.'],
 immunity:['🛡️','Annule les 3 prochains malus (loyer, taxe, perte de Chance ou placement en GAV). Ne protège ni des sanctions d’un braquage raté ni d’une mise volontaire au casino.'],
 chance:['🍀','Tirage d’un gain ou d’une perte : −150, −100, +100, +150 ou +200 €. La Catalogne double les gains positifs.'],
 tax:['🪙','Paie 100 € versés au Butin, sauf protection par Immunité.'],
 wheel:['🎡','Six résultats possibles : +50 €, téléportation, Chance, 2 tours de GAV, +100 €, −50 €.'],
 casino:['🎰','Tirage sur 37 cases : 18 rouges, 18 noires et 1 verte. Gain net : 1× la mise sur rouge/noir, 35× sur vert.'],
 rob:['🥷','Braquage d’argent : 35 % de réussite, jusqu’à 400 €. En cas d’échec : indemnité et 1 tour en GAV. Braquage de propriété : 33,3 % de réussite, au moins 2 propriétés nécessaires ; en cas d’échec, 2 propriétés cédées et 2 tours en GAV. New York améliore les probabilités.'],
 deal:['🤝','Négocie un rachat ou un échange de propriétés. Le prix minimum d’un rachat est 110 % du prix d’achat. Un échange conclu offre +100 € à chaque joueur.'],
 bonus:['💵','Prime de 150 €.']
};
function fresh(partial=false){return {received:0,spent:0,rentIn:0,rentOut:0,robWon:0,robLost:0,rents:{},partial};}
function stats(p){return p.matchStats ||= fresh(true);}
function cash(p,amount){const s=stats(p);if(amount>0)s.received+=amount;else s.spent-=amount;}
function rent(payer,owner,i,amount){stats(payer).rentOut+=amount;const s=stats(owner);s.rentIn+=amount;s.rents[i]=(s.rents[i]||0)+amount;}
function robbery(p,won){stats(p)[won?'robWon':'robLost']++;}
function makeButton(label,action,klass=''){const b=document.createElement('button');b.type='button';b.className='bx-button '+klass;b.textContent=label;b.onclick=action;return b;}
function ensure(){
 if(dialog)return;
 dialog=document.createElement('dialog');dialog.id='broke-extras-dialog';dialog.setAttribute('aria-labelledby','bx-title');dialog.className='bx-dialog';
 dialog.innerHTML='<header class="bx-header"><div><span class="bx-brand">BROKE!</span><h2 id="bx-title"></h2></div><button type="button" class="bx-close" aria-label="Fermer">×</button></header><main class="bx-body"></main>';
 document.body.appendChild(dialog);title=dialog.querySelector('h2');body=dialog.querySelector('main');
 dialog.querySelector('.bx-close').onclick=()=>dialog.close();
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
}
function open(label,html){ensure();title.textContent=label;body.innerHTML=html;body.scrollTop=0;if(!dialog.open)dialog.showModal();}
function row(label,value){return '<div class="bx-row"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';}
function buttonsBack(action){body.prepend(makeButton('← Retour',action,'bx-back'));}
function guide(back){
 const all=cfg.cells(),f=cfg.families(),rules=cfg.rules();
 open('Guide des familles','<div class="bx-guide">'+Object.keys(flags).map(type=>{
 const cells=all.filter(c=>c.type===type&&c.price);const name=f[type]?.[0]||type;
 return '<article class="bx-family" style="--family-color:'+esc(f[type]?.[1]||'#888')+'"><h3>'+flags[type]+' '+esc(name)+'</h3><div class="bx-rule">'+esc((rules[type]||'').replace(flags[type],'').trim())+'</div><div class="bx-family-members">'+cells.map(c=>'<button type="button" class="bx-member" data-inspect="'+c.i+'">'+esc(c.name)+'</button>').join('')+'</div></article>';
 }).join('')+'</div>');
 body.querySelectorAll('[data-inspect]').forEach(b=>b.onclick=()=>inspect(Number(b.dataset.inspect),()=>guide(back)));
 if(typeof back==='function')buttonsBack(back);
}
function explorer(back){
 const all=cfg.cells();
 open('Explorer le plateau','<p class="bx-muted">Consulte toutes les cases, sans interrompre le tour en cours.</p><div class="bx-board-list">'+all.map(c=>'<button type="button" class="bx-tile" data-inspect="'+c.i+'" style="--family-color:'+esc(cfg.families()[c.type]?.[1]||'#658071')+'"><span>'+esc(c.price?flags[c.type]||'🏛️':specials[c.type]?.[0]||'🎲')+'</span><span>'+esc(c.name)+'</span><small>'+esc(c.price?'Propriété':'Case spéciale')+'</small></button>').join('')+'</div>');
 body.querySelectorAll('[data-inspect]').forEach(b=>b.onclick=()=>inspect(Number(b.dataset.inspect),()=>explorer(back)));
 if(typeof back==='function')buttonsBack(back);
}
function inspect(i,back){
 const c=cfg.cells().find(c=>c.i===i);if(!c)return;
 if(c.price){
 const p=cfg.property(i),type=c.type;
 open(c.name,'<div class="bx-property" style="--family-color:'+esc(cfg.families()[type]?.[1]||'#888')+'"><h3>'+flags[type]+' '+esc(cfg.families()[type]?.[0])+'</h3>'+row('Propriétaire',p.owner)+row('Prix d’achat',money(c.price))+row('Loyer actuel',money(p.rent))+row('Niveau d’amélioration',p.level+' / 3')+row('Loyer si famille complète',money(p.fullRent))+row('Coût d’amélioration',money(p.upgrade))+row('Loyer au niveau suivant',p.level<3?money(p.nextRent):'Niveau maximal')+'<p class="bx-rule"><strong>'+esc(p.complete?'Bonus de famille actif':'Bonus de famille complète')+'</strong><br>'+esc((cfg.rules()[type]||'').replace(flags[type],'').trim())+'</p></div><p class="bx-muted">Consultation uniquement.</p>');
 }else {
 const spec=specials[c.type]||['🎲','Case spéciale du plateau.'];
 open(c.name,'<div class="bx-special"><span class="bx-icon">'+spec[0]+'</span><p>'+esc(spec[1])+'</p></div>');
 }
 if(back)buttonsBack(back);
}
function summary(winner,rows){
 const ordered=[...rows].sort((a,b)=>a.i===winner?-1:b.i===winner?1:Number(a.bankrupt)-Number(b.bankrupt)||b.fortune-a.fortune);
 const partial=ordered.some(p=>!p.stats||p.stats.partial);
 open('Bilan de la partie',(partial?'<p class="bx-muted">Partie commencée avant cette mise à jour : les compteurs d’activité disponibles peuvent être partiels.</p>':'')+'<div class="bx-ranking">'+ordered.map((p,rank)=>{
 const s=p.stats||fresh(true),top=Object.entries(s.rents||{}).sort((a,b)=>b[1]-a[1])[0];
 const topName=top?cfg.cells().find(c=>c.i===Number(top[0]))?.name:'';
 return '<article class="bx-rank '+(rank===0?'bx-winner':'')+'"><div class="bx-rank-head"><div><span class="bx-rank-number">'+(rank===0?'🏆':rank+1)+'</span><h3>'+esc(p.name)+'</h3><small>'+esc(p.bankrupt?'Éliminé':rank===0?'Vainqueur':'En jeu à la fin')+'</small></div><strong>'+money(p.fortune)+'</strong></div><div class="bx-stat-grid">'+row('Liquidités',money(p.cash))+row('Patrimoine',money(p.estate))+(p.investment?row('Placements en cours',money(p.investment)):'')+row('Monuments possédés',p.properties)+row('Familles complètes',p.families)+row('Argent encaissé',p.stats?money(s.received):'—')+row('Argent déboursé',p.stats?money(s.spent):'—')+row('Loyers encaissés',p.stats?money(s.rentIn):'—')+row('Loyers payés',p.stats?money(s.rentOut):'—')+row('Braquages réussis',p.stats?s.robWon:'—')+row('Braquages ratés',p.stats?s.robLost:'—')+'</div>'+(top?'<div class="bx-best">🏛 Meilleur revenu locatif : <b>'+esc(topName)+' · '+money(top[1])+'</b></div>':'')+'</article>';
 }).join('')+'</div><p class="bx-muted">Les entrées et sorties comprennent les mouvements d’argent, hors capital de départ. Le revenu locatif est brut, avant les coûts d’achat et d’amélioration.</p>');
}
function victory(overlay,winner,getRows){
 if(overlay.querySelector('.bx-summary-button'))return;
 const b=makeButton('📊 Voir les statistiques',()=>summary(winner,getRows()),'bx-summary-button');
 overlay.querySelector('#victory-restart').before(b);
 setTimeout(()=>{if(overlay.isConnected&&!dialog?.open)summary(winner,getRows());},1700);
}
function settings(){
 open('Réglages','<div class="bx-settings-list"></div>');
 const list=body.querySelector('.bx-settings-list');
 function option(label,detail,action,options={}){
   const b=makeButton(label,action,'bx-setting'+(options.danger?' bx-danger':''));
   b.innerHTML='<span class="bx-setting-text"><strong>'+esc(label)+'</strong>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</span><span class="bx-setting-indicator">'+esc(options.indicator||'›')+'</span>';
   if(options.pressed!==undefined)b.setAttribute('aria-pressed',String(options.pressed));
   if(options.disabled)b.disabled=true;
   list.append(b);
 }
 option('🌍 Guide des familles','Monuments et bonus',()=>guide(settings));
 option('◉ Explorer le plateau','Consulter les 32 cases',()=>explorer(settings));
 const enabled=window.BrokeAudio.enabled;
 option('🔊 Son','Effets sonores du jeu',()=>{$('sound-toggle').click();settings();},{indicator:enabled?'ON':'OFF',pressed:enabled});
 const exits=exitProvider?exitProvider():(!$('game').classList.contains('hidden')?[{label:'Quitter la partie',detail:'Revenir au menu principal',action:()=>$('restart').click(),danger:true}]:[]);
 if(exits.length){const line=document.createElement('div');line.className='bx-settings-separator';list.append(line);}
 exits.forEach(item=>option(item.label,item.detail,()=>{dialog.close();item.action();},item));
}
function init(options){
 cfg=options;
 const board=$('board');
 settingsButton=$('settings-toggle');settingsButton.onclick=settings;
 board.addEventListener('click',e=>{const cell=e.target.closest('[data-cell-index]');if(!cell)return;const c=cfg.cells().find(x=>x.i===Number(cell.dataset.cellIndex));if(!c?.price){e.stopImmediatePropagation();inspect(Number(cell.dataset.cellIndex));}},true);
 board.addEventListener('keydown',e=>{if(!['Enter',' '].includes(e.key))return;const cell=e.target.closest('[data-cell-index]');if(!cell)return;const c=cfg.cells().find(x=>x.i===Number(cell.dataset.cellIndex));if(!c?.price){e.preventDefault();e.stopImmediatePropagation();inspect(Number(cell.dataset.cellIndex));}},true);
}
function watching(value){if(settingsButton)settingsButton.classList.toggle('bx-watching',!!value);}
function setExitOptions(provider){exitProvider=provider;}
window.BrokeExtras={init,guide,explorer,inspect,victory,summary,watching,setExitOptions,fresh,cash,rent,robbery};
})();
