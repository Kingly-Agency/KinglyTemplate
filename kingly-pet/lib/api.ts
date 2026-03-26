import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  collection,
  doc,
  setDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { storage, db } from './firebase';
import { getCurrentUser } from './auth';

// ---------- Storage ----------

/**
 * Upload a pet photo to Firebase Storage.
 * Returns the storage path (not the download URL).
 */
export async function uploadPhoto(uri: string): Promise<string> {
  const user = getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  const photoId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `users/${user.uid}/originals/${photoId}.jpg`;
  const storageRef = ref(storage, storagePath);

  const response = await fetch(uri);
  const blob = await response.blob();
  await uploadBytes(storageRef, blob);

  return storagePath;
}

// ---------- Generation ----------

/**
 * Call the generation Cloud Function.
 * Returns the creation result.
 */
export async function generateImage(
  photoStoragePath: string,
  styleId: string
): Promise<{
  creationId: string;
  resultUrl: string;
  thumbnailUrl: string;
  generationTimeMs: number;
}> {
  const user = getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  const token = await user.getIdToken();
  const response = await fetch(
    `${process.env.EXPO_PUBLIC_API_URL}/generateImage`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ photoStoragePath, styleId }),
    }
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Generation failed' }));
    throw new Error(error.message || `HTTP ${response.status}`);
  }

  return response.json();
}

// ---------- Styles ----------

export interface Style {
  id: string;
  name: string;
  slug: string;
  category: string;
  previewUrl: string;
  isPremium: boolean;
  sortOrder: number;
}

/**
 * Fetch available styles from Firestore.
 */
export async function getStyles(): Promise<Style[]> {
  const q = query(collection(db, 'styles'), orderBy('sortOrder'));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as Style);
}

// ---------- Creations ----------

export interface Creation {
  id: string;
  type: 'image' | 'video';
  status: 'pending' | 'generating' | 'completed' | 'failed';
  originalPhotoUrl: string;
  resultUrl: string;
  thumbnailUrl: string;
  styleId: string;
  createdAt: any;
  isFavorite: boolean;
}

/**
 * Save a creation record to Firestore.
 */
export async function saveCreation(creation: Omit<Creation, 'id' | 'createdAt'>): Promise<string> {
  const user = getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  const creationRef = doc(collection(db, `users/${user.uid}/creations`));
  await setDoc(creationRef, {
    ...creation,
    createdAt: serverTimestamp(),
  });
  return creationRef.id;
}

/**
 * Fetch user's creations, newest first.
 */
export async function getCreations(): Promise<Creation[]> {
  const user = getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  const q = query(
    collection(db, `users/${user.uid}/creations`),
    orderBy('createdAt', 'desc')
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as Creation);
}

/**
 * Toggle favorite status on a creation.
 */
export async function toggleFavorite(creationId: string, isFavorite: boolean): Promise<void> {
  const user = getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  const creationRef = doc(db, `users/${user.uid}/creations/${creationId}`);
  await updateDoc(creationRef, { isFavorite });
}
