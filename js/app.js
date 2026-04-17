import { db, getFirebaseErrorMessage, serverTimestamp } from "./firebase-config.js";
import {
  addDoc,
  onSnapshot,
  orderBy,
  query
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import {
  buildRestaurantMenuUrl,
  getRestaurantCollectionRef,
  getRestaurantDocRef,
  listActiveRestaurants,
  normalizeBranch,
  normalizeMenuItem,
  normalizeRestaurant,
  readCache,
  rememberRestaurantId,
  resolveRestaurantIdFromUrl,
  sortByOrderThenName,
  writeCache
} from "./saas.js";

const THEME_PREF_KEY = "bmenu:theme";

const state = {
  restaurantId: "",
  restaurant: null,
  branches: [],
  selectedBranchId: "",
  selectedCategory: "Todos",
  menuItems: [],
  allMenuItems: [],
  activeRestaurants: [],
  cart: [],
  orderType: "delivery",
  tipPercentage: 10,
  unsubscribers: []
};

const refs = {
  directorySection: document.getElementById("restaurant-directory"),
  directoryList: document.getElementById("restaurant-directory-list"),
  branchSection: document.getElementById("branch-selection"),
  branchesList: document.getElementById("branches-list"),
  menuView: document.getElementById("menu-view"),
  categories: document.getElementById("categories"),
  productsList: document.getElementById("products-list"),
  restaurantName: document.getElementById("restaurant-name"),
  restaurantBranch: document.getElementById("restaurant-branch"),
  branchContact: document.getElementById("branch-contact"),
  changeBranchBtn: document.getElementById("change-branch-btn"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  themeToggleLabel: document.getElementById("theme-toggle-label"),
  cartBtn: document.getElementById("floating-cart-btn"),
  cartCount: document.getElementById("cart-count"),
  floatingTotal: document.getElementById("floating-total"),
  cartDrawer: document.getElementById("cart-drawer"),
  drawerOverlay: document.getElementById("drawer-overlay"),
  closeCartBtn: document.getElementById("close-cart"),
  cartItems: document.getElementById("cart-items"),
  subtotalDisplay: document.getElementById("subtotal-display"),
  tipDisplay: document.getElementById("tip-display"),
  tipAmountDisplay: document.getElementById("tip-amount-display"),
  totalPrice: document.getElementById("total-price"),
  checkoutBtn: document.getElementById("checkout-btn"),
  orderName: document.getElementById("order-name"),
  orderPhone: document.getElementById("order-phone"),
  orderAddress: document.getElementById("order-address"),
  orderPayment: document.getElementById("order-payment"),
  orderNotes: document.getElementById("order-notes"),
  addressContainer: document.getElementById("address-container"),
  typeDeliveryBtn: document.getElementById("type-delivery"),
  typePickupBtn: document.getElementById("type-pickup"),
  tipPills: document.getElementById("tip-pills"),
  heroBg: document.getElementById("hero-bg")
};

function qs(selector) {
  return document.querySelector(selector);
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[char]));
}

function showMessage(message, type = "info") {
  let node = document.getElementById("app-status");
  if (!node) {
    node = document.createElement("div");
    node.id = "app-status";
    node.className = "status-banner hidden";
    const app = document.getElementById("app");
    app?.prepend(node);
  }

  node.textContent = message || "";
  node.className = `status-banner ${type}${message ? "" : " hidden"}`;
}

function clearSubscriptions() {
  state.unsubscribers.forEach((unsubscribe) => unsubscribe?.());
  state.unsubscribers = [];
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw-menu.js").catch((error) => {
    console.warn("No se pudo registrar sw-menu.js:", error);
  });
}

function getThemePreference() {
  try {
    return localStorage.getItem(THEME_PREF_KEY) || "system";
  } catch (error) {
    return "system";
  }
}

function setThemePreference(value) {
  try {
    localStorage.setItem(THEME_PREF_KEY, value);
  } catch (error) {
    console.warn("No se pudo guardar el tema:", error);
  }
}

function applyTheme() {
  const preference = getThemePreference();
  const restaurantTheme = state.restaurant?.theme === "dark" ? "dark" : "light";
  const finalTheme = preference === "system" ? restaurantTheme : preference;

  document.body.classList.remove("theme-light", "theme-dark", "layout-grid", "layout-list");
  document.body.classList.add(finalTheme === "dark" ? "theme-dark" : "theme-light");
  document.body.classList.add(`layout-${state.restaurant?.layout || "grid"}`);

  document.documentElement.style.setProperty("--primary", state.restaurant?.primaryColor || "#c2410c");
  document.documentElement.style.setProperty("--primary-light", `${state.restaurant?.primaryColor || "#c2410c"}22`);
  document.documentElement.style.setProperty("--accent", state.restaurant?.accentColor || "#0f766e");
  document.documentElement.style.setProperty("--radius", state.restaurant?.radius || "20px");
  document.documentElement.style.setProperty("--font-heading", state.restaurant?.font || "'Outfit', sans-serif");

  if (refs.themeToggleLabel) {
    refs.themeToggleLabel.textContent = finalTheme === "dark" ? "Modo claro" : "Modo oscuro";
  }
}

function toggleTheme() {
  const nextTheme = document.body.classList.contains("theme-dark") ? "light" : "dark";
  setThemePreference(nextTheme);
  applyTheme();
}

function getCartKey() {
  const branch = state.selectedBranchId || "all";
  return `bmenu:cart:${state.restaurantId}:${branch}`;
}

function saveCart() {
  if (!state.restaurantId) return;
  try {
    localStorage.setItem(getCartKey(), JSON.stringify(state.cart));
  } catch (error) {
    console.warn("No se pudo guardar el carrito:", error);
  }
}

function loadCart() {
  if (!state.restaurantId) {
    state.cart = [];
    return;
  }

  try {
    const raw = localStorage.getItem(getCartKey());
    state.cart = raw ? JSON.parse(raw) : [];
  } catch (error) {
    state.cart = [];
  }
}

function currency(value) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN"
  }).format(Number(value || 0));
}

function getSelectedBranch() {
  return state.branches.find((item) => item.id === state.selectedBranchId) || null;
}

function updateHero() {
  refs.restaurantName.textContent = state.restaurant?.name || "Menu digital";
  refs.restaurantBranch.textContent = getSelectedBranch()?.name || (state.restaurant?.hasMultipleBranches ? "Selecciona una sucursal" : "Sucursal principal");

  const banner = getSelectedBranch()?.banner || state.restaurant?.banner || "";
  if (refs.heroBg) {
    refs.heroBg.style.backgroundImage = banner
      ? `url("${banner}")`
      : `linear-gradient(135deg, ${state.restaurant?.primaryColor || "#c2410c"}, ${state.restaurant?.accentColor || "#0f766e"})`;
  }

  refs.branchContact.innerHTML = "";
  const branch = getSelectedBranch();
  const phone = branch?.phone || state.restaurant?.phone || "";
  const socials = branch?.socials || state.restaurant?.socials || "";

  if (phone) {
    const link = document.createElement("a");
    link.className = "contact-link";
    link.href = `https://wa.me/${phone.replace(/\D/g, "")}`;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "WhatsApp";
    refs.branchContact.appendChild(link);
  }

  if (socials) {
    const link = document.createElement("a");
    link.className = "contact-link";
    link.href = socials;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "Redes";
    refs.branchContact.appendChild(link);
  }
}

function renderDirectory() {
  refs.directoryList.innerHTML = "";
  if (!state.activeRestaurants.length) {
    refs.directoryList.innerHTML = `
      <article class="restaurant-directory-card">
        <div class="restaurant-directory-body">
          <h3>No hay restaurantes disponibles</h3>
          <p>Cuando haya menus publicados apareceran aqui.</p>
        </div>
      </article>
    `;
    return;
  }

  state.activeRestaurants.forEach((restaurant) => {
    const card = document.createElement("article");
    card.className = "restaurant-directory-card";
    card.innerHTML = `
      <div class="restaurant-directory-media" style="${restaurant.banner ? `background-image:url('${escapeHtml(restaurant.banner)}')` : ""}">
        <div class="restaurant-directory-overlay"></div>
        <span class="restaurant-directory-badge">${escapeHtml(restaurant.id)}</span>
      </div>
      <div class="restaurant-directory-body">
        <div>
          <h3>${escapeHtml(restaurant.name)}</h3>
          <p>${escapeHtml(restaurant.location || "Abre su menu y revisa categorias, productos y precios.")}</p>
        </div>
        <button type="button" class="btn-primary w-100">Ver menu</button>
      </div>
    `;
    card.addEventListener("click", () => {
      const url = new URL(buildRestaurantMenuUrl(restaurant.id));
      window.location.href = url.toString();
    });
    refs.directoryList.appendChild(card);
  });
}

function renderBranches() {
  refs.branchesList.innerHTML = "";
  if (!state.branches.length) {
    refs.branchesList.innerHTML = `
      <article class="client-branch-card">
        <div class="branch-info-client">
          <h3>No hay sucursales</h3>
          <p>Este restaurante aun no ha publicado sucursales.</p>
        </div>
      </article>
    `;
    return;
  }

  state.branches.forEach((branch) => {
    const article = document.createElement("article");
    article.className = "client-branch-card";
    article.innerHTML = `
      <div class="branch-img-h">
        ${branch.image ? `<img src="${escapeHtml(branch.image)}" alt="${escapeHtml(branch.name)}" loading="lazy">` : '<div class="branch-img-fallback">Sucursal</div>'}
      </div>
      <div class="branch-info-client">
        <div>
          <h3>${escapeHtml(branch.name)}</h3>
          <p>${escapeHtml(branch.address || "Direccion no disponible")}</p>
        </div>
        <button type="button" class="btn-primary w-100">Pedir aqui</button>
      </div>
    `;
    article.addEventListener("click", () => selectBranch(branch.id));
    refs.branchesList.appendChild(article);
  });
}

function getVisibleMenuItems() {
  const branchId = state.selectedBranchId;
  const baseItems = state.allMenuItems.filter((item) => item.available !== false);
  const branchFiltered = branchId
    ? baseItems.filter((item) => !item.branchIds?.length || item.branchIds.includes(branchId))
    : baseItems;

  return sortByOrderThenName(branchFiltered);
}

function renderCategories() {
  refs.categories.innerHTML = "";
  const items = getVisibleMenuItems();
  const categories = ["Todos", ...new Set(items.map((item) => item.category).filter(Boolean))];

  categories.forEach((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `cat-tab${state.selectedCategory === category ? " active" : ""}`;
    button.textContent = category;
    button.addEventListener("click", () => {
      state.selectedCategory = category;
      renderCategories();
      renderProducts();
    });
    refs.categories.appendChild(button);
  });
}

function renderProducts() {
  refs.productsList.innerHTML = "";
  state.menuItems = getVisibleMenuItems();
  const items = state.selectedCategory === "Todos"
    ? state.menuItems
    : state.menuItems.filter((item) => item.category === state.selectedCategory);

  if (!items.length) {
    refs.productsList.innerHTML = `
      <article class="client-product-card">
        <div class="prod-details">
          <h3>Sin productos disponibles</h3>
          <p class="prod-desc">No hay productos para esta categoria o sucursal.</p>
        </div>
      </article>
    `;
    return;
  }

  items.forEach((item) => {
    const article = document.createElement("article");
    article.className = "client-product-card";
    article.innerHTML = `
      <div class="prod-img-h">
        ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy">` : '<div class="product-img-fallback">Menu</div>'}
      </div>
      <div class="prod-details">
        <span class="product-category">${escapeHtml(item.category)}</span>
        <h3>${escapeHtml(item.name)}</h3>
        <p class="prod-desc">${escapeHtml(item.description || "Sin descripcion.")}</p>
        <div class="prod-price-row">
          <strong class="price-tag">${currency(item.price)}</strong>
          <button type="button" class="btn-add-cart" data-id="${item.id}" aria-label="Agregar ${escapeHtml(item.name)}">+</button>
        </div>
      </div>
    `;
    refs.productsList.appendChild(article);
  });
}

function updateCartUI() {
  const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const tipAmount = subtotal * (state.tipPercentage / 100);
  const total = subtotal + tipAmount;
  const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);

  refs.cartCount.textContent = String(count);
  refs.subtotalDisplay.textContent = currency(subtotal);
  refs.tipDisplay.textContent = currency(tipAmount);
  refs.tipAmountDisplay.textContent = currency(tipAmount);
  refs.totalPrice.textContent = currency(total);
  refs.floatingTotal.textContent = currency(total);
  refs.cartBtn.classList.toggle("hidden", count === 0);

  refs.cartItems.innerHTML = "";
  if (!state.cart.length) {
    refs.cartItems.innerHTML = '<p class="empty-state">Tu carrito esta vacio.</p>';
    return;
  }

  state.cart.forEach((item) => {
    const row = document.createElement("div");
    row.className = "cart-item";
    row.innerHTML = `
      <div class="cart-item-info">
        <h4>${escapeHtml(item.name)}</h4>
        <small>${currency(item.price)} c/u</small>
      </div>
      <div class="cart-item-actions">
        <button type="button" class="btn-qty-client" data-action="decrease" data-id="${item.id}">-</button>
        <span>${item.quantity}</span>
        <button type="button" class="btn-qty-client" data-action="increase" data-id="${item.id}">+</button>
      </div>
    `;
    refs.cartItems.appendChild(row);
  });
}

function openCart() {
  refs.cartDrawer.classList.add("open");
  refs.drawerOverlay.classList.add("visible");
  document.body.classList.add("no-scroll");
}

function closeCart() {
  refs.cartDrawer.classList.remove("open");
  refs.drawerOverlay.classList.remove("visible");
  document.body.classList.remove("no-scroll");
}

function changeCartQuantity(id, delta) {
  const item = state.cart.find((entry) => entry.id === id);
  if (!item) return;
  item.quantity += delta;
  state.cart = state.cart.filter((entry) => entry.quantity > 0);
  saveCart();
  updateCartUI();
}

function addToCart(productId) {
  const product = state.menuItems.find((item) => item.id === productId);
  if (!product) return;

  const existing = state.cart.find((item) => item.id === product.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    state.cart.push({
      id: product.id,
      name: product.name,
      price: Number(product.price || 0),
      quantity: 1
    });
  }

  saveCart();
  updateCartUI();
}

function selectBranch(branchId) {
  state.selectedBranchId = branchId || "";
  if (state.restaurantId) {
    try {
      localStorage.setItem(`bmenu:selected-branch:${state.restaurantId}`, state.selectedBranchId);
    } catch (error) {
      console.warn("No se pudo guardar la sucursal seleccionada:", error);
    }
  }

  loadCart();
  updateHero();
  renderCategories();
  renderProducts();
  updateCartUI();

  refs.branchSection.classList.add("hidden");
  refs.menuView.classList.remove("hidden");
  refs.changeBranchBtn.classList.toggle("hidden", !(state.restaurant?.hasMultipleBranches && state.branches.length > 1));
}

function selectInitialBranch() {
  if (!state.branches.length) {
    state.selectedBranchId = "";
    renderCategories();
    renderProducts();
    return;
  }

  const multi = Boolean(state.restaurant?.hasMultipleBranches && state.branches.length > 1);
  let rememberedBranchId = "";

  try {
    rememberedBranchId = localStorage.getItem(`bmenu:selected-branch:${state.restaurantId}`) || "";
  } catch (error) {
    rememberedBranchId = "";
  }

  if (!multi) {
    selectBranch(state.branches[0].id);
    return;
  }

  if (rememberedBranchId && state.branches.some((item) => item.id === rememberedBranchId)) {
    selectBranch(rememberedBranchId);
    return;
  }

  refs.branchSection.classList.remove("hidden");
  refs.menuView.classList.add("hidden");
  refs.changeBranchBtn.classList.add("hidden");
  refs.restaurantBranch.textContent = "Selecciona una sucursal";
  renderBranches();
}

function renderRestaurantState() {
  const hasRestaurant = Boolean(state.restaurantId && state.restaurant);
  refs.directorySection.classList.toggle("hidden", hasRestaurant);

  if (!hasRestaurant) {
    refs.branchSection.classList.add("hidden");
    refs.menuView.classList.add("hidden");
    refs.changeBranchBtn.classList.add("hidden");
    updateHero();
    return;
  }

  updateHero();
  renderBranches();
  selectInitialBranch();
}

async function loadActiveRestaurantsFallback() {
  try {
    state.activeRestaurants = await listActiveRestaurants();
    renderDirectory();
  } catch (error) {
    renderDirectory();
    showMessage("No se pudo cargar la lista de restaurantes.", "error");
  }
}

function applyCachedState(restaurantId) {
  const cachedRestaurant = readCache("restaurant", restaurantId);
  const cachedBranches = readCache("branches", restaurantId, []);
  const cachedMenu = readCache("menu", restaurantId, []);

  if (cachedRestaurant) {
    state.restaurant = normalizeRestaurant(restaurantId, cachedRestaurant);
  }
  if (Array.isArray(cachedBranches)) {
    state.branches = sortByOrderThenName(cachedBranches.map((item) => normalizeBranch(item.id, item)));
  }
  if (Array.isArray(cachedMenu)) {
    state.allMenuItems = sortByOrderThenName(cachedMenu.map((item) => normalizeMenuItem(item.id, item)));
  }

  if (state.restaurant || state.branches.length || state.allMenuItems.length) {
    applyTheme();
    renderRestaurantState();
    renderCategories();
    renderProducts();
    loadCart();
    updateCartUI();
  }
}

function subscribeToRestaurant(restaurantId) {
  clearSubscriptions();

  state.unsubscribers.push(
    onSnapshot(
      getRestaurantDocRef(restaurantId),
      (snapshot) => {
        if (!snapshot.exists()) {
          showMessage("El restaurante solicitado no existe.", "error");
          state.restaurant = null;
          renderRestaurantState();
          return;
        }

        state.restaurant = normalizeRestaurant(snapshot.id, snapshot.data());
        rememberRestaurantId(snapshot.id);
        writeCache("restaurant", restaurantId, state.restaurant);
        applyTheme();
        renderRestaurantState();
      },
      (error) => {
        showMessage(getFirebaseErrorMessage(error, "No se pudo sincronizar el restaurante."), "warning");
      }
    )
  );

  state.unsubscribers.push(
    onSnapshot(
      query(getRestaurantCollectionRef(restaurantId, "branches"), orderBy("order"), orderBy("name")),
      (snapshot) => {
        state.branches = snapshot.docs.map((item) => normalizeBranch(item.id, item.data()));
        writeCache("branches", restaurantId, state.branches);
        renderRestaurantState();
      },
      (error) => {
        showMessage(getFirebaseErrorMessage(error, "No se pudieron sincronizar las sucursales."), "warning");
      }
    )
  );

  state.unsubscribers.push(
    onSnapshot(
      query(getRestaurantCollectionRef(restaurantId, "menu"), orderBy("order"), orderBy("name")),
      (snapshot) => {
        state.allMenuItems = snapshot.docs.map((item) => normalizeMenuItem(item.id, item.data()));
        writeCache("menu", restaurantId, state.allMenuItems);
        renderCategories();
        renderProducts();
      },
      (error) => {
        showMessage(getFirebaseErrorMessage(error, "No se pudo sincronizar el menu."), "warning");
      }
    )
  );
}

async function submitOrder() {
  if (!state.restaurantId) {
    showMessage("Falta restaurantId para enviar el pedido.", "error");
    return;
  }
  if (!state.cart.length) {
    showMessage("Agrega al menos un producto al carrito.", "warning");
    return;
  }

  const customerName = refs.orderName.value.trim();
  const customerPhone = refs.orderPhone.value.trim();
  const customerAddress = refs.orderAddress.value.trim();
  const branch = getSelectedBranch();

  if (!customerName || !customerPhone) {
    showMessage("Completa nombre y telefono.", "warning");
    return;
  }

  if (state.orderType === "delivery" && !customerAddress) {
    showMessage("Escribe la direccion de entrega.", "warning");
    return;
  }

  try {
    refs.checkoutBtn.disabled = true;
    refs.checkoutBtn.textContent = "Enviando...";

    const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const tip = subtotal * (state.tipPercentage / 100);
    const total = subtotal + tip;

    await addDoc(getRestaurantCollectionRef(state.restaurantId, "orders"), {
      restaurantId: state.restaurantId,
      branchId: branch?.id || "",
      branchName: branch?.name || "",
      customerName,
      customerPhone,
      customerAddress: state.orderType === "delivery" ? customerAddress : "",
      paymentMethod: refs.orderPayment.value || "Efectivo",
      notes: refs.orderNotes.value.trim(),
      orderType: state.orderType,
      tipPercentage: state.tipPercentage,
      subtotal,
      tip,
      total,
      status: "new",
      items: state.cart.map((item) => ({
        id: item.id,
        name: item.name,
        price: item.price,
        quantity: item.quantity
      })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    state.cart = [];
    saveCart();
    updateCartUI();
    closeCart();
    showMessage("Pedido enviado correctamente.", "success");
    refs.orderNotes.value = "";
  } catch (error) {
    showMessage(getFirebaseErrorMessage(error, "No se pudo enviar el pedido."), "error");
  } finally {
    refs.checkoutBtn.disabled = false;
    refs.checkoutBtn.textContent = "Enviar Pedido";
  }
}

function setOrderType(type) {
  state.orderType = type === "pickup" ? "pickup" : "delivery";
  refs.typeDeliveryBtn.classList.toggle("active", state.orderType === "delivery");
  refs.typePickupBtn.classList.toggle("active", state.orderType === "pickup");
  refs.addressContainer.classList.toggle("hidden", state.orderType === "pickup");
}

function setTipPercentage(value) {
  state.tipPercentage = Number(value || 0);
  refs.tipPills.querySelectorAll(".tip-pill").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.value) === state.tipPercentage);
  });
  updateCartUI();
}

function bindEvents() {
  refs.changeBranchBtn?.addEventListener("click", () => {
    refs.branchSection.classList.remove("hidden");
    refs.menuView.classList.add("hidden");
    refs.changeBranchBtn.classList.add("hidden");
  });

  refs.themeToggleBtn?.addEventListener("click", toggleTheme);
  refs.cartBtn?.addEventListener("click", openCart);
  refs.closeCartBtn?.addEventListener("click", closeCart);
  refs.drawerOverlay?.addEventListener("click", closeCart);
  refs.checkoutBtn?.addEventListener("click", submitOrder);
  refs.typeDeliveryBtn?.addEventListener("click", () => setOrderType("delivery"));
  refs.typePickupBtn?.addEventListener("click", () => setOrderType("pickup"));

  refs.tipPills?.addEventListener("click", (event) => {
    const button = event.target.closest(".tip-pill");
    if (!button) return;
    setTipPercentage(button.dataset.value);
  });

  refs.productsList?.addEventListener("click", (event) => {
    const button = event.target.closest(".btn-add-cart");
    if (!button) return;
    addToCart(button.dataset.id);
  });

  refs.cartItems?.addEventListener("click", (event) => {
    const button = event.target.closest(".btn-qty-client");
    if (!button) return;
    const delta = button.dataset.action === "increase" ? 1 : -1;
    changeCartQuantity(button.dataset.id, delta);
  });
}

async function init() {
  registerServiceWorker();
  bindEvents();
  setOrderType("delivery");
  setTipPercentage(10);
  applyTheme();

  const resolvedRestaurantId = await resolveRestaurantIdFromUrl();
  state.restaurantId = resolvedRestaurantId;

  if (!state.restaurantId) {
    showMessage("Falta restaurantId en la URL. Usa ?r=restaurantId para abrir un menu.", "warning");
    await loadActiveRestaurantsFallback();
    return;
  }

  applyCachedState(state.restaurantId);
  subscribeToRestaurant(state.restaurantId);
}

init();
