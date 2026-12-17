// A deployment boundary for room access without changing Firestore permissions.
export const ROOM_GENERATION_START = Date.parse('2026-12-17T19:34:43Z');
export const ROOM_STORAGE_KEY = 'brokeSalon-20261217-31';
export function currentRoom(room) {
  const created = room?.createdAt;
  // Firestore SDK supplies a Timestamp; REST decoding supplies milliseconds.
  const millis = typeof created?.toMillis === 'function' ? created.toMillis() : created;
  return typeof millis === 'number' && Number.isFinite(millis) && millis >= ROOM_GENERATION_START;
}
export function clearOldRoomCache(storage) {
  try { storage.removeItem('brokeSalon'); } catch {}
}
