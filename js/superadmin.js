import { auth, db, getFirebaseErrorMessage, serverTimestamp } from "./firebase-config.js";
import { collection, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { createRestaurantRecord, generateRestaurantId, getUserProfile, isRestaurantIdAvailable, sanitizeRestaurantId, slugify, updateRestaurantStatus } from "./saas.js";

const $ = (id) => document.getElementById(id);
const refs = {
  loginScreen: $("superadmin-login"), dashboard: $("superadmin-dashboard"), loginForm: $("superadmin-login-form"), emailInput: $("superadmin-email"), passwordInput: $("superadmin-password"), feedback: $("superadmin-feedback"), logoutBtn: $("superadmin-logout-btn"),
  stats: $("superadmin-stats"), requestsList: $("superadmin-requests-list"), restaurantsList: $("superadmin-tenants-list"), toast: $("toast"), toastIcon: $("toast-icon"), toastMessage: $("toast-message"),
  editModal: $("edit-tenant-modal"), editForm: $("edit-tenant-form"), editId: $("edit-tenant-id"), editOriginalSlug: $("edit-tenant-original-slug"), editName: $("edit-tenant-name"), editSlug: $("edit-tenant-slug"), cancelEditBtn: $("cancel-edit-tenant")
};

const state = { restaurants: [], unsubscribers: [] };
const esc = (v) => String(v || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));

function toast(message, type = "success") {
  refs.toastMessage.textContent = message;
  refs.toastIcon.textContent = type === "success" ? "OK" : "!";
  refs.toast.className = `toast ${type}`;
  refs.toast.classList.remove("hidden");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => refs.toast.classList.add("hidden"), 2600);
}

function feedback(message = "", type = "error") {
  refs.feedback.textContent = message;
  refs.feedback.className = message ? `auth-feedback ${type}` : "auth-feedback hidden";
}

function ensureCreateSection() {
  if (document.getElementById("create-restaurant-form")) return;
  const section = document.createElement("section");
  section.className = "view-panel";
  section.style.marginTop = "18px";
  section.innerHTML = `
    <div class="panel-header">
      <div>
        <h2>Crear restaurante</h2>
        <p class="panel-intro">Genera un nuevo restaurantId y deja listo el tenant para SaaS.</p>
      </div>
    </div>
    <form id="create-restaurant-form" class="superadmin-create-form">
      <div class="form-grid">
        <div class="form-group">
          <label>Nombre del restaurante</label>
          <input type="text" id="create-restaurant-name" required>
        </div>
        <div class="form-group">
          <label>restaurantId</label>
          <input type="text" id="create-restaurant-id" required>
        </div>
      </div>
      <div class="modal-actions" style="border-top:none; padding-top:0; margin-top:0;">
        <button type="button" id="generate-restaurant-id" class="btn-secondary">Generar ID</button>
        <button type="submit" class="btn-primary">Crear restaurante</button>
      </div>
    </form>
  `;
  refs.dashboard.querySelector("main")?.prepend(section);
}

function clearSubs() {
  state.unsubscribers.forEach((u) => u?.());
  state.unsubscribers = [];
}

function stats() {
  const pending = state.restaurants.filter((r) => r.status === "pending").length;
  const active = state.restaurants.filter((r) => !r.status || r.status === "active").length;
  const suspended = state.restaurants.filter((r) => r.status === "suspended").length;
  const archived = state.restaurants.filter((r) => r.status === "archived").length;
  refs.stats.innerHTML = `
    <article class="superadmin-stat-card"><strong>${pending}</strong><span>Pendientes</span></article>
    <article class="superadmin-stat-card"><strong>${active}</strong><span>Activos</span></article>
    <article class="superadmin-stat-card"><strong>${suspended}</strong><span>Suspendidos</span></article>
    <article class="superadmin-stat-card"><strong>${archived}</strong><span>Archivados</span></article>
  `;
}

function chip(status = "active") {
  const tone = { pending: "warning", active: "success", suspended: "warning", archived: "neutral" }[status] || "neutral";
  return `<span class="status-chip ${tone}">${status}</span>`;
}

function renderLists() {
  const pending = state.restaurants.filter((r) => r.status === "pending");
  const managed = state.restaurants.filter((r) => r.status !== "pending");

  refs.requestsList.innerHTML = pending.length ? "" : '<article class="admin-item-card"><div class="admin-item-metadata"><strong>Sin pendientes</strong><p>No hay restaurantes pendientes de revision.</p></div></article>';
  pending.forEach((r) => {
    const card = document.createElement("article");
    card.className = "admin-item-card";
    card.innerHTML = `<div class="admin-item-metadata"><div class="superadmin-card-head"><strong>${esc(r.name)}</strong>${chip("pending")}</div><p><strong>ID:</strong> ${esc(r.id)}</p><p><strong>Owner:</strong> ${esc(r.ownerEmail || "Sin correo")}</p></div><div class="superadmin-actions"><button class="btn-primary" data-action="status" data-id="${r.id}" data-status="active">Aprobar</button><button class="btn-secondary" data-action="status" data-id="${r.id}" data-status="archived">Archivar</button></div>`;
    refs.requestsList.appendChild(card);
  });

  refs.restaurantsList.innerHTML = managed.length ? "" : '<article class="admin-item-card"><div class="admin-item-metadata"><strong>Sin restaurantes</strong><p>Los restaurantes creados apareceran aqui.</p></div></article>';
  managed.forEach((r) => {
    const card = document.createElement("article");
    card.className = "admin-item-card";
    card.innerHTML = `<div class="admin-item-metadata"><div class="superadmin-card-head"><strong>${esc(r.name)}</strong>${chip(r.status || "active")}</div><p><strong>ID:</strong> ${esc(r.id)}</p><p><strong>Slug:</strong> ${esc(r.slug || "")}</p><p><strong>Owner:</strong> ${esc(r.ownerEmail || "Sin correo")}</p></div><div class="superadmin-actions"><button class="btn-primary" data-action="edit" data-id="${r.id}">Editar</button><button class="btn-secondary" data-action="status" data-id="${r.id}" data-status="active">Activar</button><button class="btn-secondary" data-action="status" data-id="${r.id}" data-status="suspended">Suspender</button><button class="btn-secondary" data-action="status" data-id="${r.id}" data-status="archived">Archivar</button></div>`;
    refs.restaurantsList.appendChild(card);
  });
}

function subscribeRestaurants() {
  clearSubs();
  state.unsubscribers.push(onSnapshot(query(collection(db, "restaurants"), orderBy("name")), (snapshot) => {
    state.restaurants = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    stats();
    renderLists();
  }, (error) => toast(getFirebaseErrorMessage(error, "No se pudieron cargar los restaurantes."), "error")));
}

function openEdit(id) {
  const restaurant = state.restaurants.find((item) => item.id === id);
  if (!restaurant) return;
  refs.editId.value = restaurant.id;
  refs.editOriginalSlug.value = restaurant.slug || "";
  refs.editName.value = restaurant.name || "";
  refs.editSlug.value = restaurant.slug || "";
  refs.editModal.classList.remove("hidden");
}

function closeEdit() {
  refs.editModal.classList.add("hidden");
  refs.editForm.reset();
}

async function login(e) {
  e.preventDefault();
  feedback("");
  try {
    await signInWithEmailAndPassword(auth, refs.emailInput.value.trim(), refs.passwordInput.value);
  } catch (error) {
    const message = getFirebaseErrorMessage(error, "No se pudo iniciar sesion.");
    feedback(message);
    toast(message, "error");
  }
}

async function createRestaurant(e) {
  e.preventDefault();
  const name = document.getElementById("create-restaurant-name")?.value.trim() || "";
  const restaurantId = sanitizeRestaurantId(document.getElementById("create-restaurant-id")?.value || "");
  if (!name || !restaurantId) return toast("Completa nombre y restaurantId.", "error");
  try {
    if (!(await isRestaurantIdAvailable(restaurantId))) throw new Error("Ese restaurantId ya existe.");
    await createRestaurantRecord({ restaurantId, name, status: "active" });
    e.target.reset();
    toast("Restaurante creado.");
  } catch (error) {
    toast(getFirebaseErrorMessage(error, error?.message || "No se pudo crear el restaurante."), "error");
  }
}

async function saveEdit(e) {
  e.preventDefault();
  const id = refs.editId.value;
  const name = refs.editName.value.trim();
  const slug = slugify(refs.editSlug.value);
  if (!id || !name || !slug) return toast("Completa nombre y slug.", "error");
  try {
    await updateDoc(doc(db, "restaurants", id), { name, slug, updatedAt: serverTimestamp() });
    toast("Restaurante actualizado.");
    closeEdit();
  } catch (error) {
    toast(getFirebaseErrorMessage(error, "No se pudo actualizar el restaurante."), "error");
  }
}

async function dashboardActions(e) {
  const button = e.target.closest("[data-action]");
  if (!button) return;
  const { action, id, status } = button.dataset;
  try {
    if (action === "status") {
      await updateRestaurantStatus(id, status);
      toast("Estado actualizado.");
    } else if (action === "edit") {
      openEdit(id);
    }
  } catch (error) {
    toast(getFirebaseErrorMessage(error, "No se pudo completar la accion."), "error");
  }
}

function bindDashboard() {
  ensureCreateSection();
  document.getElementById("create-restaurant-form")?.addEventListener("submit", createRestaurant);
  document.getElementById("generate-restaurant-id")?.addEventListener("click", () => {
    const name = document.getElementById("create-restaurant-name")?.value || "";
    document.getElementById("create-restaurant-id").value = generateRestaurantId(name);
  });
  refs.requestsList.addEventListener("click", dashboardActions);
  refs.restaurantsList.addEventListener("click", dashboardActions);
  refs.editForm.addEventListener("submit", saveEdit);
  refs.cancelEditBtn.addEventListener("click", closeEdit);
}

function init() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw-admin.js").catch(() => {});
  }
  refs.loginForm.addEventListener("submit", login);
  refs.logoutBtn.addEventListener("click", async () => { clearSubs(); await signOut(auth); });
  bindDashboard();

  onAuthStateChanged(auth, async (user) => {
    clearSubs();
    if (!user) {
      refs.dashboard.classList.add("hidden");
      refs.loginScreen.classList.remove("hidden");
      return;
    }
    try {
      const profile = await getUserProfile(user.uid);
      if (profile?.role !== "superadmin") throw new Error("Tu cuenta no tiene permisos de superadmin.");
      refs.loginScreen.classList.add("hidden");
      refs.dashboard.classList.remove("hidden");
      subscribeRestaurants();
    } catch (error) {
      toast(getFirebaseErrorMessage(error, error?.message || "Acceso denegado."), "error");
      await signOut(auth);
    }
  });
}

init();
