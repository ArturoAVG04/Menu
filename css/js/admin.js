import { db, auth } from './firebase-config.js';
import { 
    collection, 
    addDoc, 
    getDocs, 
    updateDoc, 
    deleteDoc, 
    doc, 
    setDoc,
    getDoc,
    query,
    orderBy,
    onSnapshot,
    where
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { 
    onAuthStateChanged,
    signOut 
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const IMGBB_API_KEY = "f605d1a1fd1e1d966f8d6d7d9bc35e42";

// Constants for icons
const ICON_SUCCESS = '✅';
const ICON_ERROR = '❌';

// State
let products = [];
let branches = [];
let currentEditId = null;
let currentBranchEditId = null;

// Upload Helper (IMG BB)
async function uploadImage(file, statusEl, inputUrl, previewId) {
    if (!file) return;
    
    // Validar tamaño (máx 16MB)
    if (file.size > 16 * 1024 * 1024) {
        showToast("La imagen es demasiado grande (máx 16MB)", "error");
        return;
    }

    statusEl.textContent = "Subiendo archivo... ☁️";
    statusEl.style.color = "var(--text-sub)";
    
    const formData = new FormData();
    formData.append('image', file);
    formData.append('key', IMGBB_API_KEY);
    
    try {
        const response = await fetch(`https://api.imgbb.com/1/upload`, {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error?.message || "Error en el servidor de imágenes");
        }

        const data = await response.json();
        
        if (data.success) {
            const url = data.data.url;
            inputUrl.value = url;
            statusEl.textContent = "¡Imagen lista! ✅";
            statusEl.style.color = "#2ed573";
            updateImagePreview(url, previewId);
            showToast("Imagen subida correctamente");
            return url;
        } else {
            throw new Error(data.error?.message || "Error al procesar la imagen");
        }
    } catch (err) {
        console.error("ImgBB Error:", err);
        statusEl.textContent = "Error al subir ❌";
        statusEl.style.color = "#ff4757";
        showToast("Error: " + err.message, "error");
    }
}

// Image Preview Helper
function updateImagePreview(url, containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    if (url) {
        container.innerHTML = `<img src="${url}" alt="Preview">`;
        container.classList.remove('empty');
    } else {
        container.innerHTML = '';
        container.classList.add('empty');
    }
}

// File Input Listeners
document.getElementById('prod-file')?.addEventListener('change', (e) => {
    uploadImage(e.target.files[0], document.getElementById('prod-upload-status'), document.getElementById('prod-image'), 'prod-preview');
});

document.getElementById('branch-file')?.addEventListener('change', (e) => {
    uploadImage(e.target.files[0], document.getElementById('branch-upload-status'), document.getElementById('branch-image'), 'branch-preview');
});

document.getElementById('branch-banner-file')?.addEventListener('change', (e) => {
    uploadImage(e.target.files[0], document.getElementById('branch-banner-status'), document.getElementById('branch-banner'), 'branch-banner-preview');
});

document.getElementById('banner-file')?.addEventListener('change', (e) => {
    uploadImage(e.target.files[0], document.getElementById('banner-upload-status'), document.getElementById('res-banner'), 'banner-preview');
    // Also trigger live preview update
    setTimeout(updateLivePreview, 500); // Wait for URL to be set
});

// Add listeners for URL inputs to update previews
const PREVIEW_MAP = {
    'prod-image': 'prod-preview',
    'branch-image': 'branch-preview',
    'branch-banner': 'branch-banner-preview',
    'res-banner': 'banner-preview'
};

Object.keys(PREVIEW_MAP).forEach(id => {
    document.getElementById(id)?.addEventListener('input', (e) => {
        updateImagePreview(e.target.value, PREVIEW_MAP[id]);
        if (id === 'res-banner') updateLivePreview();
    });
});

// DOM Elements
const loginForm = document.getElementById('login-form');
const adminDashboard = document.getElementById('admin-dashboard');
const loginScreen = document.getElementById('login-screen');
const productsList = document.getElementById('admin-products-list');
const branchesList = document.getElementById('admin-branches-list');
const productModal = document.getElementById('product-modal');
const branchModal = document.getElementById('branch-modal');
const productForm = document.getElementById('product-form');
const branchForm = document.getElementById('branch-form');
const branchCheckboxes = document.getElementById('branch-checkboxes');
const navButtons = document.querySelectorAll('.nav-item');
const viewPanels = document.querySelectorAll('.view-panel');

// Hardcoded credentials
const ADMIN_CREDENTIALS = {
    user: "Labarra",
    pass: "Barra2026"
};

// Notification System
function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    const toastMsg = document.getElementById('toast-message');
    const toastIcon = document.getElementById('toast-icon');
    if (!toast) return;
    
    toastMsg.textContent = message;
    if (toastIcon) {
        toastIcon.textContent = type === 'success' ? ICON_SUCCESS : ICON_ERROR;
    }
    toast.className = `toast ${type}`; // Apply success/error class
    toast.classList.remove('hidden');
    
    setTimeout(() => toast.classList.add('hidden'), 3500);
}

// Login Logic
loginForm.onsubmit = async (e) => {
    e.preventDefault();
    const userInput = document.getElementById('admin-user').value;
    const passInput = document.getElementById('admin-password').value;
    
    if (userInput === ADMIN_CREDENTIALS.user && passInput === ADMIN_CREDENTIALS.pass) {
        localStorage.setItem('adminLoggedIn', 'true');
        checkSession();
        showToast("¡Bienvenido, Labarra!");
    } else {
        showToast("Usuario o contraseña incorrectos", "error");
    }
};

function checkSession() {
    if (localStorage.getItem('adminLoggedIn') === 'true') {
        loginScreen.classList.add('hidden');
        adminDashboard.classList.remove('hidden');
        loadData();
    } else {
        loginScreen.classList.remove('hidden');
        adminDashboard.classList.add('hidden');
    }
}

document.getElementById('logout-btn').onclick = () => {
    localStorage.removeItem('adminLoggedIn');
    location.reload();
};

// Tab Switching & Mobile Menu
navButtons.forEach(btn => {
    btn.onclick = () => {
        navButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        const targetView = btn.dataset.view;
        viewPanels.forEach(panel => {
            panel.classList.add('hidden');
            if (panel.id === `view-${targetView}`) panel.classList.remove('hidden');
        });

        // Close mobile sidebar on selection
        if (window.innerWidth <= 768) {
            document.querySelector('.admin-layout')?.classList.remove('sidebar-open');
        }
    };
});

// Load Data
async function loadData() {
    try {
        listenToBranches();
        listenToProducts();
        loadSettings();
        loadRestaurantInfo();
    } catch (err) {
        console.error("Error loading data:", err);
    }
}

function listenToBranches() {
    onSnapshot(collection(db, "branches"), (querySnapshot) => {
        branches = [];
        branchesList.innerHTML = '';
        branchCheckboxes.innerHTML = '';
        querySnapshot.forEach(doc => {
            const b = { id: doc.id, ...doc.data() };
            branches.push(b);
            renderAdminBranch(b);
            addBranchCheckbox(b);
        });
    });
}

function renderAdminBranch(b) {
    const div = document.createElement('div');
    div.className = 'admin-item-card';
    div.innerHTML = `
        <div class="admin-item-img" style="background:#eee; display:flex; align-items:center; justify-content:center; font-size:1.5rem">
            ${b.image ? `<img src="${b.image}" class="admin-item-img">` : '📍'}
        </div>
        <div class="admin-item-metadata">
            <strong>${b.name}</strong>
            <p>${b.address || ''}</p>
        </div>
        <div style="display:flex; gap:10px">
            <button class="btn-qty" onclick="editBranch('${b.id}')">✏️</button>
            <button class="btn-qty" style="color:#ff4757" onclick="deleteBranch('${b.id}')">🗑️</button>
        </div>
    `;
    branchesList.appendChild(div);
}

function addBranchCheckbox(b) {
    const label = document.createElement('label');
    label.className = 'checkbox-item';
    label.innerHTML = `<input type="checkbox" name="branch" value="${b.id}"> ${b.name}`;
    branchCheckboxes.appendChild(label);
}

function listenToProducts() {
    onSnapshot(collection(db, "products"), (querySnapshot) => {
        products = [];
        productsList.innerHTML = '';
        querySnapshot.forEach(doc => {
            const p = { id: doc.id, ...doc.data() };
            products.push(p);
        });
        
        // Sort in memory to handle missing 'order' fields
        products.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        products.forEach(p => renderAdminProduct(p));
    });
}

function renderAdminProduct(p) {
    const div = document.createElement('div');
    div.className = 'admin-item-card';
    div.innerHTML = `
        <div class="admin-item-img" style="background:#f1f2f6; display:flex; align-items:center; justify-content:center; font-size:1.5rem">
            ${p.image ? `<img src="${p.image}" class="admin-item-img">` : '🍔'}
        </div>
        <div class="admin-item-metadata">
            <strong>${p.name}</strong>
            <p>${p.category || ''} • $${p.price.toFixed(2)}</p>
        </div>
        <div class="item-sort-controls">
            <button class="btn-sort" onclick="moveProduct('${p.id}', -1)">▲</button>
            <button class="btn-sort" onclick="moveProduct('${p.id}', 1)">▼</button>
        </div>
        <div style="display:flex; gap:10px">
            <button class="btn-qty" onclick="editProduct('${p.id}')">✏️</button>
            <button class="btn-qty" style="color:#ff4757" onclick="deleteProduct('${p.id}')">🗑️</button>
        </div>
    `;
    productsList.appendChild(div);
}

window.moveProduct = async (id, direction) => {
    const index = products.findIndex(p => p.id === id);
    if (index === -1) return;
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= products.length) return;

    const p1 = products[index];
    const p2 = products[newIndex];

    // Swap order
    const oldOrder = p1.order || index;
    const newOrder = p2.order || newIndex;

    try {
        await updateDoc(doc(db, "products", p1.id), { order: newOrder });
        await updateDoc(doc(db, "products", p2.id), { order: oldOrder });
    } catch (err) {
        showToast("Error al mover producto", "error");
    }
};

// Branch CRUD
document.getElementById('add-branch-btn').onclick = () => {
    currentBranchEditId = null;
    branchForm.reset();
    updateImagePreview('', 'branch-preview');
    updateImagePreview('', 'branch-banner-preview');
    document.getElementById('branch-modal-title').textContent = "Nueva Sucursal";
    branchModal.classList.remove('hidden');
};

document.getElementById('cancel-branch-modal').onclick = () => branchModal.classList.add('hidden');

branchForm.onsubmit = async (e) => {
    e.preventDefault();
    const data = {
        name: document.getElementById('branch-name').value,
        address: document.getElementById('branch-address').value,
        image: document.getElementById('branch-image').value,
        phone: document.getElementById('branch-phone').value,
        socials: document.getElementById('branch-socials').value,
        banner: document.getElementById('branch-banner').value
    };
    try {
        if (currentBranchEditId) {
            await updateDoc(doc(db, "branches", currentBranchEditId), data);
            showToast("Sucursal actualizada");
        } else {
            await addDoc(collection(db, "branches"), data);
            showToast("Sucursal agregada");
        }
        branchModal.classList.add('hidden');
    } catch (err) {
        showToast("Error: " + err.message, "error");
    }
};

window.editBranch = (id) => {
    const b = branches.find(branch => branch.id === id);
    if (!b) return;
    currentBranchEditId = id;
    document.getElementById('branch-name').value = b.name;
    document.getElementById('branch-address').value = b.address;
    document.getElementById('branch-image').value = b.image || '';
    document.getElementById('branch-phone').value = b.phone || '';
    document.getElementById('branch-socials').value = b.socials || '';
    document.getElementById('branch-banner').value = b.banner || '';
    
    updateImagePreview(b.image, 'branch-preview');
    updateImagePreview(b.banner, 'branch-banner-preview');
    
    document.getElementById('branch-modal-title').textContent = "Editar Sucursal";
    branchModal.classList.remove('hidden');
};

window.deleteBranch = async (id) => {
    if (confirm("¿Eliminar sucursal?")) {
        try {
            await deleteDoc(doc(db, "branches", id));
            showToast("Sucursal eliminada");
        } catch (err) {
            showToast("Error al eliminar", "error");
        }
    }
};

// Product CRUD
document.getElementById('add-product-btn').onclick = () => {
    currentEditId = null;
    productForm.reset();
    updateImagePreview('', 'prod-preview');
    document.getElementById('edit-id').value = '';
    document.querySelectorAll('input[name="branch"]').forEach(cb => cb.checked = false);
    document.getElementById('modal-title').textContent = "Nuevo Producto";
    productModal.classList.remove('hidden');
};

document.getElementById('cancel-modal').onclick = () => productModal.classList.add('hidden');

productForm.onsubmit = async (e) => {
    e.preventDefault();
    const selectedBranches = Array.from(document.querySelectorAll('input[name="branch"]:checked')).map(cb => cb.value);
    
    if (selectedBranches.length === 0) {
        showToast("Selecciona al menos una sucursal", "error");
        return;
    }

    const data = {
        name: document.getElementById('prod-name').value,
        price: parseFloat(document.getElementById('prod-price').value),
        description: document.getElementById('prod-description').value,
        category: document.getElementById('prod-category').value,
        image: document.getElementById('prod-image').value,
        branches: selectedBranches,
        order: currentEditId ? (products.find(p => p.id === currentEditId)?.order || 0) : products.length,
        active: true
    };

    try {
        if (currentEditId) {
            await updateDoc(doc(db, "products", currentEditId), data);
            showToast("Producto actualizado con éxito");
        } else {
            await addDoc(collection(db, "products"), data);
            showToast("Producto agregado con éxito");
        }
        productModal.classList.add('hidden');
    } catch (err) {
        showToast("Error al guardar: " + err.message, "error");
    }
};

window.editProduct = (id) => {
    const p = products.find(prod => prod.id === id);
    if (!p) return;
    currentEditId = id;
    document.getElementById('edit-id').value = id;
    document.getElementById('prod-name').value = p.name;
    document.getElementById('prod-price').value = p.price;
    document.getElementById('prod-description').value = p.description || '';
    document.getElementById('prod-category').value = p.category;
    document.getElementById('prod-image').value = p.image || '';
    
    updateImagePreview(p.image, 'prod-preview');
    
    document.querySelectorAll('input[name="branch"]').forEach(cb => {
        cb.checked = p.branches && p.branches.includes(cb.value);
    });

    document.getElementById('modal-title').textContent = "Editar Producto";
    productModal.classList.remove('hidden');
};

window.deleteProduct = async (id) => {
    if (confirm("¿Estás seguro de eliminar este producto?")) {
        try {
            await deleteDoc(doc(db, "products", id));
            showToast("Producto eliminado");
        } catch (err) {
            showToast("Error al eliminar", "error");
        }
    }
};

// Styling & Preview logic
const primaryColorInput = document.getElementById('primary-color');
const accentColorInput = document.getElementById('accent-color');
const themeSelect = document.getElementById('default-theme');
const miniPreview = document.getElementById('mini-preview');
const cardStyleSelect = document.getElementById('ui-card-style');
const layoutSelect = document.getElementById('ui-layout');

function updateLivePreview() {
    const miniPreview = document.getElementById('mini-preview');
    if (!miniPreview) return;
    const heroBg = document.getElementById('preview-hero-bg');
    const heroImg = document.getElementById('preview-hero-img');
    const fab = document.getElementById('preview-fab');

    const theme = themeSelect.value;
    const primary = primaryColorInput.value;
    const accent = accentColorInput.value;
    const radius = document.getElementById('ui-radius').value;
    const cardStyle = cardStyleSelect.value;
    const layout = layoutSelect.value;

    // Apply Colors
    document.documentElement.style.setProperty('--primary', primary);
    document.documentElement.style.setProperty('--primary-light', primary + '33');
    document.documentElement.style.setProperty('--accent', accent);
    document.documentElement.style.setProperty('--radius', radius + (radius.includes('px') ? '' : 'px'));

    // Theme & Layout Classes
    miniPreview.className = `mini-menu-preview ${theme === 'dark' ? 'dark-theme' : ''} layout-${layout}`;
    
    // Card Styles to items
    miniPreview.querySelectorAll('.preview-item').forEach(item => {
        item.className = `preview-item card-${cardStyle}`;
    });

    // FAB & Category Tabs
    if (fab) fab.style.background = accent;
    miniPreview.querySelectorAll('.cat-tab').forEach(tab => {
        if (tab.classList.contains('active')) tab.style.background = primary;
        else tab.style.background = '#f1f2f6';
    });

    // Hero / Banner
    const bannerUrl = document.getElementById('res-banner')?.value;
    if (heroImg) {
        if (bannerUrl) {
            heroImg.src = bannerUrl;
            heroImg.style.display = 'block';
        } else {
            heroImg.style.display = 'none';
            if (heroBg) heroBg.style.background = `linear-gradient(135deg, ${primary}, ${accent})`;
        }
    }
}

[primaryColorInput, accentColorInput, themeSelect, cardStyleSelect, layoutSelect, document.getElementById('ui-radius'), document.getElementById('ui-font')].forEach(el => {
    el?.addEventListener('change', updateLivePreview);
    el?.addEventListener('input', updateLivePreview);
});

document.getElementById('styles-form').onsubmit = async (e) => {
    e.preventDefault();
    const settings = { 
        primaryColor: primaryColorInput.value,
        accentColor: accentColorInput.value,
        theme: themeSelect.value,
        radius: document.getElementById('ui-radius').value,
        font: document.getElementById('ui-font').value,
        cardStyle: cardStyleSelect.value,
        layout: layoutSelect.value
    };
    try {
        await setDoc(doc(db, "config", "restaurant_info"), settings, { merge: true });
        showToast("¡Diseño actualizado con éxito!", "success");
    } catch (err) {
        showToast("Error al guardar diseño", "error");
    }
};

document.getElementById('restaurant-info-form').onsubmit = async (e) => {
    e.preventDefault();
    const info = {
        name: document.getElementById('res-name').value,
        phone: document.getElementById('res-phone').value,
        socials: document.getElementById('res-socials').value,
        location: document.getElementById('res-location').value,
        banner: document.getElementById('res-banner').value
    };
    try {
        await setDoc(doc(db, "config", "restaurant_info"), info, { merge: true });
        showToast("Información actualizada");
    } catch (err) {
        showToast("Error: " + err.code, "error");
    }
};



function loadSettings() {
    onSnapshot(doc(db, "config", "restaurant_info"), (docSnap) => {
        if (docSnap.exists()) {
            const data = docSnap.data();
            primaryColorInput.value = data.primaryColor || '#ff4757';
            accentColorInput.value = data.accentColor || '#2ed573';
            themeSelect.value = data.theme || 'light';
            document.getElementById('ui-radius').value = data.radius || '20px';
            document.getElementById('ui-font').value = data.font || "'Outfit', sans-serif";
            cardStyleSelect.value = data.cardStyle || 'glass';
            layoutSelect.value = data.layout || 'grid';
            
            updateLivePreview();
            
            document.getElementById('res-name').value = data.name || '';
            document.getElementById('res-phone').value = data.phone || '';
            document.getElementById('res-socials').value = data.socials || '';
            document.getElementById('res-location').value = data.location || '';
            document.getElementById('res-banner').value = data.banner || '';
            document.getElementById('current-restaurant-title').textContent = data.name || "Labarra";
            
            updateImagePreview(data.banner, 'banner-preview');
        }
    });
}

function loadRestaurantInfo() {
    // Already handled in loadSettings with onSnapshot
}

// Initial session check
checkSession();
