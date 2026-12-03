import { firebaseConfigProd } from './firebase.config';

export const environment = {
  production: true,
  apiUrl: '__API_URL__',
  assetVersion: '__ASSET_VERSION__',
  siteUrl: '__SITE_URL__',
  useAuthEmulator: false,
  firebase: firebaseConfigProd,
};
