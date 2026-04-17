import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyARgxKdZfUyQnvLFRrhY0okgRoxHJwaloA",
  authDomain: "labarramenu.firebaseapp.com",
  projectId: "labarramenu",
  storageBucket: "labarramenu.firebasestorage.app",
  messagingSenderId: "49718696437",
  appId: "1:49718696437:web:fa0b367069d52a4b2de8bc",
  measurementId: "G-6JWV5WJRD1"
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

setPersistence(auth, browserLocalPersistence).catch((error) => {
  console.warn("No se pudo activar la persistencia de sesion:", error?.code || error?.message || error);
});

export function getFirebaseErrorMessage(error, fallback = "Ocurrio un error inesperado.") {
  const code = error?.code || "";
  const messages = {
    "auth/email-already-in-use": "Ese correo ya esta registrado.",
    "auth/invalid-credential": "El correo o la contrasena no son validos.",
    "auth/invalid-email": "El correo no tiene un formato valido.",
    "auth/missing-password": "Escribe una contrasena.",
    "auth/network-request-failed": "No se pudo conectar con Firebase.",
    "auth/too-many-requests": "Demasiados intentos. Intenta otra vez en un momento.",
    "auth/user-disabled": "Esta cuenta fue deshabilitada.",
    "auth/user-not-found": "No existe una cuenta con ese correo.",
    "auth/weak-password": "La contrasena debe tener al menos 6 caracteres.",
    "auth/wrong-password": "La contrasena es incorrecta.",
    "failed-precondition": "Firebase no pudo inicializarse correctamente.",
    "not-found": "No se encontro la informacion solicitada.",
    "permission-denied": "No tienes permisos para realizar esta accion.",
    "unavailable": "Firestore no esta disponible en este momento."
  };

  return messages[code] || error?.message || fallback;
}

export { serverTimestamp };
