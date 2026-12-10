import { InjectionToken, Provider } from '@angular/core';
import { Auth, getAuth } from 'firebase/auth';
import { FirebaseOptions, getApp, getApps, initializeApp } from 'firebase/app';
import { environment } from '../../../environments/environment';

export const FIREBASE_AUTH = new InjectionToken<Auth>('FIREBASE_AUTH');

export function createFirebaseAuth(): Auth {
  const config = environment.firebase as FirebaseOptions;
  const hasPlaceholder = Object.values(config).some(
    (value) => typeof value !== 'string' || !value.trim() || value.startsWith('__SET_FIREBASE_'),
  );

  if (hasPlaceholder) {
    throw new Error('Firebase web configuration is missing. Set the Firebase values in the Angular environment before running FlowBoard.');
  }

  const app = getApps().some(({ name }) => name === '[DEFAULT]')
    ? getApp()
    : initializeApp(config);
  return getAuth(app);
}

export const firebaseAuthProvider: Provider = {
  provide: FIREBASE_AUTH,
  useFactory: createFirebaseAuth,
};
