import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

function readEnv(keyBase) {
  const vite = typeof import.meta !== "undefined" ? import.meta.env : undefined;
  const v = vite?.[`VITE_${keyBase}`];
  if (v) return v;
  if (typeof process !== "undefined" && process.env) {
    return process.env[`REACT_APP_${keyBase}`];
  }
  return undefined;
}

const cfg = {
  apiKey: readEnv("FIREBASE_API_KEY"),
  authDomain: readEnv("FIREBASE_AUTH_DOMAIN"),
  projectId: readEnv("FIREBASE_PROJECT_ID"),
  storageBucket: readEnv("FIREBASE_STORAGE_BUCKET"),
  messagingSenderId: readEnv("FIREBASE_MESSAGING_SENDER_ID"),
  appId: readEnv("FIREBASE_APP_ID"),
};

const missing = Object.entries(cfg).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(
    "[@guitartech/firebase] Variáveis de ambiente em falta:",
    missing.join(", "),
    "\nDefine-as na app (VITE_*) e reinicia o dev server."
  );
  throw new Error("Config Firebase incompleta.");
}

const app = getApps().length ? getApp() : initializeApp(cfg);

export const firebaseApp = app;
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Opcional: útil para confirmar que só existe 1 app/1 SDK
if (typeof window !== "undefined") {
  console.debug(
    "Firebase OK — app:",
    app.name,
    "projectId:",
    cfg.projectId
  );
}
