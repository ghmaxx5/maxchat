import { initializeApp } from 'firebase/app';
import { Capacitor } from '@capacitor/core';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, persistentSingleTabManager, memoryLocalCache, connectFirestoreEmulator } from 'firebase/firestore';

const app = initializeApp({
  apiKey: 'YOUR_API_KEY',
  authDomain: 'your-project-id.firebaseapp.com',
  projectId: 'your-project-id',
  storageBucket: 'your-project-id.firebasestorage.app',
  messagingSenderId: 'YOUR_SENDER_ID',
  appId: 'YOUR_APP_ID',
});
// Testing only: http://localhost:5173/?emu=1 talks to the local emulator, never the live project.
// The page must come from a dev-server port, which the Android app never does. Phone tests use a separate
// test build (MC_TEST=1 node scripts/build.mjs), which is never the one that ships.
export const EMU = __TEST_BUILD__ || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !!location.port
  && new URLSearchParams(location.search).has('emu');

// On Android the app and the page that runs while it's closed take turns, so whichever starts takes over the saved
// messages at once. In a browser several tabs share them.
const alone = !!window.MaxQuiet || Capacitor.isNativePlatform();
export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  ignoreUndefinedProperties: true,
  localCache: EMU && !__TEST_BUILD__ ? memoryLocalCache() : persistentLocalCache({ tabManager: alone ? persistentSingleTabManager({ forceOwnership: true }) : persistentMultipleTabManager(), cacheSizeBytes: 200 * 1048576 }),
});
if (EMU) {
  // Browsers share six connections per host, so several test tabs can use ?emu=a.localhost, ?emu=b.localhost…
  const v = new URLSearchParams(location.search).get('emu'), host = /^[a-z]+\.localhost$/.test(v) ? v : '127.0.0.1';
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
}
