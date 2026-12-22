// BROKE private rooms use the room code plus exact nickname for recovery.
// Keep the original slot, so property owners, current actor and decisions stay intact.
export function recoveryPatch(room, uid, name) {
  if(room.status!=='playing'||!room.gameState||room.gameState.gameOver)throw Error('Cette partie est terminée ou n’a pas encore commencé.');
  if(room.players?.[uid])return null;
  const s=room.gameState;
  const matches=s.playerIds.map((id,slot)=>({id,slot})).filter(({id,slot})=>room.players[id]?.name===name&&!s.players[slot]?.bankrupt);
  if(matches.length!==1)throw Error(matches.length?'Plusieurs joueurs portent ce pseudo. La reprise ne peut pas être vérifiée.':'Aucun joueur actif ne porte exactement ce pseudo dans ce salon.');
  const {id:oldUid,slot}=matches[0];
  const players={...room.players,[uid]:room.players[oldUid]};
  delete players[oldUid];
  const playerIds=s.playerIds.slice();playerIds[slot]=uid;
  return {players,host:room.host===oldUid?uid:room.host,gameState:{...s,playerIds},gameRevision:room.gameRevision+1};
}
