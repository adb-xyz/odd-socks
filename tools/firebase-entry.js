// Only the parts of the Firebase SDK the game uses. Rebuild with `npm run vendor`.
export { initializeApp } from 'firebase/app';
export { getAuth, signInAnonymously, connectAuthEmulator } from 'firebase/auth';
export {
  getDatabase, connectDatabaseEmulator, ref, get, set, update, remove, onValue,
  onChildAdded, onDisconnect, serverTimestamp,
} from 'firebase/database';
