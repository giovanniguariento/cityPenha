import { firebaseConfigLocal } from './firebase.config';

export const environment = {
  production: true,
  apiUrl: 'http://api.local/api/',
  assetVersion: '',
  siteUrl: 'https://citypenhadigital.com.br',
  useAuthEmulator: false,
  firebase: firebaseConfigLocal,
};
