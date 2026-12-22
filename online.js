import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { initializeFirestore, doc, onSnapshot, runTransaction } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import { createRoomClient, encodeValue, decodeDocument } from './online-sync.js?v=20261123-2';
import { board, rentAmount } from './online-board.js?v=20261220-10';
import { createGame, normalizeGame, reduceGame, gameForFirestore, actor, complete, rent, upgradeCost, baseUpgradeCost, saleValue, wealth, round10, familyRules, hasFamily } from './online-engine.js?v=20261222-4';

import { currentRoom, clearOldRoomCache, ROOM_STORAGE_KEY } from "./room-generation.js?v=20261217-31";
clearOldRoomCache(localStorage);
const roomId = new URLSearchParams(location.search).get('room');
const $ = id => document.getElementById(id);
const money = n => Math.round(n).toLocaleString('fr-FR') + ' €';
const escape = text => String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
let state, room, uid, db, ref, revision = -1, busy = false, connected = false, lastError = null;
let client, auth, renderedState = null, renderedLogs = null;
let decisionDraft = [];
let decisionPage = null, confirmSale = false, autoEndTimer, presentedAction, lastCaseFeedback;
const wheelPrizes = [['🪙', '+50 €'], ['🎲', 'Téléportation'], ['🍀', 'Carte Chance'],
  ['⛓️', '2 tours GAV'], ['💰', '+100 €'], ['🛠️', '−50 €']];
function wheelLabel(i,player){return hasFamily(state,player,'esp')&&(i===0||i===4)?(i===0?'+100 €':'+200 €'):wheelPrizes[i][1];}
function wheelMarkup(player=state?.current) {
  return window.brokeWheelMarkup(wheelPrizes.map(([icon],i)=>[icon,wheelLabel(i,player)]));
}
let initialization = false, inspection = null, propertiesOpen = false, modalHidden = false, propertyPeek = false, lastAnimation = null, playingRoll = false;
const banner = document.createElement('div');
banner.id = 'online-banner';
banner.style.cssText = 'position:sticky;top:0;z-index:100;background:#183f35;color:white;padding:10px 14px;font-size:13px;text-align:center';
const negotiationTypes = new Set(['deal', 'offer-response', 'exchange-response', 'exchange-pick']);
const history = document.createElement('div');
history.className = 'log'; history.id = 'online-history';
if (roomId) {
  $('setup').classList.add('hidden');
  document.body.classList.add('online-room');
  document.body.prepend(banner); $('game').appendChild(history);
  document.querySelector('.center').appendChild($('dice-stage'));
  $('board').after($('peekreturn'));
  banner.textContent = 'Connexion au salon ' + roomId + '…';
  $('restart').onclick = () => {
    const back = () => { location.href = './salon.html?v=20261222-4&fromGame=1&room=' + encodeURIComponent(roomId); };
    if (!state || state.gameOver || state.players[myIndex()]?.bankrupt) back();
    else window.showExitDialog(back, { title: 'Retourner au salon ?', message: 'Tu vas quitter le plateau en cours. Tu pourras rejoindre la partie depuis le salon.', confirmLabel: 'Retour au salon' });
  };
  window.BrokeExtras.setExitOptions(()=>[
    {label:'Quitter le plateau',detail:'Retourner au salon ; tu pourras revenir dans la partie.',action:()=>$('restart').click()},
    ...(state&&!state.gameOver&&!state.players[myIndex()]?.bankrupt?[{label:'Quitter la partie en cours',detail:'Abandon définitif : tes propriétés seront libérées.',danger:true,disabled:!connected||busy,action:()=>window.showExitDialog(()=>send('quit'),{title:'Abandonner la partie ?',message:'Si tu quittes la partie, tes propriétés seront libérées et tu ne pourras plus jouer.',confirmLabel:'Quitter la partie'})}]:[])
  ]);
  // Keep local board-peeking controls while shared decisions stay serialized.
  $('peekreturn').onclick = () => { if (propertyPeek) propertyPeek = false; else modalHidden = false; render(); };
  $('dealpeek').onclick = () => { modalHidden = true; render(); };
  window.onlineFamilyRules=familyRules;
  window.onlinePropertySnapshot=i=>{
    const c=board[i],p=state?.properties[i];if(!p)return {owner:'Banque',rent:round10(rentAmount(c,false)),level:0,complete:false,fullRent:round10(rentAmount(c,true)),upgrade:baseUpgradeCost(i),nextRent:round10(rentAmount(c,false)*2)};
    return {owner:state.players[p.owner]?.name||'Banque',rent:rent(state,i),level:p.level,complete:complete(state,i),fullRent:round10(rentAmount(c,true)*(1+p.level)),upgrade:upgradeCost(i,state,p.owner>=0?p.owner:myIndex()),nextRent:rent(state,i,p.level+1)};
  };
  window.onlineSummaryRows=()=>state.players.map((p,i)=>({i,name:p.name,bankrupt:p.bankrupt,cash:p.cash,estate:myProperties(i).reduce((total,j)=>total+board[j].price+state.properties[j].level*baseUpgradeCost(j),0),investment:p.thirdPillar?.amount??0,fortune:wealth(state,i),properties:myProperties(i).length,families:Object.keys(familyRules).filter(type=>hasFamily(state,i,type)).length,stats:p.matchStats}));
  window.onlineInspect = i => { 
    if(!state||playingRoll||!canAct()||!['roll','end'].includes(state.phase)||state.autoEnd){window.BrokeExtras.inspect(i);return;}
    confirmSale = false; inspection = i; propertiesOpen = false; propertyPeek = false; render();
  };
  window.addEventListener('offline', () => { connected = false; render(); });
  window.addEventListener('online', () => { banner.textContent = 'Reconnexion au salon…'; refreshRoom(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { refreshRoom(); if (state) { updateClock(); render(); } }
  });
  connect();
}
function errorMessage(error) {
  if (error.code === 'permission-denied' || error.status === 403) return 'Action non enregistrée. Recharge le plateau et réessaie ; si le blocage persiste, signale-le sans quitter la partie.';
  if (error.code === 'unavailable') return 'Connexion interrompue. Réessaie après la reconnexion.';
  return error.message || String(error);
}
function showError(error) {
  const message = errorMessage(error);
  lastError = message;
  banner.textContent = '⚠️ ' + message;
  const line = document.createElement('p'); line.setAttribute('role', 'alert'); line.textContent = message;
  $('actions').appendChild(line);
}
function acceptRoom(data) {
  if (!currentRoom(data)) { localStorage.removeItem(ROOM_STORAGE_KEY); location.replace("./salon.html?v=20261222-4&expired=1"); return; }
  if (state && (data.gameRevision || 0) < revision) return;
  if (!data.players?.[uid]) {
    connected = false;
    banner.textContent = 'Cette identité ne fait plus partie du salon. Reprends ta place depuis la salle d’attente.';
    if(state){state=null;location.replace("./salon.html?v=20261222-4&room="+encodeURIComponent(roomId));}
    return;
  }
  room = data;
  if (!data.gameState) {
    banner.textContent = data.status === 'playing' ? 'Préparation du plateau…' : 'En attente du lancement dans le salon…';
    if (connected && data.status === 'playing') initialize();
    return;
  }
  const nextRevision = data.gameRevision || 0;
  if (nextRevision > revision || !state) {
    inspection = null; propertiesOpen = false; modalHidden = false; propertyPeek = false; decisionDraft = []; lastError = null;
    decisionPage = null; confirmSale = false;
    if (!state) {
      lastAnimation = data.gameState.animation?.id || null;
      presentedAction = data.gameState.lastActionId;lastCaseFeedback=data.gameState.lastActionId;
    }
    revision = nextRevision; state = normalizeGame(data.gameState, data);
    render();
  }
}
function setConnection(value) {
  if (connected === value) return;
  connected = value;
  if (state) render();
}
async function restRequest(url, options = {}) {
  const token = await auth.currentUser.getIdToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(url, {
      ...options, cache: 'no-store', signal: controller.signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
    });
    const result = await response.json();
    if (!response.ok) {
      const error = Error(result.error?.message || 'Connexion au salon interrompue.');
      error.status = response.status; error.code = result.error?.status;
      throw error;
    }
    return decodeDocument(result);
  } catch (error) {
    if (error.name === 'AbortError') throw Error('Le réseau tarde à répondre. Reconnexion au salon…');
    throw error;
  } finally { clearTimeout(timer); }
}
function refreshRoom() {
  if (!client || !navigator.onLine || document.hidden) return;
  return client.refresh().catch(error => {
    if (!state) showError(error);
  });
}
async function connect() {
  try {
    auth = getAuth(initializeApp(firebaseConfig));
    // Close each response promptly on mobile networks that buffer streaming traffic.
    db = initializeFirestore(auth.app, {
      experimentalForceLongPolling: true,
      experimentalLongPollingOptions: { timeoutSeconds: 5 }
    });
    await auth.authStateReady(); if (!auth.currentUser) await signInAnonymously(auth); uid = auth.currentUser.uid; ref = doc(db, 'rooms', roomId);
    const endpoint = 'https://firestore.googleapis.com/v1/projects/' + firebaseConfig.projectId +
      '/databases/(default)/documents/rooms/' + encodeURIComponent(roomId);
    client = createRoomClient({
      readRoom: () => restRequest(endpoint),
      writeRoom: (base, next, nextRevision) => {
        const query = new URLSearchParams([
          ['updateMask.fieldPaths', 'gameState'], ['updateMask.fieldPaths', 'gameRevision'],
          ['currentDocument.updateTime', base.updateTime]
        ]);
        return restRequest(endpoint + '?' + query, {
          method: 'PATCH',
          body: JSON.stringify({ fields: { gameState: encodeValue(next), gameRevision: encodeValue(nextRevision) } })
        });
      },
      onRoom: acceptRoom,
      onConnection: setConnection
    });
    onSnapshot(ref, { includeMetadataChanges: true }, snapshot => {
      if (!snapshot.exists()) { banner.textContent = 'Salon introuvable.'; return; }
      if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
      setConnection(true); acceptRoom(snapshot.data());
    }, () => { refreshRoom(); });
    await refreshRoom();
    // Independent of the streaming channel: recover buffered updates within a short interval.
    setInterval(() => { if (!state?.gameOver && !busy) refreshRoom(); }, 2000);
  } catch (error) { showError(error); }
}
async function initialize() {
  if (initialization || room.host !== uid) return;
  initialization = true;
  try {
    await runTransaction(db, async tx => {
      const snap = await tx.get(ref), data = snap.data();
      if (!currentRoom(data)) throw Error("Salon expiré.");
      if (data.gameState) return;
      if (data.host !== uid || data.status !== 'playing') throw Error('La partie doit être lancée par l’hôte.');
      const start = data.startedAt?.toMillis?.() || Date.now();
      tx.update(ref, { gameState: createGame(data, start), gameRevision: (data.gameRevision || 0) + 1 });
    });
  } catch (error) { showError(error); }
  finally { initialization = false; }
}
async function send(type, payload = {}) {
  if (busy || !state) return;
  if (!connected || !navigator.onLine) { showError(Error('Attends la reconnexion avant de jouer.')); return; }
  const action = { ...payload, type, id: crypto.randomUUID?.() || uid + '-' + Date.now() + '-' + Math.random() };
  const expectedRevision = revision;
  // Reuse the same random tape across Firestore retries.
  const tape = Array.from(crypto.getRandomValues(new Uint32Array(16)), n => n / 4294967296);
  const now = Date.now();
  busy = true; lastError = null; confirmSale = false; inspection = null; propertiesOpen = false; modalHidden = false; propertyPeek = false; decisionDraft = []; render();
  try {
    await client.publish(action, expectedRevision, data => {
      if (!currentRoom(data)) throw Error("Salon expiré.");
      let cursor = 0;
      return gameForFirestore(reduceGame(normalizeGame(data.gameState, data), uid, action, () => tape[cursor++ % tape.length], now));
    });
  } catch (error) { showError(error); }
  finally { busy = false; render(); }
}
const myIndex = () => state.playerIds.indexOf(uid);
const canAct = () => !busy && connected && !state.gameOver && actor(state) === myIndex();
function button(label, action, parent = $('actions'), enabled = canAct()) {
  const b = document.createElement('button'); window.setGameButtonLabel(b, label); if(parent.id==='modalactions')window.themeEventAction(b,label); b.disabled = !enabled;
  b.onclick = action; parent.appendChild(b); return b;
}
function act(label, type, payload, parent) { return button(label, () => send(type, typeof payload === 'function' ? payload() : payload), parent); }
function modal(title, body) {
  const el = $('modal'); el.className = 'modal';
  el.innerHTML = '<h2>' + escape(title) + '</h2><div>' + body + '</div><div class="actions" id="modalactions"></div>';
  window.themeEventModal(el,title);
  $('modalwrap').classList.remove('hidden');
  $('peekreturn').classList.add('hidden');
  button('👀 Voir le plateau', () => {
    if (propertiesOpen || inspection !== null) propertyPeek = true;
    else {
      decisionDraft = Array.from(el.querySelectorAll('input, select'), field => [field.id, field.value]);
      modalHidden = true;
    }
    render();
    $('peekreturn').focus();
  }, el, true).className = 'view-board-btn';
  return $('modalactions');
}
function propertyChoice(i, action, parent, enabled = canAct()) {
  const cell = board[i], prop = state.properties[i];
  const tile = button('', action, parent, enabled);
  tile.className = 'property-choice'; tile.dataset.family = cell.type;
  tile.style.setProperty('--tile-family', window.onlineFamilyColor(cell.type));
  tile.innerHTML = `<span class="property-choice-index">${i}</span><span class="property-choice-name">${escape(cell.name)}</span>
    <span class="property-choice-price">${money(cell.price)}</span>
    <span class="property-choice-owner" title="${escape(state.players[prop.owner]?.name || 'Banque')}" style="color:${window.onlinePlayerColor(prop.owner) || '#fff'}">◆</span>`;
  return tile;
}
function chooseProperty(title, ids, type) {
  const actions = modal(title, '<p>Sélectionne une propriété.</p>');
  for (const i of ids) propertyChoice(i, () => send(type, { cell: i }), actions);
  return actions;
}
const myProperties = index => state.properties.map((p, i) => p.owner === index ? i : -1).filter(i => i >= 0);
function inspectProperty(i) {
  const prop = state.properties[i], cell = board[i];
  const editable = canAct() && prop.owner === myIndex() && ['roll', 'end'].includes(state.phase) && !state.autoEnd;
  const value = saleValue(state, i);
  if (confirmSale && editable) {
    const actions = modal('Confirmer la vente', '<p>Vendre ' + escape(cell.name) + ' à la banque pour ' + money(value) + ' ?</p>');
    act('Confirmer', 'sell', { cell: i }, actions);
    button('Annuler', () => { confirmSale = false; render(); }, actions, true);
    return;
  }
  const nextRent = rent(state, i, prop.level + 1);
  const fields = [
    ['Propriétaire', escape(state.players[prop.owner]?.name || 'Aucun propriétaire')],
    ['Prix d’achat', money(cell.price)],
    ['Valeur de vente à la banque', money(value)],
    ['Loyer actuel', money(rent(state, i))],
    ['Améliorations', prop.level + ' / 3'],
    ['Coût de l’amélioration', money(upgradeCost(i,state,prop.owner>=0?prop.owner:myIndex()))],
    ['Loyer au niveau suivant', prop.level < 3 ? money(nextRent) : 'Niveau maximal']
  ];
  const actions = modal('🏛 ' + cell.name, '<div class="property-sheet"><div class="property-family">' +
    window.onlineFamily(cell.type)[0] + '</div>' + (familyRules[cell.type] ? '<p><b>'+(complete(state,i)?'Bonus actif':'Bonus de famille complète')+'</b> · '+familyRules[cell.type]+'</p>' : '') + fields.map(([label, value], index) =>
    `<div class="property-info"><span>${label}</span><strong style="color:${index === 0 ? window.onlinePlayerColor(prop.owner) || '#fff' : label === 'Loyer au niveau suivant' ? '#a7e76b' : 'inherit'}">${value}</strong></div>`
  ).join('') + (editable ? '<p class="property-tip">Cette propriété vous appartient : vous pouvez la gérer.</p>' : '<p class="property-tip">Consultation uniquement.</p>') + '</div>');
  if (editable) {
    if (complete(state, i) && prop.level < 3 && state.players[myIndex()].cash >= upgradeCost(i,state,prop.owner>=0?prop.owner:myIndex()))
      act('⬆ Améliorer · ' + money(upgradeCost(i,state,prop.owner>=0?prop.owner:myIndex())), 'upgrade', { cell: i }, actions);
    button('💰 Vendre à la banque · ' + money(value), () => { confirmSale = true; render(); }, actions);
  }
  button(propertiesOpen ? 'Retour à mes propriétés' : 'Fermer', () => {
    inspection = null; confirmSale = false;
    render();
  }, actions, true);
}
function renderProperties(index) {
  const ids = myProperties(index);
  const actions = modal('Mes propriétés', ids.length ? '' : '<p>Tu ne possèdes aucune propriété.</p>');
  for (const i of ids) propertyChoice(i, () => { inspection = i; render(); }, actions, true);
  button('Fermer', () => { propertiesOpen = false; render(); }, actions, true);
}
function showDecision(page) {
  if (!canAct()) return;
  decisionDraft = [];
  decisionPage = page;
  render();
}
function renderDecision() {
  const pending = state.pending, actions = $('actions'), p = state.players[state.current];
  const pendingType=pending?.kind==='third-pillar'?'third-pillar':pending?.type;
  if (!pending) {
    if (state.phase === 'roll') act('🎲 Lancer le dé', 'roll', {}, actions);
    if (state.phase === 'end' && (!state.autoEnd || lastError)) act('Fin du tour →', 'next', {}, actions);
    return;
  }
  if (!canAct()) {
    const text = document.createElement('p');
    text.textContent = 'En attente de ' + state.players[actor(state)].name + ' · ' + ({
      purchase: 'achat', 'third-pillar': 'troisième pilier', 'jail-choice': 'GAV', wheel: 'roue', casino: 'casino', rob: 'braquage',
      deal: 'négociation', 'offer-response': 'réponse à l’offre', 'exchange-response': 'proposition d’échange',
      'exchange-pick': 'choix de l’échange', debt: 'vente pour rembourser', 'rob-penalty': 'propriété à céder'
    }[pendingType] || 'décision');
    actions.appendChild(text); return;
  }
  if (modalHidden && inspection === null && !propertiesOpen) {
    const resume = $('peekreturn');
    resume.textContent = pendingType === 'purchase' ? '↩ Revenir à l’achat' : pendingType === 'jail-choice' ? '↩ Revenir à la GAV' : negotiationTypes.has(pendingType) ? '↩ Revenir à la négociation' : '↩ Revenir à la décision';
    resume.classList.remove('hidden');
  }
  if (modalHidden || inspection !== null || propertiesOpen) return;
  let target;
  switch (pendingType) {
    case 'reroll':
      target=modal('🇯🇵 Maîtrise du destin', '<p>Résultat : <b style="font-size:2em">'+pending.roll+'</b></p><p>Une relance disponible jusqu’au prochain Départ. Le second résultat est définitif.</p>');
      act('Conserver '+pending.roll,'keep-roll',{},target);act('🎲 Relancer','reroll',{},target);break;
    case 'third-pillar':
      target=modal('🇨🇭 Évasion fiscale · Troisième pilier',window.pillarDepositMarkup(p.cash,'online-pillar'));
      act('Dépôt triplé · 3 tours','pillar-deposit',()=>({amount:Number($('online-pillar').value),turns:3}),target);
      act('Dépôt doublé · 2 tours','pillar-deposit',()=>({amount:Number($('online-pillar').value),turns:2}),target);
      act('Passer','pass',{},target);break;
    case 'purchase': {
      const cell = board[pending.cell];
      const price = money(cell.price), cost = money(rent(state, pending.cell));
      target = modal(cell.name, window.purchaseCardMarkup(cell, price, cost)+'<p><b>Bonus de famille complète</b> · '+familyRules[cell.type]+'</p>');
      $('modal').classList.add('purchase-modal');
      act('Acheter • ' + price, 'buy', {}, target); act('Passer', 'pass', {}, target); break;
    }
    case 'jail-choice':
      target = modal('🚔 Garde à vue', '<p>' + p.jail + ' tour(s) de GAV restant(s) · Caution ' + money(pending.bail) + '</p>');
      if (p.cash >= pending.bail) act('Payer la caution', 'bail', {}, target);
      act(pending.resume === 'roll' ? 'Passer ce tour' : 'Rester en GAV', 'stay', {}, target); break;
    case 'wheel':
      target = modal('🎡 Roue de la chance', wheelMarkup()+'<p class="wheel-hint">Lance la roue pour découvrir ton sort !</p>');
      $('modal').classList.add('wheel-popup');
      act('🎡 Lancer la roue', 'wheel', {}, target); break;
    case 'casino':
      target = modal('🎰 Casino', `<p>Tirage de couleur : 18 rouges, 18 noirs et 1 vert (zéro).</p><label class="casino-label">Ta mise (€)<input id="online-stake" type="number" inputmode="numeric" min="1" max="${Math.floor(p.cash)}" step="1" value="${Math.min(100,Math.floor(p.cash))}"></label><p class="hint">Rouge / Noir : gain net de 1× la mise (18/37). Vert : gain net de 35× la mise (1/37). Mise maximale : ${money(p.cash)}.</p>`);
      act('Ne pas jouer', 'pass', {}, target);
      for (const [color, label] of [['red', '🔴 Rouge'], ['black', '⚫ Noir'], ['green', '🟢 Vert']])
        act(label, 'bet', () => ({ color, stake: Number($('online-stake').value) }), target).className = 'casino-bet ' + color;
      break;
    case 'debt': chooseProperty('Solde négatif · Vendre à la banque', myProperties(state.current), 'sell'); break;
    case 'rob-penalty': chooseProperty('Céder ' + pending.remaining + ' propriété(s) à ' + state.players[pending.victim].name, myProperties(state.current), 'cede'); break;
    case 'rob': {
      const eligible = state.properties.flatMap((prop, i) =>
        prop.owner >= 0 && prop.owner !== state.current && !state.players[prop.owner].bankrupt && !complete(state, i) ? [i] : []);
      if (decisionPage === 'cash') {
        target = modal('💥 Braquage d’argent', '<p>Réussite à '+(hasFamily(state,state.current,'ny')?55:35)+' % · jusqu’à 400 € volés. Échec · indemnité de 10 %, minimum 100 €, et un tour de GAV.</p>');
        state.players.forEach((victim, i) => {
          if (i !== state.current && !victim.bankrupt) act(victim.name, 'rob-cash', { target: i }, target);
        });
      } else if (decisionPage === 'property') {
        target = chooseProperty('🏛️ Braquage de propriété', eligible, 'rob-property');
      } else {
        target = modal('🥷 Choisir un braquage', '');
        button('💶 Braquage d’argent — '+(hasFamily(state,state.current,'ny')?55:35)+' %', () => showDecision('cash'), target);
        if (myProperties(state.current).length >= 2 && eligible.length)
          button('🏛️ Braquage de propriété — '+(hasFamily(state,state.current,'ny')?'50':'33,3')+' %', () => showDecision('property'), target);
        act('Annuler', 'pass', {}, target); break;
      }
      button('Retour', () => showDecision(null), target); break;
    }
    case 'deal': renderDeal(); break;
    case 'offer-response':
      target = modal(pending.counter ? 'Contre-offre' : 'Offre de rachat', '<p>' + escape(state.players[pending.buyer].name) + ' achète ' +
        escape(board[pending.cell].name) + ' à ' + escape(state.players[pending.seller].name) + ' pour ' + money(pending.price) + '.</p>' +
        (!pending.counter ? '<label>Contre-offre (€)<input id="online-price" type="number" value="' + (pending.price + 50) + '"></label>' : ''));
      act('Accepter', 'accept', {}, target); act('Refuser', 'reject', {}, target);
      if (!pending.counter) act('Envoyer la contre-offre', 'counter', () => ({ price: Number($('online-price').value) }), target);
      break;
    case 'exchange-response':
      target = chooseProperty('Proposer une propriété contre ' + board[pending.cell].name, myProperties(myIndex()), 'exchange-answer');
      act('Passer', 'exchange-answer', { cell: null }, target); break;
    case 'exchange-pick':
      target = modal('Choisir une offre d’échange', '<p>Propriété proposée · ' + escape(board[pending.cell].name) + '</p>');
      pending.offers.forEach(offer => propertyChoice(offer.cell, () => send('exchange-pick', { cell: offer.cell }), target));
      act('Tout refuser', 'exchange-pick', { cell: null }, target); break;
  }
}
function renderDeal() {
  let target;
  if (decisionPage === 'buy') {
    target = modal('🤝 Rachat', '<p>Offre minimale de 110 % de la valeur de la propriété.</p>');
    state.properties.forEach((prop, i) => {
      if (prop.owner >= 0 && prop.owner !== state.current && !state.players[prop.owner].bankrupt)
        propertyChoice(i, () => showDecision(i), target);
    });
  } else if (decisionPage === 'exchange') {
    const ids = myProperties(state.current);
    target = ids.length ? chooseProperty('🔁 Échange', ids, 'exchange') :
      modal('🔁 Échange', '<p>Tu ne possèdes aucune propriété à proposer.</p>');
  } else if (Number.isInteger(decisionPage)) {
    const cell = board[decisionPage], min = round10(cell.price * 1.1);
    target = modal('💶 Offre de rachat', '<p>' + escape(cell.name) + ' · Minimum ' + money(min) +
      '</p><label>Ton offre (€)<input id="online-price" type="number" min="' + min + '" step="10" value="' + min + '"></label>');
    act('Proposer', 'offer', () => ({ cell: cell.i, price: Math.max(min, Number($('online-price').value)) }), target);
    button('Retour', () => showDecision('buy'), target); return;
  } else {
    target = modal('🤝 Deal', '');
    button('💶 Rachat de propriété', () => showDecision('buy'), target);
    button('🔁 Échange de propriétés', () => showDecision('exchange'), target);
    act('Passer', 'pass', {}, target); return;
  }
  button('Retour', () => showDecision(null), target);
}
function render() {
  if(state) window.BrokeExtras.watching(!state.gameOver&&(actor(state)!==myIndex()||playingRoll));
  if (!state || playingRoll) return;
  clearTimeout(autoEndTimer);
  const animation = state.animation;
  if (animation && animation.id !== lastAnimation) {
    lastAnimation = animation.id;
    playRoll(animation);
    return;
  }
  if (state.lastActionId !== presentedAction) {
    presentedAction = state.lastActionId;
    if (state.lastAction?.prize !== undefined || state.lastAction?.result || state.lastAction?.jailMove) {
      playOutcome(state.lastAction);
      return;
    }
  }
  if (state.phase === 'end' && state.autoEnd && canAct() && !lastError) {
    autoEndTimer = setTimeout(() => {
      if (state.phase === 'end' && state.autoEnd && canAct() && !playingRoll) send('next');
    }, 750);
  }
  $('game').dataset.revision = String(revision);
  if (renderedState !== state) { window.onlineView(state); renderedState = state; }
  if(state.lastAction?.caseFeedback && state.lastActionId!==lastCaseFeedback){lastCaseFeedback=state.lastActionId;const f=state.lastAction.caseFeedback;window.showCaseFeedback(f.type,f.amount,f.caption);}
  const me = myIndex(), name = state.players[me]?.name || '';
  banner.textContent = (!connected ? '⏳ Reconnexion… · ' : '🌐 ') + roomId + ' · Tu es ' + name + ' · ' +
    (state.gameOver ? 'Partie terminée' : state.players[actor(state)].name + (actor(state) === me ? ' · À toi de jouer' : ' joue'));
  $('actions').replaceChildren(); $('propertytools').replaceChildren();
  $('modalwrap').classList.add('hidden'); $('peekreturn').classList.add('hidden'); $('dealpeek').classList.add('hidden');
  if (state.gameOver) {
    const winner = state.winner ?? state.players.map((p, i) => ({ i, w: wealth(state, i) })).filter(x => !state.players[x.i].bankrupt).sort((a, b) => b.w - a.w)[0]?.i;
    $('message').textContent = state.message || '🏆 ' + state.players[winner]?.name + ' gagne !';
    const returnToLobby = () => { localStorage.removeItem(ROOM_STORAGE_KEY); location.href = './salon.html?v=20261222-4'; };
    button('Retour au salon', returnToLobby, $('actions'), true);
    if (winner !== undefined) window.onlineVictory(winner, returnToLobby);
  } else {
    renderDecision();
  }
  if (propertyPeek && (inspection !== null || propertiesOpen)) {
    $('peekreturn').textContent = inspection !== null ? '↩ Revenir à la propriété' : '↩ Revenir à mes propriétés';
    $('peekreturn').classList.remove('hidden');
  } else if (inspection !== null) inspectProperty(inspection);
  else if (propertiesOpen) renderProperties(me);
  else if (!$('modalwrap').classList.contains('hidden')) {
    for (const [id, value] of decisionDraft) {
      const field = $(id);
      if (field) field.value = value;
    }
  }
  const dock = $('propertytools');
  if (!state.players[me]?.bankrupt) {
    button('🏛 Mes propriétés', () => {
      inspection = null;
      propertiesOpen = true;
      propertyPeek = false;
      render();
    }, dock, true);
  }
  if (renderedLogs !== state.logs) {
    history.replaceChildren();
    state.logs.forEach(text => { const line = document.createElement('div'); line.textContent = text; history.appendChild(line); });
    renderedLogs = state.logs;
  }
  if (busy) {
    $('actions').querySelectorAll('button').forEach(b => { b.disabled = true; });
    banner.textContent = '⏳ Enregistrement de ton action…';
  }
  if (lastError) {
    const line = document.createElement("p"); line.setAttribute("role", "alert"); line.textContent = lastError; $("actions").appendChild(line);
  }
  $('actions').inert = modalHidden || propertyPeek;
  $('propertytools').inert = modalHidden || propertyPeek;
  updateClock();
}
const diceRollMs = 1500;
const diceResultMs = 550;
const rollStepMs = 400;
const jailStepMs = 115;

async function playOutcome(action) {
  playingRoll = true;
  window.BrokeExtras.watching(!state.gameOver);
  $('actions').replaceChildren();
  $('propertytools').querySelectorAll('button').forEach(button => { button.disabled = true; });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    if (action.prize !== undefined) {
      const actions = modal('🎡 Roue de la chance', wheelMarkup(action.player));
      $('modal').classList.add('wheel-popup');
      $('modal').querySelector('.view-board-btn')?.remove();
      const disc = $('wheel-disc');
      // Let the browser paint the starting position before applying the rotation.
      window.spinBrokeWheel(disc,action.prize);
      button('🎡 Lancer la roue', () => {}, actions, false);
      if (!reduced) await rollPause(3400);
      const [icon] = wheelPrizes[action.prize], label=wheelLabel(action.prize,action.player);
      const reward = modal('🎡 Résultat', '<div class="wheel-result">'+icon+' '+label+'</div>');
      $('modal').classList.add('reward-popup');
      $('modal').querySelector('.view-board-btn')?.remove();
      let skip;
      const skipped = new Promise(resolve => { skip = resolve; });
      button('Passer →', skip, reward, true);
      await Promise.race([rollPause(3000), skipped]);
      if (action.prize === 1) {
        $('modalwrap').classList.add('hidden');
        const player=state.players[action.player], type=board[player?.pos]?.type;
        if(type==='turbo')window.showTurboBoost(player.name);
        if(type==='immunity')window.showImmunityBoost(player.name);
      }
    } else if (action.result) {
      $('modalwrap').classList.add('hidden');
      const { number, color } = action.result;
      const overlay = document.createElement('div');
      overlay.className = 'casino-spin casino-draw';
      overlay.innerHTML = '<div class="casino-draw-title">🎰 TIRAGE DU CASINO</div><div class="casino-draw-caption">Les couleurs défilent…</div><div class="casino-draw-window"><div class="casino-draw-light"></div><div class="casino-draw-symbol" aria-live="off">🔴</div><div class="casino-draw-light"></div></div><div class="casino-result-number" aria-live="polite">Bonne chance !</div>';
      $('board').appendChild(overlay);
      window.onlineSound('casinoStart');
      try {
        const symbol = overlay.querySelector('.casino-draw-symbol');
        const symbols = ['🔴','⚫','🔴','⚫','🟢','⚫','🔴'];
        for (let i = 0; !reduced && i < 22; i++) {
          await rollPause(140);
          symbol.textContent = symbols[i % symbols.length];symbol.classList.remove('casino-draw-pulse');void symbol.offsetWidth;symbol.classList.add('casino-draw-pulse');
        }
        const label={red:'🔴 Rouge',black:'⚫ Noir',green:'🟢 Vert'}[color];
        symbol.textContent = { red: '🔴', black: '⚫', green: '🟢' }[color];
        overlay.querySelector('.casino-result-number').textContent = 'Résultat : ' + number+' '+label;
        overlay.classList.add('casino-draw-done');window.onlineSound(color==='green'?'casinoGreen':'casinoRed');
        await rollPause(1020);
      } finally { overlay.remove(); }
    }
    if (action.jailMove && !reduced) {
      $('modalwrap').classList.add('hidden');
      const { player, origin } = action.jailMove;
      const target = 16;
      const clockwise = (target - origin + board.length) % board.length;
      const direction = clockwise <= board.length / 2 ? 1 : -1;
      const steps = Math.min(clockwise, board.length - clockwise);
      $('move-progress').textContent = '🚔 Direction la GAV';
      for (let step = 1; step <= steps; step++) {
        window.onlineMovePawn(player, (origin + direction * step + board.length) % board.length, jailStepMs);
        window.onlineStepSound(step);
        await rollPause(jailStepMs);
      }
    }
  } finally {
    playingRoll = false;
    render();
  }
}
const rollPause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function playRoll({ player, origin, roll, steps=roll, destination=(origin+steps)%board.length }) {
  playingRoll = true;
  window.BrokeExtras.watching(!state.gameOver);
  const stage = $('dice-stage'), cube = $('dice-cube'), result = $('dice-result');
  const center = stage.parentElement;
  center.querySelectorAll('.case-feedback').forEach(el=>el.remove());
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Reverse the corresponding face rotation so the result faces the player.
  const rotations = [[0, 0], [0, -90], [-90, 0], [90, 0], [0, 90], [0, 180]];
  const [x, y] = rotations[roll - 1];
  try {
    $('modalwrap').classList.add('hidden');
    $('peekreturn').classList.add('hidden');
    $('actions').replaceChildren();
    $('propertytools').querySelectorAll('button').forEach(button => { button.disabled = true; });
    window.onlineMovePawn(player, origin);
    cube.style.setProperty('--dice-roll-duration', diceRollMs + 'ms');
    cube.style.setProperty('--dice-x', x + 'deg');
    cube.style.setProperty('--dice-y', y + 'deg');
    result.textContent = state.players[player].name + ' lance le dé…';
    center.classList.add('showing-roll');
    stage.classList.remove('hidden');
    cube.classList.add('rolling');
    if (!reducedMotion) window.onlineSound('dice');
    if (!reducedMotion) await rollPause(diceRollMs);
    cube.classList.remove('rolling');
    window.onlineSound('diceEnd');
    result.textContent = steps===roll?'🎲 Résultat · '+roll:'⚡ '+roll+' + 3 = '+steps;
    if (!reducedMotion) await rollPause(diceResultMs);
    center.classList.remove('showing-roll');
    stage.classList.add('hidden');
    $('move-progress').textContent = steps===roll?'🎲 Résultat · '+roll:'⚡ '+roll+' + 3 = '+steps;
    for (let step = 1; step <= steps; step++) {
      window.onlineMovePawn(player, (origin + step) % board.length, reducedMotion ? 0 : rollStepMs);
      if (!reducedMotion) window.onlineStepSound(step);
      if (!reducedMotion) await rollPause(rollStepMs);
    }
    if (board[destination]?.type === 'turbo') window.showTurboBoost(state.players[player].name);
    if (board[destination]?.type === 'immunity') window.showImmunityBoost(state.players[player].name);
  } finally {
    center.classList.remove('showing-roll');
    stage.classList.add('hidden');
    cube.classList.remove('rolling');
    result.textContent = '';
    playingRoll = false;
    render();
  }
}
let timeoutPending = false;
function updateClock() {
  if (!state?.deadline || state.gameOver) { $('timerlabel').textContent = ''; return; }
  const seconds = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
  $('timerlabel').textContent = '⏱ ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  if (!seconds && connected && !busy && !timeoutPending) {
    timeoutPending = true;
    send('timeout').finally(() => { timeoutPending = false; });
  }
}
setInterval(updateClock, 1000);


