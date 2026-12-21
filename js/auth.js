import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import { auth } from './firebase-config.js';

export function stableNameToEmail(stableName) {
  const slug = stableName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `${slug}@haras.rhiannon.app` : '';
}

function translateAuthError(error) {
  switch (error.code) {
    case 'auth/email-already-in-use':
      return 'Ce nom d\'écurie est déjà utilisé. Choisissez-en un autre ou connectez-vous.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Nom d\'écurie ou mot de passe incorrect.';
    case 'auth/weak-password':
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Réessayez dans quelques instants.';
    default:
      return `Erreur de connexion (${error.code || 'inconnue'}).`;
  }
}

export async function registerStable(stableName, password) {
  const trimmed = stableName.trim();
  const email = stableNameToEmail(trimmed);
  if (trimmed.length < 2 || !email) {
    throw new Error('Le nom d\'écurie doit contenir au moins 2 caractères alphanumériques.');
  }
  if (password.length < 6) {
    throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: trimmed });
    return cred.user;
  } catch (err) {
    throw new Error(translateAuthError(err));
  }
}

export async function loginStable(stableName, password) {
  const trimmed = stableName.trim();
  const email = stableNameToEmail(trimmed);
  if (!email || !password) {
    throw new Error('Veuillez saisir votre nom d\'écurie et votre mot de passe.');
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return cred.user;
  } catch (err) {
    throw new Error(translateAuthError(err));
  }
}

export async function logoutStable() {
  await signOut(auth);
}

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}
