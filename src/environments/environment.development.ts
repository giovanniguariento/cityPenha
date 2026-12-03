import { firebaseConfigLocal } from './firebase.config';

export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000',
  assetVersion: '',
  siteUrl: 'https://citypenhadigital.com.br',
  useAuthEmulator: false,
  firebase: firebaseConfigLocal,
};
