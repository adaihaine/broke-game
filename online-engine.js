import { board, rentAmount } from './online-board.js?v=20261220-10';

export const round10 = n => Math.round(n / 10) * 10;
const clone = value => JSON.parse(JSON.stringify(value));
const freshStats = (partial=false) => ({received:0,spent:0,rentIn:0,rentOut:0,robWon:0,robLost:0,rents:{},partial});
const stats = p => p.matchStats ||= freshStats(true);
function cashChange(p,amount){p.cash+=amount;if(amount>0)stats(p).received+=amount;else stats(p).spent-=amount;}
function rentStats(payer,owner,cell,amount){stats(payer).rentOut+=amount;const s=stats(owner);s.rentIn+=amount;s.rents[cell]=(s.rents[cell]||0)+amount;}
const require = (condition, message) => { if (!condition) throw Error(message); };
const owned = (s, player) => s.properties.map((p, i) => p.owner === player ? i : -1).filter(i => i >= 0);
export const familyRules = {"esp":"🇪🇸 La bonne étoile : gains positifs de Chance et de la Roue doublés.","par":"🇫🇷 Tourisme de luxe : +100 € à chaque passage au Départ.","lon":"🇬🇧 Place financière : −40 % sur toutes les améliorations.","ch":"🇨🇭 Troisième pilier : dépôt à chaque passage au Départ, rendement ×3 après trois tours ou ×2 après deux tours complets.","egy":"🇪🇬 Trésor des pharaons : 25 % du Butin récupéré par un adversaire ; 125 % si tu le récupères.","jap":"🇯🇵 Maîtrise du destin : une relance du dé par tour de plateau ; second résultat définitif.","ist":"🇹🇷 Grand bazar : revente à la banque à 150 % de la valeur, améliorations comprises.","ny":"🇺🇸 Crime organisé : 55 % de réussite au braquage d’argent et 50 % au braquage de propriété.","ath":"🇬🇷 Protection des dieux : loyers versés aux adversaires divisés par deux."};
export const hasFamily = (s, player, type) => player>=0 && !s.players[player]?.bankrupt && board.some(c=>c.type===type && c.price) && board.every((c,i)=>c.type!==type || s.properties[i].owner===player);
export const baseUpgradeCost = i => round10(board[i].price * .5);
export const upgradeCost = (i,s,player=s?.properties[i].owner) => Math.round(baseUpgradeCost(i)*(s&&hasFamily(s,player,'lon')?.6:1));
export const robberyChance = (s,player,property=false) => hasFamily(s,player,'ny') ? (property?.5:.55) : (property?1/3:.35);
const chanceGain = (s,amount) => amount>0&&hasFamily(s,s.current,'esp')?amount*2:amount;
export const saleValue = (s, i, debt=false) => hasFamily(s,s.properties[i].owner,'ist') ? Math.round((board[i].price+s.properties[i].level*baseUpgradeCost(i))*1.5) : round10(board[i].price*.7)+(debt?0:s.properties[i].level*round10(baseUpgradeCost(i)*.7));
export const complete = (s, i) => s.properties[i].owner >= 0 && board.every((c, j) => c.type !== board[i].type || s.properties[j].owner === s.properties[i].owner);
export const rent = (s, i, level = s.properties[i].level) => round10(rentAmount(board[i], complete(s, i)) * (1 + level));
export const wealth = (s, player) => s.players[player].cash + (s.players[player].thirdPillar?.amount??0) + owned(s, player).reduce((total, i) => total + board[i].price + s.properties[i].level * baseUpgradeCost(i), 0);
export const actor = s => s.pending?.actor ?? s.current;
const record = (s, text) => { s.message = text; s.logs = [text, ...(s.logs || [])].slice(0, 30); };
const decision = (s, type, details = {}) => {
  s.phase = type; s.autoEnd = false;
  s.pending = { type, actor: s.current, ...details };
};
const end = (s, winner, reason) => {
  s.gameOver = true; s.winner = winner; s.phase = 'gameover'; s.pending = null;
  record(s, '🏆 ' + s.players[winner].name + ' gagne ! ' + reason);
};
function victory(s) {
  const alive = s.players.map((p, i) => p.bankrupt ? -1 : i).filter(i => i >= 0);
  if (alive.length === 1) { end(s, alive[0], 'Dernier joueur en jeu.'); return true; }
  const winners = alive.filter(i => wealth(s, i) >= s.goal).sort((a, b) => wealth(s, b) - wealth(s, a));
  if (winners.length) { end(s, winners[0], 'Objectif de fortune atteint.'); return true; }
  return false;
}
function eliminate(s, i) {
  const p = s.players[i];
  s.loot += Math.max(0, p.cash);
  p.cash = 0; p.bankrupt = true; p.jail = 0; p.thirdPillar=null;
  owned(s, i).forEach(j => { s.properties[j] = { owner: -1, level: 0 }; });
  record(s, p.name + ' quitte la partie. Ses propriétés sont libérées.');
}
function finish(s, automatic = false) {
  s.pending = null; s.phase = 'end'; s.autoEnd = automatic;
  victory(s);
}
function settleDebt(s) {
  const p = s.players[s.current];
  if (p.cash <= -500) {
    p.bankrupt = true;
    record(s, p.name + ' fait faillite (seuil : -500 €).');
    advance(s);
  } else if (p.cash < 0 && owned(s, s.current).length) decision(s, 'debt');
  else finish(s);
}
function advance(s) {
  s.pending = null; s.autoEnd = false;
  if (victory(s)) return;
  if (s.extraTurn && !s.players[s.current].bankrupt && !s.players[s.current].jail) {
    s.extraTurn = false; s.phase = 'roll'; record(s, '🎲 Six ! Tu rejoues.'); return;
  }
  s.extraTurn = false;
  do { s.current = (s.current + 1) % s.players.length; } while (s.players[s.current].bankrupt);
  const p = s.players[s.current];
  if (p.jail > 0) decision(s, 'jail-choice', { bail: Math.max(100, p.jail * 100), resume: 'roll' });
  else s.phase = 'roll';
  record(s, 'Tour de ' + p.name + '.');
}
function charge(s, amount, to = -1) {
  cashChange(s.players[s.current],-amount);
  if (to >= 0) cashChange(s.players[to],amount);
  else s.loot += amount;
}
function jail(s, turns) {
  const p = s.players[s.current];
  s.lastAction.jailMove = { player: s.current, origin: p.pos };
  p.pos = 16; p.jail = turns; s.extraTurn = false;
}
const others = s => s.properties.map((p, i) => p.owner >= 0 && p.owner !== s.current ? i : -1).filter(i => i >= 0 && !s.players[s.properties[i].owner].bankrupt);
const eligibleRobbery = s => others(s).filter(i => !complete(s, i));
function swissComplete(s, player) { const ids=board.filter(c=>c.type==='ch').map(c=>c.i); return ids.length===2 && ids.every(i=>s.properties[i].owner===player); }
function advanceThirdPillar(s, p) { if(!p.thirdPillar)return; if(--p.thirdPillar.remaining===0){const amount=p.thirdPillar.amount*(p.thirdPillar.multiplier??2);p.thirdPillar=null;cashChange(p,amount);record(s, '🇨🇭 '+p.name+' récupère '+amount+' € de son troisième pilier !');} }
function feedback(s,type,amount,caption){s.lastAction.caseFeedback={type,amount,caption};}
function immunityCharges(p){return p.immunity===true?3:Math.max(0,Number(p.immunity)||0)}
function consumeImmunity(p){const n=immunityCharges(p);if(!n)return false;p.immunity=n-1;return true}
function shieldMessage(p,label){return '🛡️ '+label+' · '+immunityCharges(p)+'/3 protections restantes.'}
function land(s, random, exactStart=false) {
  const p = s.players[s.current], i = p.pos, cell = board[i], property = s.properties[i];
  record(s, p.name + ' arrive sur ' + cell.name + '.');
  if (cell.price) {
    if (property.owner === -1 && p.cash >= cell.price) { decision(s, 'purchase', { cell: i }); return; }
    if (property.owner >= 0 && property.owner !== s.current) {
      if(consumeImmunity(p)){record(s,shieldMessage(p,'Loyer annulé'));finish(s);return;} const cost = Math.round(rent(s, i)*(hasFamily(s,s.current,'ath')?.5:1)); rentStats(p,s.players[property.owner],i,cost); charge(s, cost, property.owner);
      record(s, p.name + ' paie ' + cost + ' € de loyer à ' + s.players[property.owner].name + '.');
      settleDebt(s); return;
    }
    if (property.owner === -1) record(s, 'Fonds insuffisants : tour terminé automatiquement.');
    finish(s, property.owner === -1); return;
  }
  switch (cell.type) {
    case 'start': if(exactStart)feedback(s,'start',400+(hasFamily(s,s.current,'par')?100:0),'Bonus de départ crédité');break;
    case 'turbo': p.turbo=true; record(s,'⚡ Turbo : +3 à chaque lancer jusqu’au Départ.');break;
    case 'immunity': p.immunity=3; record(s,'🛡️ Immunité activée : 3 protections.');break;
    case 'loot': {const amount=s.loot, bonus=Math.round(amount*.25); cashChange(p,amount); s.players.forEach((q,j)=>{if(hasFamily(s,j,'egy'))cashChange(q,bonus);}); record(s,'💰 Butin récupéré : '+(amount+(hasFamily(s,s.current,'egy')?bonus:0))+' €.'+(bonus&&s.players.some((q,j)=>j!==s.current&&hasFamily(s,j,'egy'))?' 🇪🇬 Bonus Égypte : '+bonus+' €.':''));feedback(s,'loot',amount+(hasFamily(s,s.current,'egy')?bonus:0),amount?'Cagnotte récupérée':'Cagnotte vide');s.loot=0;break;}
    case 'bonus': cashChange(p,150); break;
    case 'tax': if(consumeImmunity(p)){feedback(s,'tax',0,'Taxe annulée · Immunité');record(s,shieldMessage(p,'Taxe annulée'));break;} feedback(s,'tax',-100,'Versés à la cagnotte');charge(s, 100); record(s, 'Taxe : 100 € versés au Butin.'); settleDebt(s); return;
    case 'chance': {
      const amount = chanceGain(s,[-150, -100, 100, 150, 200][draw(random, 5)]);
      if(amount<0 && consumeImmunity(p)){feedback(s,'chance',0,'Perte annulée · Immunité');record(s,shieldMessage(p,'Perte Chance annulée'));finish(s);return;} feedback(s,'chance',amount,amount<0?'Versés à la cagnotte':'Bonne nouvelle !');if (amount < 0) charge(s, -amount); else cashChange(p,amount);
      record(s, '🍀 Chance : ' + amount + ' €.');
      if (amount < 0) settleDebt(s); else finish(s);
      return;
    }
    case 'jail':
      if(consumeImmunity(p)){feedback(s,'jail',null,'GAV évitée · Immunité');record(s,shieldMessage(p,'GAV évitée'));break;}
      p.jail = 2;
      decision(s, 'jail-choice', { bail: 200, resume: 'end' }); return;
    case 'wheel': decision(s, 'wheel'); return;
    case 'casino': if (p.cash > 0) decision(s, 'casino'); else finish(s, true); return;
    case 'rob': decision(s, 'rob'); return;
    case 'deal': if (others(s).length) decision(s, 'deal'); else finish(s, true); return;
  }
  finish(s);
}
function draw(random, count) {
  const n = random();
  require(Number.isFinite(n) && n >= 0 && n < 1, 'Tirage invalide.');
  return Math.floor(n * count);
}
export function createGame(room, now = Date.now()) {
  const playerIds = Object.keys(room.players).sort();
  require(playerIds.length >= 2 && playerIds.length <= 4, 'Il faut 2 à 4 joueurs.');
  return {
    version: 2, boardLayout: 3, playerIds, players: playerIds.map(id => ({ name: room.players[id].name, cash: 1500, pos: 0, jail: 0, bankrupt: false, thirdPillar: null, turbo:false, immunity:0, rerollUsed:false, matchStats:freshStats() })),
    properties: board.map(() => ({ owner: -1, level: 0 })), current: 0, phase: 'roll',
    roll: 0, loot: 0, extraTurn: false, goal: room.goal || 3000,
    deadline: room.duration ? now + room.duration * 60000 : 0, gameOver: false,
    pending: null, logs: [], message: 'Bienvenue dans BROKE! Lance le dé.', winner: null,
    lastActionId: 'initialize', lastAction: { type: 'initialize', uid: room.host, player: playerIds.indexOf(room.host) }, animation: null
  };
}
// Persist the Japanese die decision in the existing Firestore roll schema.
 // Older deployed rules validate phase and pending.type against a fixed allowlist.
 // The pending marker preserves the decision and original roll across reconnects.
export function gameForFirestore(state) {
  if (state.phase !== 'reroll') return state;
  return { ...state, phase: 'roll', pending: { ...state.pending, type: 'roll', kind: 'japan-reroll' } };
}
// Upgrade snapshots produced by the first prototype without resetting balances.
export function normalizeGame(state, room) {
  const s = clone(state);
  if (s.phase === 'roll' && s.pending?.type === 'roll' && s.pending.kind === 'japan-reroll') {
    s.phase = 'reroll';
    s.pending.type = 'reroll';
    delete s.pending.kind;
  }
  s.playerIds ||= Object.keys(room.players).sort();
  s.version = 2; s.logs ||= []; s.animation ||= null;
  for(const p of s.players){p.immunity=immunityCharges(p);p.jail=Math.min(2,p.jail||0);}
  if(s.pending?.type==='jail-choice')s.pending.bail=Math.min(200,s.pending.bail);
  s.lastActionId ||= null; s.winner ??= null;
  s.message ||= 'Partie synchronisée.';
  if (state.version !== 2) {
    if (s.phase === 'purchase') s.pending = { type: 'purchase', actor: s.current, cell: state.pending?.cell ?? s.players[s.current].pos };
    else if (s.phase === 'jail-choice') s.pending = { type: 'jail-choice', actor: s.current, bail: Math.max(100, s.players[s.current].jail * 100), resume: 'roll' };
    else if (!['roll', 'end', 'gameover'].includes(s.phase)) {
      s.pending = null; s.phase = 'end'; s.message = 'Tour repris après reconnexion.';
    } else s.pending = null;
  }
  // Older rooms stored Mosquée bleue at 22. Preserve its owner, level and
  // any pending negotiation when switching to the new board arrangement.
  if ((s.boardLayout ?? 1) < 2) {
    const swap = i => i === 22 ? 23 : i === 23 ? 22 : i;
    [s.properties[22], s.properties[23]] = [s.properties[23], s.properties[22]];
    for (const p of s.players) p.pos = swap(p.pos);
    if (s.pending && Number.isInteger(s.pending.cell)) s.pending.cell = swap(s.pending.cell);
    for (const offer of s.pending?.offers || []) offer.cell = swap(offer.cell);
    s.animation = null; // A historical movement cannot replay against a changed board.
    s.boardLayout = 2;
  }
  // Layout 3 swaps Jet d’eau and Turbo, preserving the property and decisions.
  if ((s.boardLayout ?? 1) < 3) {
    const swap = i => i === 11 ? 12 : i === 12 ? 11 : i;
    [s.properties[11], s.properties[12]] = [s.properties[12], s.properties[11]];
    for (const p of s.players) p.pos = swap(p.pos);
    if (s.pending && Number.isInteger(s.pending.cell)) s.pending.cell = swap(s.pending.cell);
    for (const offer of s.pending?.offers || []) offer.cell = swap(offer.cell);
    s.animation = null;
    s.boardLayout = 3;
  }
  return s;
}
export function reduceGame(state, uid, action, random = Math.random, now = Date.now()) {
  const s = clone(state), player = s.playerIds.indexOf(uid), p = s.players[s.current];
  require(player >= 0, 'Tu ne fais pas partie de cette partie.');
  if (action.id && action.id === s.lastActionId) return s;
  require(!s.gameOver, 'La partie est terminée.');
  s.lastAction = { type: action.type, uid, player };
  if (action.type === 'quit') {
    require(!s.players[player].bankrupt, 'Tu as déjà quitté cette partie.');
    eliminate(s, player);
    if (!victory(s)) {
      if (player === s.current) { s.extraTurn = false; advance(s); }
      else if (s.pending && (actor(s) === player || s.pending.seller === player || s.pending.buyer === player || s.pending.victim === player || s.pending.opponents?.includes(player))) {
        record(s, 'Décision annulée après un abandon.'); finish(s, true);
      }
    }
    s.lastActionId = action.id; return s;
  }
  if (action.type === 'timeout') {
    require(s.deadline > 0 && now >= s.deadline, 'Le temps de jeu continue.');
    const alive = s.players.map((p, i) => p.bankrupt ? -1 : i).filter(i => i >= 0).sort((a, b) => wealth(s, b) - wealth(s, a));
    end(s, alive[0], 'Temps écoulé.'); s.lastActionId = action.id; return s;
  }
  require(!s.players[player].bankrupt, 'Tu as quitté cette partie.');
  require(player === actor(s), 'En attente de la décision de ' + s.players[actor(s)].name + '.');
  const pending = s.pending;
  const propertyIndex = Number(action.cell);
  const property = s.properties[propertyIndex], cell = board[propertyIndex];
  const at = (...phases) => require(phases.includes(s.phase), 'Cette action ne correspond plus au tour. Recharge la partie.');
  if (action.type === 'roll' || action.type === 'keep-roll' || action.type === 'reroll') {
    if(action.type==='roll'){
      at('roll'); s.roll=draw(random,6)+1;
      if(hasFamily(s,player,'jap')&&!p.rerollUsed){
        decision(s,'reroll',{roll:s.roll});record(s,'🇯🇵 Dé : '+s.roll+' — conserver ou relancer ?');
        s.lastActionId=action.id||null;return s;
      }
    } else {
      at('reroll');s.roll=pending.roll;
      if(action.type==='reroll'){require(hasFamily(s,player,'jap')&&!p.rerollUsed,'Relance indisponible.');p.rerollUsed=true;s.roll=draw(random,6)+1;}
    }
    s.extraTurn=s.roll===6;
    const origin=p.pos,steps=s.roll+(p.turbo?3:0);
    let crossed=false;
    for(let step=1;step<=steps;step++){
      p.pos=(p.pos+1)%board.length;
      if(p.pos===0){crossed=true;cashChange(p,(step===steps?400:200)+(hasFamily(s,player,'par')?100:0));advanceThirdPillar(s,p);p.turbo=false;p.rerollUsed=false;}
    }
    s.animation={id:action.id,player:s.current,origin,destination:p.pos,roll:s.roll,steps,at:now};
    if(crossed&&swissComplete(s,player)&&!p.thirdPillar&&p.cash>0)decision(s,'deal',{kind:'third-pillar'});
    else land(s,random,true);
  } else if (action.type === 'pillar-deposit') {
    at('deal'); require(pending?.kind==='third-pillar' && swissComplete(s,player) && !p.thirdPillar, 'Troisième pilier indisponible.');
    const amount=action.amount; require(Number.isSafeInteger(amount) && amount>0 && amount<=p.cash, 'Montant invalide.');
    // An omitted plan is accepted only for an older client, preserving its original ×2/3-turn promise.
    const turns=action.turns===undefined?3:action.turns, multiplier=action.turns===undefined?2:turns;
    require(turns===2||turns===3,'Choix de placement invalide.');
    cashChange(p,-amount); p.thirdPillar={amount,remaining:turns,multiplier};
    record(s,p.name+' dépose '+amount+' € dans son troisième pilier (×'+multiplier+' après '+turns+' tours).');land(s,random);
  } else if (action.type === 'buy') {
    at('purchase'); const i = pending.cell;
    require(s.properties[i].owner === -1 && p.cash >= board[i].price, 'Achat impossible.');
    cashChange(p,-board[i].price); s.properties[i].owner = s.current;
    record(s, p.name + ' achète ' + board[i].name + '.'); finish(s);
  } else if (action.type === 'pass') {
    at('purchase', 'casino', 'deal', 'rob'); if(pending?.kind==='third-pillar')land(s,random);else finish(s,['casino','deal'].includes(s.phase));
  } else if (action.type === 'next') {
    at('end'); advance(s);
  } else if (action.type === 'bail' || action.type === 'stay') {
    at('jail-choice');
    if (action.type === 'bail') {
      require(p.cash >= pending.bail, 'Liquidités insuffisantes.');
      cashChange(p,-pending.bail); p.jail = 0;
    } else if (pending.resume === 'roll') p.jail--;
    if (pending.resume === 'end') finish(s);
    else if (action.type === 'stay') { s.extraTurn = false; advance(s); }
    else { s.pending = null; s.phase = 'roll'; }
  } else if (action.type === 'sell' || action.type === 'upgrade') {
    at('roll', 'end', 'debt');
    require(!s.autoEnd, 'Le tour se termine automatiquement.');
    require(cell?.price && property?.owner === player, 'Cette propriété ne t’appartient pas.');
    if (action.type === 'sell') {
      cashChange(p,saleValue(s,propertyIndex,s.phase==='debt')); property.owner = -1; property.level = 0;
      record(s, p.name + ' vend ' + cell.name + '.');
      if (s.phase === 'debt') settleDebt(s);
      else victory(s);
    } else {
      require(s.phase !== 'debt' && complete(s, propertyIndex) && property.level < 3 && p.cash >= upgradeCost(propertyIndex,s,player), 'Amélioration impossible.');
      cashChange(p,-upgradeCost(propertyIndex,s,player)); property.level++;
      record(s, cell.name + ' amélioré au niveau ' + property.level + '.'); victory(s);
    }
  } else if (action.type === 'wheel') {
    at('wheel');
    const prize = draw(random, 6);
    s.lastAction.prize = prize;
    if (prize === 1) {
      const destinations = board.filter(c => c.i !== p.pos && c.type !== 'wheel');
      p.pos = destinations[draw(random, destinations.length)].i; land(s, random);
    } else if (prize === 2) {
      const amount = chanceGain(s,[-150, -100, 100, 150, 200][draw(random, 5)]);
      if (amount < 0 && consumeImmunity(p)) {feedback(s,'chance',0,'Perte annulée · Immunité');record(s,shieldMessage(p,'Perte Chance annulée'));finish(s);} else {feedback(s,'chance',amount,amount<0?'Versés à la cagnotte':'Bonne nouvelle !');if (amount < 0) charge(s, -amount); else cashChange(p,amount);
      record(s, '🎡 Chance : ' + amount + ' €.');
      if (amount < 0) settleDebt(s); else finish(s);}
    } else if (prize === 3) {
      if(consumeImmunity(p)){feedback(s,'jail',null,'GAV évitée · Immunité');record(s,shieldMessage(p,'GAV évitée'));finish(s);}else{jail(s, 2); record(s, '🎡 Deux tours en GAV.'); finish(s);}
    } else {
      const amount = chanceGain(s,[50, 0, 0, 0, 100, -50][prize]);
      if(amount<0 && consumeImmunity(p)){record(s,shieldMessage(p,'Perte annulée'));finish(s);}else{if (amount < 0) charge(s, -amount); else cashChange(p,amount);
      record(s, '🎡 Roue : ' + amount + ' €.');
      if (amount < 0) settleDebt(s); else finish(s);}
    }
  } else if (action.type === 'bet') {
    at('casino');
    require(['red', 'black', 'green'].includes(action.color), 'Couleur invalide.');
    require(Number.isInteger(action.stake) && action.stake > 0 && action.stake <= p.cash, 'Mise invalide.');
    const n = draw(random, 37), red = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
    const color = n === 0 ? 'green' : red.includes(n) ? 'red' : 'black';
    const delta = color === action.color ? action.stake * (color === 'green' ? 35 : 1) : -action.stake;
    s.lastAction.result = { number: n, color };
    cashChange(p,-action.stake);if(delta>0)cashChange(p,action.stake+delta); record(s, '🎰 Tirage ' + n + ' (' + ({ red: 'rouge', black: 'noir', green: 'vert' }[color]) + ') : ' + delta + ' €.');
    finish(s, true);
  } else if (action.type === 'rob-cash' || action.type === 'rob-property') {
    at('rob'); const victim = action.type === 'rob-cash' ? Number(action.target) : property?.owner;
    require(Number.isInteger(victim) && victim >= 0 && victim < s.players.length && victim !== player && !s.players[victim].bankrupt, 'Victime invalide.');
    if (action.type === 'rob-property') require(owned(s, player).length >= 2 && eligibleRobbery(s).includes(propertyIndex), 'Braquage indisponible.');
    if (random() < robberyChance(s,player,action.type==='rob-property')) { stats(p).robWon++;
      if (action.type === 'rob-cash') {
        const amount = Math.min(400, Math.max(0, s.players[victim].cash));
        cashChange(p,amount); cashChange(s.players[victim],-amount);feedback(s,'rob',amount,'Braquage réussi !');
        record(s, '🥷 Braquage réussi : ' + amount + ' €.');
      } else { property.owner = player;feedback(s,'rob',null,'Braquage réussi !');record(s, '🥷 ' + cell.name + ' volé !'); }
      finish(s);
    } else {
      stats(p).robLost++; const turns = action.type === 'rob-property' ? 2 : 1;
      jail(s, turns); record(s, '🥷 Braquage raté. GAV : ' + turns + ' tour(s).');
      if (action.type === 'rob-property') decision(s, 'rob-penalty', { victim, remaining: 2 });
      else {
        const due = Math.max(100, round10(Math.max(0, p.cash) * .1));
        if (p.cash < due && owned(s, player).length) decision(s, 'rob-penalty', { victim, remaining: 1 });
        else { charge(s, due, victim);feedback(s,'rob',-due,'Braquage raté · 1 tour de GAV');finish(s); }
      }
    }
  } else if (action.type === 'cede') {
    at('rob-penalty');
    require(property?.owner === player && cell?.price, 'Propriété invalide.');
    property.owner = pending.victim;
    record(s, p.name + ' cède ' + cell.name + '.');
    pending.remaining--;
    if (!pending.remaining || !owned(s, player).length) finish(s);
  } else if (action.type === 'offer') {
    at('deal'); require(pending?.kind!=='third-pillar','Décision indisponible.');
    require(property?.owner >= 0 && property.owner !== player && cell.price && !s.players[property.owner].bankrupt, 'Propriété indisponible.');
    require(Number.isInteger(action.price) && action.price >= round10(cell.price * 1.1), 'Offre invalide.');
    decision(s, 'offer-response', { actor: property.owner, cell: propertyIndex, buyer: player, seller: property.owner, price: action.price, counter: false });
    record(s, p.name + ' propose ' + action.price + ' € pour ' + cell.name + '.');
  } else if (action.type === 'counter') {
    at('offer-response');
    require(!pending.counter && player === pending.seller, 'Contre-offre indisponible.');
    require(Number.isInteger(action.price) && action.price >= round10(board[pending.cell].price * 1.1), 'Prix invalide.');
    pending.price = action.price; pending.actor = pending.buyer; pending.counter = true;
    record(s, s.players[player].name + ' demande ' + action.price + ' €.');
  } else if (action.type === 'accept' || action.type === 'reject') {
    at('offer-response');
    if (action.type === 'accept') {
      const offer = pending, prop = s.properties[offer.cell];
      if (prop.owner !== offer.seller || s.players[offer.buyer].cash < offer.price) {
        record(s, 'Rachat impossible : propriété indisponible ou liquidités insuffisantes.');
        finish(s, true); s.lastActionId = action.id || null; return s;
      }
      cashChange(s.players[offer.buyer],-offer.price); cashChange(s.players[offer.seller],offer.price);
      prop.owner = offer.buyer; prop.level = 0; record(s, '🤝 Rachat conclu.');
    } else record(s, 'Offre refusée.');
    finish(s, true);
  } else if (action.type === 'exchange') {
    at('deal'); require(pending?.kind!=='third-pillar','Décision indisponible.'); require(property?.owner === player && cell.price, 'Propriété à échanger invalide.');
    const opponents = s.players.map((p, i) => !p.bankrupt && i !== player ? i : -1).filter(i => i >= 0);
    require(others(s).length, 'Aucune propriété adverse disponible.');
    decision(s, 'exchange-response', { cell: propertyIndex, opponents, index: 0, offers: [], actor: opponents[0] });
  } else if (action.type === 'exchange-answer') {
    at('exchange-response');
    if (action.cell !== null) {
      require(property?.owner === player && cell.price, 'Propriété invalide.');
      pending.offers.push({ player, cell: propertyIndex });
    }
    pending.index++;
    if (pending.index < pending.opponents.length) pending.actor = pending.opponents[pending.index];
    else if (pending.offers.length) {
      pending.type = 'exchange-pick'; pending.actor = s.current; s.phase = 'exchange-pick';
    } else { record(s, 'Aucune proposition d’échange.'); finish(s, true); }
  } else if (action.type === 'exchange-pick') {
    at('exchange-pick');
    if (action.cell !== null) {
      const offer = pending.offers.find(o => o.cell === propertyIndex);
      require(offer && property.owner === offer.player && s.properties[pending.cell].owner === s.current, 'Échange indisponible.');
      s.properties[pending.cell].owner = offer.player; property.owner = s.current;
      cashChange(p,100); cashChange(s.players[offer.player],100); record(s, '🤝 Échange conclu. Bonus de 100 € chacun.');
    } else record(s, 'Échange refusé.');
    finish(s, true);
  } else throw Error('Action inconnue.');
  s.lastActionId = action.id || null;
  return s;
}

