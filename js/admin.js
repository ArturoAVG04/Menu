import { auth, getFirebaseErrorMessage, serverTimestamp } from "./firebase-config.js";
import { addDoc, deleteDoc, onSnapshot, orderBy, query, updateDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { buildRestaurantMenuUrl, createRestaurantForUser, getRestaurantCollectionRef, getRestaurantDocRef, getRestaurantItemRef, getSignedInUserContext, getRestaurantById, isRestaurantIdAvailable, normalizeBranch, normalizeMenuItem, normalizeRestaurant, sanitizeRestaurantId, slugify, sortByOrderThenName, writeCache } from "./saas.js";

const $ = (id) => document.getElementById(id);
const refs = {
  loginScreen: $("login-screen"), adminDashboard: $("admin-dashboard"), loginForm: $("login-form"),
  authSubtitle: $("auth-subtitle"), authSubmitBtn: $("auth-submit-btn"), authToggleBtn: $("toggle-auth-mode"), authFeedback: $("auth-feedback"),
  forgotPasswordBtn: $("forgot-password-btn"), businessNameGroup: $("business-name-group"), businessSlugGroup: $("business-slug-group"),
  emailInput: $("admin-user"), passwordInput: $("admin-password"), businessNameInput: $("business-name"), businessSlugInput: $("business-slug"),
  currentRestaurantTitle: $("current-restaurant-title"), currentTenantSlug: $("current-tenant-slug"), navButtons: document.querySelectorAll(".nav-item[data-view]"),
  viewPanels: document.querySelectorAll(".view-panel"), menuToggleBtn: $("menu-toggle-btn"), closeNavBtn: $("close-nav-btn"), navDrawer: $("admin-nav"), navOverlay: $("admin-nav-overlay"),
  logoutBtn: $("logout-btn"), productsList: $("admin-products-list"), ordersList: $("admin-orders-list"), branchesList: $("admin-branches-list"), branchCheckboxes: $("branch-checkboxes"),
  addProductBtn: $("add-product-btn"), productModal: $("product-modal"), productForm: $("product-form"), cancelModalBtn: $("cancel-modal"), modalTitle: $("modal-title"),
  prodName: $("prod-name"), prodPrice: $("prod-price"), prodDescription: $("prod-description"), prodCategory: $("prod-category"), prodImage: $("prod-image"), prodFile: $("prod-file"), prodPreview: $("prod-preview"), prodUploadStatus: $("prod-upload-status"),
  addBranchBtn: $("add-branch-btn"), branchModal: $("branch-modal"), branchForm: $("branch-form"), branchModalTitle: $("branch-modal-title"), cancelBranchModalBtn: $("cancel-branch-modal"),
  branchName: $("branch-name"), branchAddress: $("branch-address"), branchPhone: $("branch-phone"), branchSocials: $("branch-socials"), branchBanner: $("branch-banner"), branchBannerFile: $("branch-banner-file"), branchBannerPreview: $("branch-banner-preview"), branchBannerStatus: $("branch-banner-status"),
  branchImage: $("branch-image"), branchFile: $("branch-file"), branchPreview: $("branch-preview"), branchUploadStatus: $("branch-upload-status"),
  restaurantInfoForm: $("restaurant-info-form"), restaurantNameInput: $("res-name"), restaurantPhoneInput: $("res-phone"), restaurantSocialsInput: $("res-socials"), restaurantLocationInput: $("res-location"), restaurantHoursInput: $("res-hours"), restaurantBannerInput: $("res-banner"), restaurantBannerFile: $("banner-file"), restaurantBannerPreview: $("banner-preview"), restaurantBannerStatus: $("banner-upload-status"), multipleBranchesInput: $("res-multiple-branches"), branchesManagementSection: $("branches-management-section"),
  stylesForm: $("styles-form"), primaryColorInput: $("primary-color"), accentColorInput: $("accent-color"), radiusInput: $("ui-radius"), fontInput: $("ui-font"), defaultThemeInput: $("default-theme"), cardStyleInput: $("ui-card-style"), layoutInput: $("ui-layout"),
  previewRestaurantName: $("preview-restaurant-name"), previewBranchName: $("preview-branch-name"), previewHeroBg: $("preview-hero-bg"), previewHeroImg: $("preview-hero-img"), previewBody: $("preview-body"),
  tenantMenuLinkInput: $("tenant-menu-link"), copyMenuLinkBtn: $("copy-menu-link-btn"), toast: $("toast"), toastIcon: $("toast-icon"), toastMessage: $("toast-message")
};

const state = { authMode: "signin", restaurantId: "", restaurant: null, products: [], branches: [], orders: [], editProductId: "", editBranchId: "", unsubscribers: [] };
const money = (v) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(v || 0));
const esc = (v) => String(v || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const selectedBranchIds = () => [...refs.branchCheckboxes.querySelectorAll('input:checked')].map((n) => n.value);

function toast(message, type = "success") {
  refs.toastMessage.textContent = message;
  refs.toastIcon.textContent = type === "success" ? "OK" : "!";
  refs.toast.className = `toast ${type}`;
  refs.toast.classList.remove("hidden");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => refs.toast.classList.add("hidden"), 2600);
}

function authError(message, type = "error") {
  refs.authFeedback.textContent = message || "";
  refs.authFeedback.className = message ? `auth-feedback ${type}` : "auth-feedback hidden";
}

function sw() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw-admin.js").catch(() => {});
}

function clearSubs() {
  state.unsubscribers.forEach((u) => u?.());
  state.unsubscribers = [];
}

function nav(open) {
  refs.navDrawer.classList.toggle("is-open", open);
  refs.navOverlay.classList.toggle("hidden", !open);
  document.body.classList.toggle("nav-open", open);
}

function view(name) {
  refs.navButtons.forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  refs.viewPanels.forEach((p) => p.classList.toggle("hidden", p.id !== `view-${name}`));
  nav(false);
}

function imgPreview(node, url) {
  node.classList.toggle("empty", !url);
  node.innerHTML = url ? `<img src="${esc(url)}" alt="preview">` : "";
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
}

async function resolveImage(fileInput, urlInput, statusNode) {
  const directUrl = urlInput?.value?.trim() || "";
  if (directUrl) return directUrl;
  const file = fileInput?.files?.[0];
  if (!file) return "";
  if (statusNode) statusNode.textContent = "Procesando imagen...";
  const result = await fileToDataUrl(file);
  if (statusNode) statusNode.textContent = result ? "Imagen lista." : "";
  return result;
}

function updateHeader() {
  refs.currentRestaurantTitle.textContent = state.restaurant?.name || "Tu espacio";
  refs.currentTenantSlug.textContent = state.restaurantId || "";
  refs.tenantMenuLinkInput.value = state.restaurantId ? buildRestaurantMenuUrl(state.restaurantId) : "";
}

function fillRestaurant() {
  const r = state.restaurant || {};
  refs.restaurantNameInput.value = r.name || "";
  refs.restaurantPhoneInput.value = r.phone || "";
  refs.restaurantSocialsInput.value = r.socials || "";
  refs.restaurantLocationInput.value = r.location || "";
  refs.restaurantHoursInput.value = r.hours || "";
  refs.restaurantBannerInput.value = r.banner || "";
  refs.multipleBranchesInput.checked = !!r.hasMultipleBranches;
  refs.primaryColorInput.value = r.primaryColor || "#c2410c";
  refs.accentColorInput.value = r.accentColor || "#0f766e";
  refs.radiusInput.value = r.radius || "20px";
  refs.fontInput.value = r.font || "'Outfit', sans-serif";
  refs.defaultThemeInput.value = r.theme || "light";
  refs.cardStyleInput.value = r.cardStyle || "shadow";
  refs.layoutInput.value = r.layout || "grid";
  refs.branchesManagementSection.classList.toggle("hidden", !refs.multipleBranchesInput.checked);
  imgPreview(refs.restaurantBannerPreview, r.banner || "");
  updatePreview();
}

function updatePreview() {
  refs.previewRestaurantName.textContent = refs.restaurantNameInput.value.trim() || "Tu restaurante";
  refs.previewBranchName.textContent = state.branches[0]?.name || "Sucursal principal";
  refs.previewBody.className = `preview-body ${refs.layoutInput.value === "list" ? "preview-list" : "preview-grid"}`;
  refs.previewHeroBg.style.background = `linear-gradient(135deg, ${refs.primaryColorInput.value || "#c2410c"}, ${refs.accentColorInput.value || "#0f766e"})`;
  if (refs.restaurantBannerInput.value.trim()) {
    refs.previewHeroImg.src = refs.restaurantBannerInput.value.trim();
    refs.previewHeroImg.style.display = "block";
  } else {
    refs.previewHeroImg.style.display = "none";
  }
}

function renderBranchChecks(selected = []) {
  refs.branchCheckboxes.innerHTML = state.branches.length ? "" : '<p class="empty-state">Crea una sucursal primero.</p>';
  state.branches.forEach((b) => {
    const label = document.createElement("label");
    label.className = "checkbox-item";
    label.innerHTML = `<input type="checkbox" value="${b.id}" ${selected.length ? (selected.includes(b.id) ? "checked" : "") : "checked"}><span>${esc(b.name)}</span>`;
    refs.branchCheckboxes.appendChild(label);
  });
}

function renderProducts() {
  const items = sortByOrderThenName(state.products);
  refs.productsList.innerHTML = items.length ? "" : '<article class="admin-item-card"><div class="admin-item-metadata"><strong>Sin productos</strong><p>Agrega tu primer producto.</p></div></article>';
  items.forEach((p) => {
    const card = document.createElement("article");
    card.className = "admin-item-card";
    card.innerHTML = `${p.image ? `<img class="admin-item-img" src="${esc(p.image)}" alt="${esc(p.name)}">` : '<div class="admin-item-img product-img-fallback">Menu</div>'}<div class="admin-item-metadata"><strong>${esc(p.name)}</strong><p>${esc(p.category)} | ${p.available ? "Disponible" : "No disponible"}</p><p>${esc(p.description || "Sin descripcion")}</p><p><strong>${money(p.price)}</strong></p></div><div class="admin-card-actions"><button class="btn-secondary" data-action="toggle" data-id="${p.id}">${p.available ? "Ocultar" : "Publicar"}</button><button class="btn-secondary" data-action="edit-product" data-id="${p.id}">Editar</button><button class="btn-ghost" data-action="delete-product" data-id="${p.id}">Borrar</button></div>`;
    refs.productsList.appendChild(card);
  });
}

function renderBranches() {
  refs.branchesList.innerHTML = state.branches.length ? "" : '<article class="admin-item-card"><div class="admin-item-metadata"><strong>Sin sucursales</strong><p>Crea una sucursal para operar.</p></div></article>';
  state.branches.forEach((b) => {
    const card = document.createElement("article");
    card.className = "admin-item-card";
    card.innerHTML = `${b.image ? `<img class="admin-item-img" src="${esc(b.image)}" alt="${esc(b.name)}">` : '<div class="admin-item-img branch-img-fallback">Suc</div>'}<div class="admin-item-metadata"><strong>${esc(b.name)}</strong><p>${esc(b.address || "Sin direccion")}</p><p>${esc(b.phone || "")}</p></div><div class="admin-card-actions"><button class="btn-secondary" data-action="edit-branch" data-id="${b.id}">Editar</button><button class="btn-ghost" data-action="delete-branch" data-id="${b.id}">Borrar</button></div>`;
    refs.branchesList.appendChild(card);
  });
  renderBranchChecks();
  updatePreview();
}

function renderOrders() {
  refs.ordersList.innerHTML = state.orders.length ? "" : '<article class="admin-item-card"><div class="admin-item-metadata"><strong>Sin pedidos</strong><p>Los pedidos nuevos apareceran aqui.</p></div></article>';
  [...state.orders].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).forEach((o) => {
    const card = document.createElement("article");
    card.className = "admin-item-card";
    card.innerHTML = `<div class="admin-item-metadata"><strong>${esc(o.customerName || "Cliente")}</strong><p>${esc(o.branchName || "Sucursal")} | ${esc(o.orderType || "delivery")}</p><p>${esc(o.customerPhone || "")}</p><p>${(o.items || []).map((i) => `${i.quantity}x ${i.name}`).join(", ")}</p><p><strong>${money(o.total)}</strong></p></div><div class="admin-card-actions"><button class="btn-secondary" data-action="order-status" data-id="${o.id}" data-status="preparing">Preparando</button><button class="btn-secondary" data-action="order-status" data-id="${o.id}" data-status="done">Listo</button></div>`;
    refs.ordersList.appendChild(card);
  });
}

function openProduct(product = null) {
  state.editProductId = product?.id || "";
  refs.modalTitle.textContent = product ? "Editar Producto" : "Nuevo Producto";
  refs.prodName.value = product?.name || "";
  refs.prodPrice.value = product?.price ?? "";
  refs.prodDescription.value = product?.description || "";
  refs.prodCategory.value = product?.category || "";
  refs.prodImage.value = product?.image || "";
  refs.prodFile.value = "";
  refs.prodUploadStatus.textContent = "";
  imgPreview(refs.prodPreview, product?.image || "");
  renderBranchChecks(product?.branchIds || []);
  refs.productModal.classList.remove("hidden");
}

function closeProduct() {
  refs.productModal.classList.add("hidden");
  refs.productForm.reset();
  imgPreview(refs.prodPreview, "");
  state.editProductId = "";
}

function openBranch(branch = null) {
  state.editBranchId = branch?.id || "";
  refs.branchModalTitle.textContent = branch ? "Editar Sucursal" : "Nueva Sucursal";
  refs.branchName.value = branch?.name || "";
  refs.branchAddress.value = branch?.address || "";
  refs.branchPhone.value = branch?.phone || "";
  refs.branchSocials.value = branch?.socials || "";
  refs.branchBanner.value = branch?.banner || "";
  refs.branchBannerFile.value = "";
  refs.branchImage.value = branch?.image || "";
  refs.branchFile.value = "";
  imgPreview(refs.branchBannerPreview, branch?.banner || "");
  imgPreview(refs.branchPreview, branch?.image || "");
  refs.branchModal.classList.remove("hidden");
}

function closeBranch() {
  refs.branchModal.classList.add("hidden");
  refs.branchForm.reset();
  imgPreview(refs.branchBannerPreview, "");
  imgPreview(refs.branchPreview, "");
  state.editBranchId = "";
}

async function subscribeData() {
  clearSubs();
  state.unsubscribers.push(onSnapshot(getRestaurantDocRef(state.restaurantId), (snap) => {
    if (!snap.exists()) return toast("No se encontro tu restaurante.", "error");
    state.restaurant = normalizeRestaurant(snap.id, snap.data());
    writeCache("restaurant", state.restaurantId, state.restaurant);
    updateHeader();
    fillRestaurant();
  }, (e) => toast(getFirebaseErrorMessage(e, "No se pudo cargar el restaurante."), "error")));
  state.unsubscribers.push(onSnapshot(query(getRestaurantCollectionRef(state.restaurantId, "branches"), orderBy("order"), orderBy("name")), (snap) => {
    state.branches = snap.docs.map((d) => normalizeBranch(d.id, d.data()));
    writeCache("branches", state.restaurantId, state.branches);
    renderBranches();
  }, (e) => toast(getFirebaseErrorMessage(e, "No se pudieron cargar las sucursales."), "error")));
  state.unsubscribers.push(onSnapshot(query(getRestaurantCollectionRef(state.restaurantId, "menu"), orderBy("order"), orderBy("name")), (snap) => {
    state.products = snap.docs.map((d) => normalizeMenuItem(d.id, d.data()));
    writeCache("menu", state.restaurantId, state.products);
    renderProducts();
  }, (e) => toast(getFirebaseErrorMessage(e, "No se pudo cargar el menu."), "error")));
  state.unsubscribers.push(onSnapshot(query(getRestaurantCollectionRef(state.restaurantId, "orders"), orderBy("createdAt", "desc")), (snap) => {
    state.orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderOrders();
  }, (e) => toast(getFirebaseErrorMessage(e, "No se pudieron cargar los pedidos."), "error")));
}

function authMode(mode) {
  state.authMode = mode === "signup" ? "signup" : "signin";
  const signup = state.authMode === "signup";
  refs.businessNameGroup.classList.toggle("hidden", !signup);
  refs.businessSlugGroup.classList.toggle("hidden", !signup);
  refs.authSubtitle.textContent = signup ? "Crea tu cuenta y tu restaurantId." : "Entra para administrar el menu de tu restaurante.";
  refs.authSubmitBtn.textContent = signup ? "Crear cuenta" : "Entrar al panel";
  refs.authToggleBtn.textContent = signup ? "Ya tengo cuenta" : "Crear cuenta nueva";
  authError("");
}

async function submitAuth(e) {
  e.preventDefault();
  authError("");
  const email = refs.emailInput.value.trim();
  const password = refs.passwordInput.value;
  if (!email || !password) return authError("Completa correo y contrasena.");
  try {
    refs.authSubmitBtn.disabled = true;
    refs.authSubmitBtn.textContent = state.authMode === "signup" ? "Creando..." : "Entrando...";
    if (state.authMode === "signup") {
      const businessName = refs.businessNameInput.value.trim();
      const restaurantId = sanitizeRestaurantId(refs.businessSlugInput.value || slugify(businessName).replace(/-/g, "_"));
      if (!businessName || !restaurantId) throw new Error("Completa nombre del negocio y restaurantId.");
      if (!(await isRestaurantIdAvailable(restaurantId))) throw new Error("Ese restaurantId ya existe.");
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await createRestaurantForUser({ uid: cred.user.uid, email, businessName, restaurantIdInput: restaurantId });
      toast("Cuenta creada correctamente.");
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (error) {
    const message = getFirebaseErrorMessage(error, error?.message || "No se pudo autenticar.");
    authError(message);
    toast(message, "error");
  } finally {
    refs.authSubmitBtn.disabled = false;
    refs.authSubmitBtn.textContent = state.authMode === "signup" ? "Crear cuenta" : "Entrar al panel";
  }
}

async function resetPassword() {
  const email = refs.emailInput.value.trim();
  if (!email) return authError("Escribe tu correo para recuperar la contrasena.", "warning");
  try {
    await sendPasswordResetEmail(auth, email);
    toast("Correo de recuperacion enviado.");
  } catch (error) {
    toast(getFirebaseErrorMessage(error, "No se pudo enviar el correo."), "error");
  }
}

async function saveProduct(e) {
  e.preventDefault();
  try {
    const image = await resolveImage(refs.prodFile, refs.prodImage, refs.prodUploadStatus);
    const data = { name: refs.prodName.value.trim(), price: Number(refs.prodPrice.value || 0), description: refs.prodDescription.value.trim(), category: refs.prodCategory.value.trim() || "General", image, branchIds: selectedBranchIds(), updatedAt: serverTimestamp() };
    if (!data.name || data.price < 0) throw new Error("Revisa nombre y precio.");
    if (state.editProductId) {
      const current = state.products.find((p) => p.id === state.editProductId);
      await updateDoc(getRestaurantItemRef(state.restaurantId, "menu", state.editProductId), { ...data, available: current?.available !== false });
      toast("Producto actualizado.");
    } else {
      await addDoc(getRestaurantCollectionRef(state.restaurantId, "menu"), { ...data, available: true, order: state.products.length, createdAt: serverTimestamp() });
      toast("Producto creado.");
    }
    closeProduct();
  } catch (error) {
    toast(getFirebaseErrorMessage(error, error?.message || "No se pudo guardar el producto."), "error");
  }
}

async function saveBranch(e) {
  e.preventDefault();
  try {
    const banner = await resolveImage(refs.branchBannerFile, refs.branchBanner, refs.branchBannerStatus);
    const image = await resolveImage(refs.branchFile, refs.branchImage, refs.branchUploadStatus);
    const data = { name: refs.branchName.value.trim(), address: refs.branchAddress.value.trim(), phone: refs.branchPhone.value.trim(), socials: refs.branchSocials.value.trim(), banner, image, updatedAt: serverTimestamp() };
    if (!data.name) throw new Error("Escribe el nombre de la sucursal.");
    if (state.editBranchId) {
      await updateDoc(getRestaurantItemRef(state.restaurantId, "branches", state.editBranchId), data);
      toast("Sucursal actualizada.");
    } else {
      await addDoc(getRestaurantCollectionRef(state.restaurantId, "branches"), { ...data, order: state.branches.length, createdAt: serverTimestamp() });
      toast("Sucursal creada.");
    }
    closeBranch();
  } catch (error) {
    toast(getFirebaseErrorMessage(error, error?.message || "No se pudo guardar la sucursal."), "error");
  }
}

async function saveRestaurantInfo(e) {
  e.preventDefault();
  try {
    const banner = await resolveImage(refs.restaurantBannerFile, refs.restaurantBannerInput, refs.restaurantBannerStatus);
    await updateDoc(getRestaurantDocRef(state.restaurantId), { name: refs.restaurantNameInput.value.trim() || "Restaurante", phone: refs.restaurantPhoneInput.value.trim(), socials: refs.restaurantSocialsInput.value.trim(), location: refs.restaurantLocationInput.value.trim(), hours: refs.restaurantHoursInput.value.trim(), banner, hasMultipleBranches: refs.multipleBranchesInput.checked, updatedAt: serverTimestamp() });
    toast("Informacion actualizada.");
  } catch (error) {
    toast(getFirebaseErrorMessage(error, "No se pudo actualizar la informacion."), "error");
  }
}

async function saveStyles(e) {
  e.preventDefault();
  try {
    await updateDoc(getRestaurantDocRef(state.restaurantId), { primaryColor: refs.primaryColorInput.value, accentColor: refs.accentColorInput.value, radius: refs.radiusInput.value, font: refs.fontInput.value, theme: refs.defaultThemeInput.value, cardStyle: refs.cardStyleInput.value, layout: refs.layoutInput.value, updatedAt: serverTimestamp() });
    toast("Diseno guardado.");
  } catch (error) {
    toast(getFirebaseErrorMessage(error, "No se pudo guardar la apariencia."), "error");
  }
}

async function listActions(e) {
  const button = e.target.closest("[data-action]");
  if (!button) return;
  const { action, id, status } = button.dataset;
  try {
    if (action === "toggle") {
      const p = state.products.find((x) => x.id === id);
      await updateDoc(getRestaurantItemRef(state.restaurantId, "menu", id), { available: !(p?.available !== false), updatedAt: serverTimestamp() });
    } else if (action === "edit-product") {
      openProduct(state.products.find((x) => x.id === id));
    } else if (action === "delete-product") {
      await deleteDoc(getRestaurantItemRef(state.restaurantId, "menu", id));
      toast("Producto eliminado.");
    } else if (action === "edit-branch") {
      openBranch(state.branches.find((x) => x.id === id));
    } else if (action === "delete-branch") {
      await deleteDoc(getRestaurantItemRef(state.restaurantId, "branches", id));
      toast("Sucursal eliminada.");
    } else if (action === "order-status") {
      await updateDoc(getRestaurantItemRef(state.restaurantId, "orders", id), { status, updatedAt: serverTimestamp() });
      toast("Pedido actualizado.");
    }
  } catch (error) {
    toast(getFirebaseErrorMessage(error, "No se pudo completar la accion."), "error");
  }
}

function bind() {
  refs.authToggleBtn.addEventListener("click", () => authMode(state.authMode === "signup" ? "signin" : "signup"));
  refs.loginForm.addEventListener("submit", submitAuth);
  refs.forgotPasswordBtn.addEventListener("click", resetPassword);
  refs.menuToggleBtn.addEventListener("click", () => nav(true));
  refs.closeNavBtn.addEventListener("click", () => nav(false));
  refs.navOverlay.addEventListener("click", () => nav(false));
  refs.navButtons.forEach((b) => b.addEventListener("click", () => view(b.dataset.view)));
  refs.logoutBtn.addEventListener("click", async () => { clearSubs(); await signOut(auth); });
  refs.addProductBtn.addEventListener("click", () => openProduct());
  refs.cancelModalBtn.addEventListener("click", closeProduct);
  refs.addBranchBtn.addEventListener("click", () => openBranch());
  refs.cancelBranchModalBtn.addEventListener("click", closeBranch);
  refs.productForm.addEventListener("submit", saveProduct);
  refs.branchForm.addEventListener("submit", saveBranch);
  refs.restaurantInfoForm.addEventListener("submit", saveRestaurantInfo);
  refs.stylesForm.addEventListener("submit", saveStyles);
  refs.productsList.addEventListener("click", listActions);
  refs.branchesList.addEventListener("click", listActions);
  refs.ordersList.addEventListener("click", listActions);
  refs.multipleBranchesInput.addEventListener("change", () => refs.branchesManagementSection.classList.toggle("hidden", !refs.multipleBranchesInput.checked));
  refs.copyMenuLinkBtn.addEventListener("click", async () => { try { await navigator.clipboard.writeText(refs.tenantMenuLinkInput.value); toast("Enlace copiado."); } catch { toast("No se pudo copiar el enlace.", "error"); } });
  [refs.restaurantNameInput, refs.restaurantBannerInput, refs.primaryColorInput, refs.accentColorInput, refs.layoutInput].forEach((n) => n?.addEventListener("input", updatePreview));
  refs.restaurantBannerInput.addEventListener("input", () => imgPreview(refs.restaurantBannerPreview, refs.restaurantBannerInput.value.trim()));
  refs.prodImage.addEventListener("input", () => imgPreview(refs.prodPreview, refs.prodImage.value.trim()));
  refs.branchBanner.addEventListener("input", () => imgPreview(refs.branchBannerPreview, refs.branchBanner.value.trim()));
  refs.branchImage.addEventListener("input", () => imgPreview(refs.branchPreview, refs.branchImage.value.trim()));
}

function init() {
  sw();
  bind();
  authMode("signin");
  onAuthStateChanged(auth, async (user) => {
    clearSubs();
    if (!user) {
      state.restaurantId = "";
      refs.adminDashboard.classList.add("hidden");
      refs.loginScreen.classList.remove("hidden");
      return;
    }
    try {
      const context = await getSignedInUserContext();
      state.restaurantId = context?.restaurantId || "";
      if (!state.restaurantId) throw new Error("Tu cuenta no tiene un restaurante asociado.");
      state.restaurant = await getRestaurantById(state.restaurantId);
      refs.loginScreen.classList.add("hidden");
      refs.adminDashboard.classList.remove("hidden");
      updateHeader();
      view("orders");
      await subscribeData();
    } catch (error) {
      toast(getFirebaseErrorMessage(error, error?.message || "No se pudo abrir el panel."), "error");
      await signOut(auth);
    }
  });
}

init();
