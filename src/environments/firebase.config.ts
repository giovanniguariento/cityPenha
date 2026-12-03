export interface AppFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  projectNumber?: string;
}

/** Firebase web app used by `ng serve` and other non-production builds. */
export const firebaseConfigLocal: AppFirebaseConfig = {
  apiKey: 'AIzaSyD0LfWjCrt5v1dDGGQMS8Qpe8tcUQPfMTs',
  authDomain: 'citypenha.firebaseapp.com',
  projectId: 'citypenha',
  storageBucket: 'citypenha.firebasestorage.app',
  messagingSenderId: '771190117440',
  appId: '1:771190117440:web:df15e21d9dd4914bf2fba5',
  projectNumber: '771190117440',
};

/** Firebase web app shipped by the production build. */
export const firebaseConfigProd: AppFirebaseConfig = {
  apiKey: 'AIzaSyBpptYiBk1xbODoBNcz2gwYEdWaswuU08k',
  authDomain: 'citypenha-app.firebaseapp.com',
  projectId: 'citypenha-app',
  storageBucket: 'citypenha-app.firebasestorage.app',
  messagingSenderId: '232056034622',
  appId: '1:232056034622:web:13c55e536f3624fff3086f',
  measurementId: 'G-P559NKCL9L',
};
