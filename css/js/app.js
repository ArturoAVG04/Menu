import { db } from './firebase-config.js';
import { 
    collection, 
    getDocs, 
    query, 
    where, 
    doc, 
    onSnapshot 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// State
let branches = [];
let currentBranch = null;
let cart = [];
let menuData = [];
let restaurantSettings = null;
let tipPercentage = 10; // Default 10%
let orderType = 'delivery'; // Default delivery

// DOM Elements
const branchesList = document.getElementById('branches-list');
const productsList = document.getElementById('products-list');
const categoriesList = document.getElementById('categories');
const branchSection = document.getElementById('branch-selection');
const menuView = document.getElementById('menu-view');
const restaurantNameEl = document.getElementById('restaurant-name');
const changeBranchBtn = document.getElementById('change-branch-btn');
const cartItemsEl = document.getElementById('cart-items');
const totalPriceEl = document.getElementById('total-price');
const floatingTotalEl = document.getElementById('floating-total');
const cartCountEl = document.getElementById('cart-count');
const cartBtn = document.getElementById('floating-cart-btn');
const cartDrawer = document.getElementById('cart-drawer');

// Initialize
async function init() {
    listenToSettings();
    listenToBranches();
    setupEventListeners();
}

function listenToSettings() {
    onSnapshot(doc(db, "config", "restaurant_info"), (docSnap) => {
        if (docSnap.exists()) {
            restaurantSettings = docSnap.data();
            applyTheme(
                restaurantSettings.theme, 
                restaurantSettings.primaryColor, 
                restaurantSettings.accentColor,
                restaurantSettings.banner,
                restaurantSettings.radius,
                restaurantSettings.font,
                restaurantSettings.cardStyle,
                restaurantSettings.layout
            );
            restaurantNameEl.textContent = restaurantSettings.name || "Mi Restaurante";
        }
    });
}

function applyTheme(theme, primaryColor, accentColor, bannerUrl, radius, font, cardStyle, layout) {
    const root = document.documentElement;
    const pClr = primaryColor || '#ff4757';
    const aClr = accentColor || '#2ed573';
    
    root.style.setProperty('--primary', pClr);
    root.style.setProperty('--primary-light', pClr + '33'); // Use 20% opacity for light backgrounds
    root.style.setProperty('--accent', aClr);
    if (radius) root.style.setProperty('--radius', radius);
    if (font) root.style.setProperty('--font-heading', font);
    
    const body = document.body;
    body.classList.remove('theme-light', 'theme-dark', 'layout-grid', 'layout-list');
    
    // Theme
    if (theme === 'dark') body.classList.add('theme-dark');
    else body.classList.add('theme-light');

    // Layout
    body.classList.add(`layout-${layout || 'grid'}`);

    // Banner Logic
    const heroBg = document.getElementById('hero-bg');
    if (heroBg) {
        if (bannerUrl) {
            document.querySelector('.client-hero')?.classList.add('with-banner');
            heroBg.style.backgroundImage = `url('${bannerUrl}')`;
        } else {
            document.querySelector('.client-hero')?.classList.remove('with-banner');
            heroBg.style.backgroundImage = `linear-gradient(135deg, ${pClr}, ${aClr})`;
        }
    }
}

function listenToBranches() {
    onSnapshot(collection(db, "branches"), (querySnapshot) => {
        branches = [];
        branchesList.innerHTML = '';
        querySnapshot.forEach((doc) => {
            const branch = { id: doc.id, ...doc.data() };
            branches.push(branch);
            const card = createBranchCard(branch);
            branchesList.appendChild(card);
        });
        
        // Check persistence
        const savedId = localStorage.getItem('selectedBranchId');
        if (savedId && !currentBranch) {
            const savedBranch = branches.find(b => b.id === savedId);
            if (savedBranch) selectBranch(savedBranch);
        }
    });
}

function createBranchCard(branch) {
    const div = document.createElement('div');
    div.className = `client-branch-card card-${restaurantSettings?.cardStyle || 'shadow'}`;
    div.innerHTML = `
        <div class="branch-img-h">
            ${branch.image ? `<img src="${branch.image}" alt="${branch.name}" loading="lazy">` : '<div style="background:#f1f2f6; width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:2rem">🏘️</div>'}
        </div>
        <div class="branch-info-client">
            <h3>${branch.name}</h3>
            <p>${branch.address || ''}</p>
            <button class="btn-primary w-100" style="margin-top:15px">Ver Menú</button>
        </div>
    `;
    div.onclick = () => selectBranch(branch);
    return div;
}

function selectBranch(branch) {
    currentBranch = branch;
    localStorage.setItem('selectedBranchId', branch.id);
    branchSection.classList.add('hidden');
    menuView.classList.remove('hidden');
    changeBranchBtn.classList.remove('hidden');
    
    document.getElementById('restaurant-branch').textContent = branch.name;
    
    // Update theme with branch-specific banner (if any)
    const banner = branch.banner || (restaurantSettings ? restaurantSettings.banner : null);
    applyTheme(
        restaurantSettings?.theme || 'light', 
        restaurantSettings?.primaryColor, 
        restaurantSettings?.accentColor,
        banner,
        restaurantSettings?.radius,
        restaurantSettings?.font,
        restaurantSettings?.cardStyle,
        restaurantSettings?.layout
    );

    // Update contact info
    const contactEl = document.getElementById('branch-contact');
    contactEl.innerHTML = '';
    
    if (branch.phone) {
        const link = document.createElement('a');
        link.href = `https://wa.me/${branch.phone.replace(/\D/g, '')}`;
        link.className = 'contact-link';
        link.innerHTML = '💬 WhatsApp';
        link.target = '_blank';
        contactEl.appendChild(link);
    }
    
    if (branch.socials) {
        const link = document.createElement('a');
        link.href = branch.socials;
        link.className = 'contact-link';
        link.innerHTML = '📸 Instagram';
        link.target = '_blank';
        contactEl.appendChild(link);
    }

    listenToMenu();
}

function changeBranch() {
    currentBranch = null;
    localStorage.removeItem('selectedBranchId');
    branchSection.classList.remove('hidden');
    menuView.classList.add('hidden');
    changeBranchBtn.classList.add('hidden');
    document.getElementById('restaurant-branch').textContent = "Selecciona una sucursal";
    document.getElementById('branch-contact').innerHTML = '';
    
    // Reset to global theme
    if (restaurantSettings) {
        applyTheme(
            restaurantSettings.theme, 
            restaurantSettings.primaryColor, 
            restaurantSettings.banner,
            restaurantSettings.radius,
            restaurantSettings.font
        );
    }
}

function listenToMenu() {
    const q = query(
        collection(db, "products"), 
        where("active", "==", true),
        where("branches", "array-contains", currentBranch.id)
    );
    onSnapshot(q, (querySnapshot) => {
        menuData = [];
        querySnapshot.forEach(doc => menuData.push({ id: doc.id, ...doc.data() }));
        
        // Sort in memory to handle products without 'order' field
        menuData.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        
        renderCategories();
        renderProducts();
    });
}

function renderCategories() {
    const categories = [...new Set(menuData.map(p => p.category))];
    categoriesList.innerHTML = '';
    
    // "Todos" button
    const allBtn = document.createElement('button');
    allBtn.className = 'cat-tab active';
    allBtn.textContent = 'Todos';
    allBtn.onclick = () => filterAction('all', allBtn);
    categoriesList.appendChild(allBtn);

    categories.forEach(cat => {
        const btn = document.createElement('button');
        btn.className = 'cat-tab';
        btn.textContent = cat;
        btn.onclick = () => filterAction(cat, btn);
        categoriesList.appendChild(btn);
    });
}

function filterAction(cat, btn) {
    document.querySelectorAll('.cat-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderProducts(cat);
}

function renderProducts(categoryFilter = 'all') {
    productsList.innerHTML = '';
    const cardStyle = restaurantSettings?.cardStyle || 'shadow';
    
    // If filtering ALL, group by category
    if (categoryFilter === 'all') {
        const categories = [...new Set(menuData.map(p => p.category))];
        categories.forEach(cat => {
            const catProducts = menuData.filter(p => p.category === cat);
            if (catProducts.length > 0) {
                const header = document.createElement('h2');
                header.className = 'category-section-header';
                header.textContent = cat;
                productsList.appendChild(header);
                
                catProducts.forEach(product => {
                    productsList.appendChild(createProductCard(product, cardStyle));
                });
            }
        });
    } else {
        // Just render the filtered category
        const filtered = menuData.filter(p => p.category === categoryFilter);
        filtered.forEach(product => {
            productsList.appendChild(createProductCard(product, cardStyle));
        });
    }
}

function createProductCard(product, cardStyle) {
    const div = document.createElement('div');
    div.className = `client-product-card card-${cardStyle}`;
    div.innerHTML = `
        <div class="prod-img-h">
            ${product.image ? `<img src="${product.image}" alt="${product.name}" loading="lazy">` : '<div style="background:#f1f2f6; width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:1.5rem">🍔</div>'}
        </div>
        <div class="prod-details">
            <h3>${product.name}</h3>
            <p class="prod-desc">${product.description || ''}</p>
            <div class="prod-price-row">
                <span class="price-tag">$${product.price.toFixed(2)}</span>
                <button class="btn-add-cart" data-id="${product.id}">+</button>
            </div>
        </div>
    `;
    div.querySelector('.btn-add-cart').onclick = (e) => {
        e.stopPropagation();
        addToCart(product);
    };
    return div;
}

function addToCart(product) {
    const existing = cart.find(item => item.id === product.id);
    if (existing) {
        existing.quantity++;
    } else {
        cart.push({ ...product, quantity: 1 });
    }
    updateCartUI();
    showFloatingCart();
}

function updateCartUI() {
    cartItemsEl.innerHTML = '';
    let subtotal = 0;
    let count = 0;

    cart.forEach(item => {
        subtotal += item.price * item.quantity;
        count += item.quantity;
        
        const div = document.createElement('div');
        div.className = 'cart-item';
        div.innerHTML = `
            <div class="cart-item-info">
                <h4>${item.name}</h4>
                <small>${item.quantity} x $${item.price.toFixed(2)}</small>
            </div>
            <div class="cart-item-actions">
                <button class="btn-qty-client" onclick="changeQty('${item.id}', -1)">-</button>
                <span>${item.quantity}</span>
                <button class="btn-qty-client" onclick="changeQty('${item.id}', 1)">+</button>
            </div>
        `;
        cartItemsEl.appendChild(div);
    });

    const tipAmount = subtotal * (tipPercentage / 100);
    const total = subtotal + tipAmount;

    // Update Totals
    document.getElementById('subtotal-display').textContent = `$${subtotal.toFixed(2)}`;
    document.getElementById('tip-display').textContent = `$${tipAmount.toFixed(2)}`;
    document.getElementById('tip-amount-display').textContent = `$${tipAmount.toFixed(2)}`;
    totalPriceEl.textContent = `$${total.toFixed(2)}`;
    floatingTotalEl.textContent = `$${total.toFixed(2)}`;
    cartCountEl.textContent = count;

    if (count > 0) {
        cartBtn.classList.remove('hidden');
    } else {
        cartBtn.classList.add('hidden');
        cartDrawer.classList.remove('open');
        document.body.classList.remove('no-scroll');
    }
}

window.changeQty = (id, delta) => {
    const item = cart.find(i => i.id === id);
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
        cart = cart.filter(i => i.id !== id);
    }
    updateCartUI();
};

function showFloatingCart() {
    cartBtn.classList.remove('hidden');
}

function setupEventListeners() {
    const closeCart = document.getElementById('close-cart');
    const typeDelivery = document.getElementById('type-delivery');
    const typePickup = document.getElementById('type-pickup');
    const addressContainer = document.getElementById('address-container');
    const tipPills = document.querySelectorAll('.tip-pill');
    
    const overlay = document.getElementById('drawer-overlay');
    
    changeBranchBtn.onclick = changeBranch;
    cartBtn.onclick = () => {
        cartDrawer.classList.add('open');
        overlay.classList.add('visible');
        document.body.classList.add('no-scroll');
    };
    closeCart.onclick = () => {
        cartDrawer.classList.remove('open');
        overlay.classList.remove('visible');
        document.body.classList.remove('no-scroll');
    };
    
    overlay.onclick = () => {
        cartDrawer.classList.remove('open');
        overlay.classList.remove('visible');
        document.body.classList.remove('no-scroll');
    };

    // Order Type
    typeDelivery.onclick = () => {
        orderType = 'delivery';
        typeDelivery.classList.add('active');
        typePickup.classList.remove('active');
        addressContainer.classList.remove('hidden');
    };
    typePickup.onclick = () => {
        orderType = 'pickup';
        typePickup.classList.add('active');
        typeDelivery.classList.remove('active');
        addressContainer.classList.add('hidden');
    };

    // Tip Pills
    tipPills.forEach(pill => {
        pill.onclick = () => {
            tipPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            tipPercentage = parseInt(pill.dataset.value);
            updateCartUI();
        };
    });
    
    document.getElementById('checkout-btn').onclick = sendWhatsAppOrder;
}

function sendWhatsAppOrder() {
    const name = document.getElementById('order-name').value;
    const address = document.getElementById('order-address').value;
    const payment = document.getElementById('order-payment').value;

    if (!name) {
        alert("Por favor ingresa tu nombre");
        return;
    }
    if (orderType === 'delivery' && !address) {
        alert("Por favor ingresa tu dirección");
        return;
    }

    let subtotal = 0;
    let productsText = "";
    cart.forEach(item => {
        const lineTotal = item.price * item.quantity;
        subtotal += lineTotal;
        productsText += `• ${item.quantity} x ${item.name} - $${lineTotal.toFixed(2)}\n`;
    });

    const tipAmount = subtotal * (tipPercentage / 100);
    const total = subtotal + tipAmount;

    const message = `🏪 *NUEVO PEDIDO*
-------------------------------
📍 *Sucursal:* ${currentBranch.name}
👤 *Cliente:* ${name}
📞 *Tipo:* ${orderType === 'delivery' ? '🚀 A Domicilio' : '🛍️ Para Recoger'}
${orderType === 'delivery' ? `🏠 *Dirección:* ${address}\n` : ''}-------------------------------
📦 *PRODUCTOS:*
${productsText}-------------------------------
💵 *Subtotal:* $${subtotal.toFixed(2)}
✨ *Propina (${tipPercentage}%):* $${tipAmount.toFixed(2)}
💰 *TOTAL:* $${total.toFixed(2)}
💳 *Método de Pago:* ${payment}
-------------------------------
_Enviado desde el Menú Digital_`;

    const encodedMessage = encodeURIComponent(message);
    let targetPhone = currentBranch.phone || restaurantSettings?.phone || '';
    targetPhone = targetPhone.replace(/\D/g, '');
    
    if (!targetPhone) {
        alert("Lo sentimos, esta sucursal no tiene configurado un número de WhatsApp.");
        return;
    }

    const whatsappUrl = `https://wa.me/${targetPhone}?text=${encodedMessage}`;
    window.open(whatsappUrl, '_blank');
}

init();
