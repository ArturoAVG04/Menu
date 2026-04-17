import { auth, db, serverTimestamp } from "./firebase-config.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const CACHE_PREFIX = "bmenu-cache";
const LAST_RESTAURANT_KEY = "bmenu:last-restaurant-id";

export function slugify(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function sanitizeRestaurantId(value) {
  return String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 60);
}

export function generateRestaurantId(name = "") {
  const base = sanitizeRestaurantId(slugify(name).replace(/-/g, "_")) || "restaurant";
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base}_${suffix}`;
}

export function getCacheKey(section, restaurantId) {
  return `${CACHE_PREFIX}:${section}:${restaurantId}`;
}

export function readCache(section, restaurantId, fallback = null) {
  if (!restaurantId) return fallback;
  try {
    const raw = localStorage.getItem(getCacheKey(section, restaurantId));
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (error) {
    console.warn("No se pudo leer cache local:", error);
    return fallback;
  }
}

export function writeCache(section, restaurantId, value) {
  if (!restaurantId) return;
  try {
    localStorage.setItem(getCacheKey(section, restaurantId), JSON.stringify(value));
  } catch (error) {
    console.warn("No se pudo guardar cache local:", error);
  }
}

export function removeCache(section, restaurantId) {
  if (!restaurantId) return;
  try {
    localStorage.removeItem(getCacheKey(section, restaurantId));
  } catch (error) {
    console.warn("No se pudo limpiar cache local:", error);
  }
}

export function rememberRestaurantId(restaurantId) {
  if (!restaurantId) return;
  try {
    localStorage.setItem(LAST_RESTAURANT_KEY, restaurantId);
  } catch (error) {
    console.warn("No se pudo guardar el ultimo restaurantId:", error);
  }
}

export function getRememberedRestaurantId() {
  try {
    return sanitizeRestaurantId(localStorage.getItem(LAST_RESTAURANT_KEY) || "");
  } catch (error) {
    return "";
  }
}

export function getRestaurantDocRef(restaurantId) {
  return doc(db, "restaurants", restaurantId);
}

export function getRestaurantCollectionRef(restaurantId, collectionName) {
  return collection(db, "restaurants", restaurantId, collectionName);
}

export function getRestaurantItemRef(restaurantId, collectionName, docId) {
  return doc(db, "restaurants", restaurantId, collectionName, docId);
}

export function buildRestaurantMenuUrl(restaurantId) {
  const url = new URL(window.location.origin + window.location.pathname.replace(/admin\.html?$/i, "index.html"));
  url.searchParams.set("r", restaurantId);
  return url.toString();
}

export function normalizeRestaurant(id, data = {}) {
  return {
    id: sanitizeRestaurantId(id),
    name: String(data.name || "Restaurante").trim(),
    slug: slugify(data.slug || data.name || id),
    ownerUid: data.ownerUid || "",
    ownerEmail: data.ownerEmail || "",
    status: data.status || "active",
    phone: data.phone || "",
    socials: data.socials || "",
    location: data.location || "",
    hours: data.hours || "",
    banner: data.banner || "",
    hasMultipleBranches: Boolean(data.hasMultipleBranches),
    theme: data.theme === "dark" ? "dark" : "light",
    primaryColor: data.primaryColor || "#c2410c",
    accentColor: data.accentColor || "#0f766e",
    radius: data.radius || "20px",
    font: data.font || "'Outfit', sans-serif",
    cardStyle: data.cardStyle || "shadow",
    layout: data.layout || "grid",
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null
  };
}

export function normalizeBranch(id, data = {}) {
  return {
    id,
    name: String(data.name || "Sucursal principal").trim(),
    address: data.address || "",
    phone: data.phone || "",
    socials: data.socials || "",
    image: data.image || "",
    banner: data.banner || "",
    order: Number.isFinite(Number(data.order)) ? Number(data.order) : 0,
    updatedAt: data.updatedAt || null
  };
}

export function normalizeMenuItem(id, data = {}) {
  return {
    id,
    name: String(data.name || "").trim(),
    description: data.description || "",
    price: Number.isFinite(Number(data.price)) ? Number(data.price) : 0,
    category: String(data.category || "General").trim() || "General",
    available: data.available !== false,
    image: data.image || "",
    branchIds: Array.isArray(data.branchIds) ? data.branchIds.filter(Boolean) : [],
    order: Number.isFinite(Number(data.order)) ? Number(data.order) : 0,
    updatedAt: data.updatedAt || null
  };
}

export function sortByOrderThenName(items) {
  return [...(items || [])].sort((a, b) => {
    const orderDiff = (Number(a?.order) || 0) - (Number(b?.order) || 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a?.name || "").localeCompare(String(b?.name || ""), "es");
  });
}

export async function getUserProfile(uid) {
  if (!uid) return null;
  const snapshot = await getDoc(doc(db, "users", uid));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function getRestaurantById(restaurantId) {
  if (!restaurantId) return null;
  const snapshot = await getDoc(getRestaurantDocRef(restaurantId));
  return snapshot.exists() ? normalizeRestaurant(snapshot.id, snapshot.data()) : null;
}

export async function getRestaurantBySlug(slug) {
  const normalizedSlug = slugify(slug);
  if (!normalizedSlug) return null;

  const snapshot = await getDocs(
    query(collection(db, "restaurants"), where("slug", "==", normalizedSlug), limit(1))
  );

  if (snapshot.empty) return null;
  const item = snapshot.docs[0];
  return normalizeRestaurant(item.id, item.data());
}

export async function resolveRestaurantIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const directId = sanitizeRestaurantId(params.get("r") || params.get("restaurantId") || "");
  if (directId) {
    rememberRestaurantId(directId);
    return directId;
  }

  const slug = params.get("tenant") || params.get("slug") || "";
  if (slug) {
    const restaurant = await getRestaurantBySlug(slug);
    if (restaurant?.id) {
      rememberRestaurantId(restaurant.id);
      return restaurant.id;
    }
  }

  return "";
}

export async function listActiveRestaurants() {
  const snapshot = await getDocs(query(collection(db, "restaurants"), where("status", "==", "active")));
  return snapshot.docs
    .map((item) => normalizeRestaurant(item.id, item.data()))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export async function isRestaurantIdAvailable(restaurantId, ignoreRestaurantId = "") {
  const normalizedId = sanitizeRestaurantId(restaurantId);
  if (!normalizedId) return false;
  if (normalizedId === ignoreRestaurantId) return true;
  const snapshot = await getDoc(getRestaurantDocRef(normalizedId));
  return !snapshot.exists();
}

export async function createRestaurantRecord({
  restaurantId,
  name,
  ownerUid = "",
  ownerEmail = "",
  status = "active"
}) {
  const finalRestaurantId = sanitizeRestaurantId(restaurantId) || generateRestaurantId(name);
  const restaurantRef = getRestaurantDocRef(finalRestaurantId);
  const restaurantSnapshot = await getDoc(restaurantRef);

  if (restaurantSnapshot.exists()) {
    throw new Error("Ese restaurantId ya existe.");
  }

  const payload = normalizeRestaurant(finalRestaurantId, {
    name,
    slug: slugify(name || finalRestaurantId),
    ownerUid,
    ownerEmail,
    status,
    hasMultipleBranches: false,
    theme: "light",
    primaryColor: "#c2410c",
    accentColor: "#0f766e",
    radius: "20px",
    font: "'Outfit', sans-serif",
    cardStyle: "shadow",
    layout: "grid"
  });

  await setDoc(restaurantRef, {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await setDoc(doc(db, "restaurants", finalRestaurantId, "branches", "main"), {
    name: "Sucursal principal",
    address: "",
    phone: "",
    socials: "",
    image: "",
    banner: "",
    order: 0,
    updatedAt: serverTimestamp()
  });

  return finalRestaurantId;
}

export async function createRestaurantForUser({
  uid,
  email,
  businessName,
  restaurantIdInput = ""
}) {
  const requestedId = sanitizeRestaurantId(restaurantIdInput) || generateRestaurantId(businessName);
  const restaurantId = await createRestaurantRecord({
    restaurantId: requestedId,
    name: businessName,
    ownerUid: uid,
    ownerEmail: email,
    status: "active"
  });

  await setDoc(
    doc(db, "users", uid),
    {
      email,
      role: "owner",
      restaurantId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  return restaurantId;
}

export async function getSignedInUserContext() {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;

  const profile = await getUserProfile(currentUser.uid);
  if (profile?.restaurantId) {
    return {
      user: currentUser,
      role: profile.role || "",
      restaurantId: profile.restaurantId
    };
  }

  const ownerRestaurants = await getDocs(
    query(collection(db, "restaurants"), where("ownerUid", "==", currentUser.uid), limit(1))
  );

  if (ownerRestaurants.empty) {
    return {
      user: currentUser,
      role: profile?.role || "",
      restaurantId: ""
    };
  }

  const restaurant = ownerRestaurants.docs[0];
  return {
    user: currentUser,
    role: profile?.role || "owner",
    restaurantId: restaurant.id
  };
}

export async function updateRestaurantStatus(restaurantId, status) {
  await updateDoc(getRestaurantDocRef(restaurantId), {
    status,
    updatedAt: serverTimestamp()
  });
}
