import {
  initializeApp,
  getApps
} from "firebase/app";

import {
  getAuth,
  setPersistence,
  inMemoryPersistence
} from "firebase/auth";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: "beauty-ecommerce-2ee01.firebaseapp.com",
  projectId: "beauty-ecommerce-2ee01",
  storageBucket: "beauty-ecommerce-2ee01.firebasestorage.app",
  messagingSenderId: "154003209728",
  appId: "1:154003209728:web:7c94dff500225e811ca2e5"
};

const APP_NAME = "beauty-phone-verification";

export async function getPhoneAuth() {
  if (!firebaseConfig.apiKey) {
    throw new Error("Phone verification is not configured.");
  }

  const app = getApps().find(
    item => item.name === APP_NAME
  ) || initializeApp(firebaseConfig, APP_NAME);

  const auth = getAuth(app);

  await setPersistence(auth, inMemoryPersistence);

  return auth;
}
