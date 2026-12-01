import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth, GoogleAuthProvider, User, UserCredential } from '@angular/fire/auth';
import { firstValueFrom } from 'rxjs';

import { AuthService, FIREBASE_AUTH_API, FirebaseAuthApi } from './auth.service';

function credential(uid = 'fb-1'): UserCredential {
  return { user: { uid, email: 'a@test.com' } as User } as UserCredential;
}

describe('AuthService', () => {
  let service: AuthService;
  let fb: jasmine.SpyObj<FirebaseAuthApi>;
  let authState: { currentUser: User | null };
  let auth: Auth;

  beforeEach(() => {
    fb = jasmine.createSpyObj<FirebaseAuthApi>('FirebaseAuthApi', [
      'createUserWithEmailAndPassword',
      'sendPasswordResetEmail',
      'signInWithEmailAndPassword',
      'signInWithPopup',
      'signOut',
      'updateProfile',
    ]);
    fb.sendPasswordResetEmail.and.resolveTo();
    fb.signOut.and.resolveTo();
    fb.updateProfile.and.resolveTo();
    authState = { currentUser: null };
    auth = authState as unknown as Auth;

    TestBed.configureTestingModule({
      providers: [
        // Skip Firebase `user(auth)` subscription in unit tests.
        { provide: PLATFORM_ID, useValue: 'server' },
        { provide: Auth, useValue: auth },
        { provide: FIREBASE_AUTH_API, useValue: fb },
      ],
    });
    service = TestBed.inject(AuthService);
    localStorage.removeItem('userId');
  });

  it('exposes a null user$ on the server without touching Firebase', async () => {
    expect(await firstValueFrom(service.user$)).toBeNull();
  });

  describe('loginWithEmail', () => {
    it('trims the email, keeps the password verbatim, and returns the Firebase credential', async () => {
      const cred = credential();
      fb.signInWithEmailAndPassword.and.resolveTo(cred);

      await expectAsync(service.loginWithEmail('  a@test.com ', ' pass word ')).toBeResolvedTo(cred);
      expect(fb.signInWithEmailAndPassword).toHaveBeenCalledOnceWith(auth, 'a@test.com', ' pass word ');
    });

    it('propagates Firebase errors unchanged', async () => {
      const err = { code: 'auth/wrong-password' };
      fb.signInWithEmailAndPassword.and.rejectWith(err);

      await expectAsync(service.loginWithEmail('a@test.com', 'bad')).toBeRejectedWith(err);
    });
  });

  describe('loginWithGoogle', () => {
    it('signs in with a GoogleAuthProvider popup', async () => {
      const cred = credential();
      fb.signInWithPopup.and.resolveTo(cred);

      await expectAsync(service.loginWithGoogle()).toBeResolvedTo(cred);
      const [passedAuth, provider] = fb.signInWithPopup.calls.mostRecent().args;
      expect(passedAuth).toBe(auth);
      expect(provider).toEqual(jasmine.any(GoogleAuthProvider));
    });

    it('rejects when Firebase returns no user', async () => {
      fb.signInWithPopup.and.resolveTo({ user: null } as unknown as UserCredential);

      await expectAsync(service.loginWithGoogle()).toBeRejectedWithError(
        'Google-Login error: No user returned'
      );
    });

    it('propagates popup errors (e.g. closed by user)', async () => {
      const err = { code: 'auth/popup-closed-by-user' };
      fb.signInWithPopup.and.rejectWith(err);

      await expectAsync(service.loginWithGoogle()).toBeRejectedWith(err);
    });
  });

  describe('signUpWithEmail', () => {
    it('creates the user with a trimmed email, then sets the trimmed displayName', async () => {
      const cred = credential();
      fb.createUserWithEmailAndPassword.and.resolveTo(cred);

      await expectAsync(service.signUpWithEmail(' a@test.com ', 'secret12', '  Alice  ')).toBeResolvedTo(
        cred
      );
      expect(fb.createUserWithEmailAndPassword).toHaveBeenCalledOnceWith(auth, 'a@test.com', 'secret12');
      expect(fb.updateProfile).toHaveBeenCalledOnceWith(cred.user, { displayName: 'Alice' });
    });

    it('does not update the profile when account creation fails', async () => {
      const err = { code: 'auth/email-already-in-use' };
      fb.createUserWithEmailAndPassword.and.rejectWith(err);

      await expectAsync(service.signUpWithEmail('a@test.com', 'secret12', 'Alice')).toBeRejectedWith(err);
      expect(fb.updateProfile).not.toHaveBeenCalled();
    });

    it('propagates updateProfile failures instead of resolving a half-configured account', async () => {
      fb.createUserWithEmailAndPassword.and.resolveTo(credential());
      const err = new Error('profile update failed');
      fb.updateProfile.and.rejectWith(err);

      await expectAsync(service.signUpWithEmail('a@test.com', 'secret12', 'Alice')).toBeRejectedWith(err);
    });
  });

  describe('sendPasswordResetEmail', () => {
    it('sends the reset email to the trimmed address', async () => {
      await service.sendPasswordResetEmail('  a@test.com  ');
      expect(fb.sendPasswordResetEmail).toHaveBeenCalledOnceWith(auth, 'a@test.com');
    });
  });

  describe('updatePhotoUrl', () => {
    it('rejects when nobody is signed in', async () => {
      await expectAsync(service.updatePhotoUrl('https://x/y.png')).toBeRejectedWithError('Not authenticated');
      expect(fb.updateProfile).not.toHaveBeenCalled();
    });

    it('updates the current user photoURL', async () => {
      const current = { uid: 'fb-1' } as User;
      authState.currentUser = current;

      await service.updatePhotoUrl('https://x/y.png');
      expect(fb.updateProfile).toHaveBeenCalledOnceWith(current, { photoURL: 'https://x/y.png' });
    });
  });

  describe('logout', () => {
    it('clears the stored userId and signs out of Firebase', async () => {
      localStorage.setItem('userId', 'user-1');

      await service.logout();

      expect(localStorage.getItem('userId')).toBeNull();
      expect(fb.signOut).toHaveBeenCalledOnceWith(auth);
    });

    it('still signs out when localStorage throws', async () => {
      spyOn(localStorage, 'removeItem').and.throwError('SecurityError');

      await expectAsync(service.logout()).toBeResolved();
      expect(fb.signOut).toHaveBeenCalledOnceWith(auth);
    });

    it('propagates signOut failures after the local userId was already cleared', async () => {
      localStorage.setItem('userId', 'user-1');
      const err = { code: 'auth/network-request-failed' };
      fb.signOut.and.rejectWith(err);

      await expectAsync(service.logout()).toBeRejectedWith(err);
      expect(localStorage.getItem('userId')).toBeNull();
    });
  });
});
