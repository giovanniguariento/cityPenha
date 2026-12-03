import { environment as defaultEnvironment } from './environment';
import { environment as developmentEnvironment } from './environment.development';
import { environment as e2eEnvironment } from './environment.e2e';
import { environment as prodEnvironment } from './environment.prod';
import { firebaseConfigLocal, firebaseConfigProd } from './firebase.config';

describe('firebase config by environment', () => {
  it('uses the citypenha project outside production', () => {
    expect(defaultEnvironment.firebase).toEqual(firebaseConfigLocal);
    expect(developmentEnvironment.firebase).toEqual(firebaseConfigLocal);
    expect(e2eEnvironment.firebase).toEqual(firebaseConfigLocal);
    expect(firebaseConfigLocal.projectId).toBe('citypenha');
    expect(firebaseConfigLocal.appId).toBe('1:771190117440:web:df15e21d9dd4914bf2fba5');
    expect(firebaseConfigLocal.authDomain).toBe('citypenha.firebaseapp.com');
  });

  it('keeps the current citypenha-app project for production', () => {
    expect(prodEnvironment.firebase).toEqual(firebaseConfigProd);
    expect(firebaseConfigProd.projectId).toBe('citypenha-app');
    expect(firebaseConfigProd.appId).toBe('1:232056034622:web:13c55e536f3624fff3086f');
    expect(firebaseConfigProd.measurementId).toBe('G-P559NKCL9L');
  });
});
