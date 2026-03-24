// Firebase configuration using CDN
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-analytics.js";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyARgxKdZfUyQnvLFRrhY0okgRoxHJwaloA",
  authDomain: "labarramenu.firebaseapp.com",
  projectId: "labarramenu",
  storageBucket: "labarramenu.firebasestorage.app",
  messagingSenderId: "49718696437",
  appId: "1:49718696437:web:fa0b367069d52a4b2de8bc",
  measurementId: "G-6JWV5WJRD1"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const analytics = getAnalytics(app);
