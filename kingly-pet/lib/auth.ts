import {
  signInAnonymously,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import { auth } from './firebase';

/**
 * Sign in anonymously — zero friction first launch.
 * Upgrades to email/social later when needed.
 */
export async function signInAnon(): Promise<User> {
  const credential = await signInAnonymously(auth);
  return credential.user;
}

/**
 * Subscribe to auth state changes.
 * Returns an unsubscribe function.
 */
export function onAuthChange(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Get current user or null.
 */
export function getCurrentUser(): User | null {
  return auth.currentUser;
}
