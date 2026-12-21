import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';

export const firebaseConfig = {
  apiKey: 'AIzaSyBwesaNFzF_GwHVPyeCp5WttIWfGToqPLI',
  authDomain: 'rhiannon-30ac3.firebaseapp.com',
  projectId: 'rhiannon-30ac3',
  storageBucket: 'rhiannon-30ac3.firebasestorage.app',
  messagingSenderId: '677688024873',
  appId: '1:677688024873:web:f44fe047028d2a3dc1e138',
  measurementId: 'G-G9RL4QTV0G'
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
