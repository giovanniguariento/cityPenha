import { inject, Injectable, InjectionToken, PLATFORM_ID } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import {
  Auth,
  createUserWithEmailAndPassword,
  FacebookAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  sendPasswordResetEmail as firebaseSendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  user,
  User,
  UserCredential,
} from '@angular/fire/auth';
import { Observable, of } from 'rxjs';

const firebaseAuthApi = () => ({
  createUserWithEmailAndPassword,
  sendPasswordResetEmail: firebaseSendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
});

export type FirebaseAuthApi = ReturnType<typeof firebaseAuthApi>;

/** Firebase Auth modular functions used by {@link AuthService}; overridable in unit tests. */
export const FIREBASE_AUTH_API = new InjectionToken<FirebaseAuthApi>('FIREBASE_AUTH_API', {
  providedIn: 'root',
  factory: firebaseAuthApi,
});

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly auth: Auth = inject(Auth);
  private readonly fb = inject(FIREBASE_AUTH_API);
  readonly user$: Observable<User | null>;

  constructor() {
    this.user$ = isPlatformServer(inject(PLATFORM_ID)) ? of(null) : user(this.auth);
  }

  async loginWithGoogle(): Promise<UserCredential> {
    const provider = new GoogleAuthProvider();
    try {
      const authentication = await this.fb.signInWithPopup(this.auth, provider);
      const user = authentication.user;
      if (!user) {
        throw new Error('Google-Login error: No user returned');
      }
      return authentication;
    } catch (error) {
      throw error;
    }
  }

  async loginWithFacebook(): Promise<UserCredential> {
    const provider = new FacebookAuthProvider();
    try {
      const authentication = await this.fb.signInWithPopup(this.auth, provider);
      const user = authentication.user;
      if (!user) {
        throw new Error('Facebook-Login error: No user returned');
      }
      return authentication;
    } catch (error) {
      throw error;
    }
  }

  async loginWithApple(): Promise<UserCredential> {
    const provider = new OAuthProvider('apple.com');
    try {
      const authentication = await this.fb.signInWithPopup(this.auth, provider);
      const user = authentication.user;
      if (!user) {
        throw new Error('Apple-Login error: No user returned');
      }
      return authentication;
    } catch (error) {
      throw error;
    }
  }

  async loginWithEmail(email: string, password: string): Promise<UserCredential> {
    return this.fb.signInWithEmailAndPassword(this.auth, email.trim(), password);
  }

  async sendPasswordResetEmail(email: string): Promise<void> {
    await this.fb.sendPasswordResetEmail(this.auth, email.trim());
  }

  async signUpWithEmail(
    email: string,
    password: string,
    displayName: string
  ): Promise<UserCredential> {
    const credential = await this.fb.createUserWithEmailAndPassword(
      this.auth,
      email.trim(),
      password
    );
    await this.fb.updateProfile(credential.user, { displayName: displayName.trim() });
    return credential;
  }

  async updatePhotoUrl(photoURL: string): Promise<void> {
    const user = this.auth.currentUser;
    if (!user) {
      throw new Error('Not authenticated');
    }
    await this.fb.updateProfile(user, { photoURL });
  }

  async logout(): Promise<void> {
    try {
      localStorage.removeItem('userId');
    } catch {
      // ignore storage errors
    }
    return await this.fb.signOut(this.auth);
  }
}
