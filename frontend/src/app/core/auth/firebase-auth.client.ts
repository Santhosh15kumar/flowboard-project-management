import { Injectable, inject } from '@angular/core';
import {
  Auth,
  Unsubscribe,
  User,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import { FIREBASE_AUTH } from './firebase-auth.token';

@Injectable({ providedIn: 'root' })
export class FirebaseAuthClient {
  private readonly auth: Auth = inject(FIREBASE_AUTH);

  get currentUser(): User | null {
    return this.auth.currentUser;
  }

  setSessionPersistence(): Promise<void> {
    return setPersistence(this.auth, browserSessionPersistence);
  }

  observeAuthState(
    next: (user: User | null) => void,
    error: (reason: Error) => void,
  ): Unsubscribe {
    return onAuthStateChanged(this.auth, next, error);
  }

  async register(email: string, password: string, name: string): Promise<User> {
    const credential = await createUserWithEmailAndPassword(this.auth, email, password);
    await updateProfile(credential.user, { displayName: name });
    await credential.user.getIdToken(true);
    return credential.user;
  }

  async login(email: string, password: string): Promise<User> {
    const credential = await signInWithEmailAndPassword(this.auth, email, password);
    return credential.user;
  }

  sendVerificationEmail(user: User): Promise<void> {
    return sendEmailVerification(user);
  }

  logout(): Promise<void> {
    return signOut(this.auth);
  }

  getIdToken(forceRefresh = false): Promise<string | null> {
    return this.auth.currentUser?.getIdToken(forceRefresh) ?? Promise.resolve(null);
  }
}
