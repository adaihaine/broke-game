/* Shared visual layer: it never changes a decision, point total or turn timer. */
function eventThemeFor(title) {
  const clean = String(title).replace(/^[^\p{L}]+/u, '');
  if (/^(Deal$|Rachat|Offre de rachat|Réponse du propriétaire|Contre-offre|Décision de l’acheteur|Échange|Proposition|Offres reçues|Proposer une propriété contre|Choisir une offre d’échange)/i.test(clean)) return 'deal';
  if (/^(Braquage|Choisir un braquage|Céder \d+ propriété)/i.test(clean)) return 'rob';
  if (/^Garde à vue/i.test(clean)) return 'jail';
  if (/^Casino/i.test(clean)) return 'casino';
  if (/^(Roue de la chance|Résultat$)/i.test(clean) && /🎡/.test(title)) return 'wheel';
  if (/^Turbo/i.test(clean)) return 'turbo';
  if (/^Immunité/i.test(clean)) return 'immunity';
  if (/^Évasion fiscale/i.test(clean)) return 'pillar';
  return '';
}
function eventArt(type) {
  if(type==='pillar') return '🇨🇭';
  if(type==='chance') return '<span class="event-chance-card" aria-hidden="true"><span>♣</span></span>';
  if(type==='tax') return '<span class="event-tax-art" aria-hidden="true">'+boardSymbol('loot')+'<b>−</b></span>';
  return boardSymbol(type);
}
function themeEventModal(el,title) {
  const type=eventThemeFor(title);
  el.classList.toggle('event-modal',Boolean(type));
  if(!type){delete el.dataset.eventTheme;delete el.dataset.eventMenu;return;}
  el.dataset.eventTheme=type;
  if(/^(🤝 Deal|🥷 Choisir un braquage)$/.test(title))el.dataset.eventMenu='true';else delete el.dataset.eventMenu;
  const heading=el.querySelector('h2');if(!heading)return;
  const label=String(title).replace(/^[^\p{L}]+/u,'');
  const icon=document.createElement('span');icon.className='event-heading-icon';icon.innerHTML=eventArt(type);
  const copy=document.createElement('span');copy.textContent=label;
  heading.replaceChildren(icon,copy);
}
function themeEventAction(button,label) {
  if(!label)return;
  const clean=String(label).replace(/^[^\p{L}]+/u,'');
  const plan=/^Dépôt (triplé|doublé) · ([23]) tours$/.exec(clean);
  if(plan){
    button.classList.add('event-accept','pillar-plan');
    button.setAttribute('aria-label','Dépôt '+plan[1]+', après '+plan[2]+' tours complets');
    button.innerHTML='<span class="pillar-plan-title">Dépôt '+plan[1]+'</span><span class="pillar-plan-duration">'+plan[2]+' tours</span>';
    return;
  }
  if(/^(Refuser|Tout refuser|Annuler|Ne pas jouer|Rester en GAV|Passer(?: ce tour)?$)/i.test(clean))button.classList.add('event-reject');
  else if(/^(Acheter|Accepter|Confirmer|Déposer|Payer|Proposer|Améliorer)/i.test(clean))button.classList.add('event-accept');
  else if(/^(Retour|Fermer|Passer)/i.test(clean))button.classList.add('event-secondary');
  // Keep the original label intact for accessible names and automated players.
  if(/^(💶 Rachat de propriété|🔁 Échange de propriétés|💶 Braquage d’argent|🏛️ Braquage de propriété)/.test(label))button.classList.add('event-option');
}
function showCaseFeedback(type,amount,caption='') {
  const center=document.querySelector('#board .center');
  const labels={start:'Départ',loot:'Butin',tax:'Taxe',chance:'Chance',rob:'Braquage',jail:'Garde à vue'};
  if(!center||!labels[type])return;
  center.querySelectorAll('.case-feedback').forEach(el=>el.remove());
  const el=document.createElement('div');el.className='case-feedback';el.dataset.eventTheme=type;
  el.dataset.result=amount<0?'negative':amount>0?'positive':'neutral';
  el.setAttribute('role','status');
  el.innerHTML='<div class="case-feedback-icon">'+eventArt(type)+'</div><strong class="case-feedback-title"></strong><strong class="case-feedback-amount"></strong><span class="case-feedback-caption"></span>';
  el.querySelector('.case-feedback-title').textContent=labels[type];
  const value=el.querySelector('.case-feedback-amount');
  value.textContent=Number.isFinite(amount)?(amount>0?'+':amount<0?'−':'')+Math.abs(amount).toLocaleString('fr-FR')+' €':'';
  value.hidden=!Number.isFinite(amount);
  el.querySelector('.case-feedback-caption').textContent=caption;
  center.appendChild(el);
  setTimeout(()=>el.remove(),2300);
}


// The same prize layout, landing angle and animation in local and remote play.
const BROKE_WHEEL_SPIN_MS=3400;
function brokeWheelMarkup(prizes) {
  const segments=prizes.map(([icon,label],i)=>`<div class="wheel-reward" style="--angle:${i*60}deg" data-prize="${i}"><span class="wheel-reward-content"><span class="wheel-emoji">${icon}</span><span>${label}</span></span></div>`).join('');
  return '<div class="wheel-shell" aria-label="Roue à six gains"><div class="wheel-pointer" aria-hidden="true">▼</div><div class="wheel-disc" id="wheel-disc">'+segments+'<div class="wheel-hub">★</div></div></div>';
}
function spinBrokeWheel(disc,index) {
  disc.parentElement.classList.add('wheel-spinning');
  void disc.offsetWidth;
  disc.style.transform=`rotate(${1800-index*60}deg)`;
}


// A single choice of amount, with two clearly labeled investment horizons.
function pillarDepositMarkup(cash,inputId,error='') {
  const max=Math.floor(cash);
  return `<div class="pillar-family-note">Tu possèdes la famille suisse.</div><p>À chaque passage au Départ, tu peux choisir un placement, avec un seul dépôt actif à la fois. Le capital investi compte dans ta fortune totale, pas les gains avant leur versement.</p><label for="${inputId}">Montant à déposer (€)<input id="${inputId}" type="number" inputmode="numeric" min="1" max="${max}" step="1" value="${Math.min(200,max)}"></label>${error?'<p role="alert">'+error+'</p>':''}`;
}
function onceWheelReward(run) {
  let completed=false;
  return ()=>{if(completed)return;completed=true;run()};
}
