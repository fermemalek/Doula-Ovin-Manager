// src/cloud/firebase.ts
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyD-_AiX3VtfAd_mUMG1iZVdhQFjuaJODH0',
  authDomain: 'doula-ovin-manager.firebaseapp.com',
  projectId: 'doula-ovin-manager',
  storageBucket: 'doula-ovin-manager.firebasestorage.app',
  messagingSenderId: '370786929831',
  appId: '1:370786929831:web:601e3dc2904f942abc1f82',
  measurementId: 'G-XW8H36145P'
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(firebaseApp, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch {
  dbInstance = getFirestore(firebaseApp);
}

export const firestore = dbInstance;
