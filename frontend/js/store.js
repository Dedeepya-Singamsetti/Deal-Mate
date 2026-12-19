// Persistent Client State Store (Cart, Wishlist, Compare, Auth, Negotiated Deals)

const KEYS = {
  CART: 'dealmate_cart_v1',
  WISHLIST: 'dealmate_wishlist_v1',
  COMPARE: 'dealmate_compare_v1',
  AUTH: 'dealmate_auth_v1',
  DEALS: 'dealmate_deals_v1',
  ASSISTANT: 'dealmate_assistant_history_v1',
  ROLE: 'dealmate_role_v1',
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent('dealmate:state-change', { detail: { key } }));
}

export const Store = {
  // --- Cart ---
  getCart() {
    return readJSON(KEYS.CART, []);
  },
  saveCart(items) {
    writeJSON(KEYS.CART, items);
  },
  addToCart(product, negotiatedPrice = null, dealCode = null, expiresAt = null) {
    const cart = this.getCart();
    const listPrice = Number(product.list_price || product.original_price || 0);
    const unitPrice = negotiatedPrice !== null ? Number(negotiatedPrice) : listPrice;
    const existing = cart.find((item) => item.id === product.id);
    if (existing) {
      existing.quantity += 1;
      if (negotiatedPrice !== null && unitPrice < existing.unit_price) {
        existing.unit_price = unitPrice;
        existing.deal_code = dealCode || existing.deal_code;
        existing.expires_at = expiresAt || existing.expires_at || null;
      }
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        category: product.category || 'Marketplace',
        image: product.image || '',
        original_price: listPrice,
        unit_price: unitPrice,
        quantity: 1,
        deal_code: dealCode || null,
        expires_at: expiresAt || null,
      });
    }
    this.saveCart(cart);
    return cart;
  },
  updateCartQty(productId, delta) {
    const cart = this.getCart()
      .map((item) =>
        item.id === productId ? { ...item, quantity: item.quantity + delta } : item
      )
      .filter((item) => item.quantity > 0);
    this.saveCart(cart);
    return cart;
  },
  removeFromCart(productId) {
    const cart = this.getCart().filter((item) => item.id !== productId);
    this.saveCart(cart);
    return cart;
  },
  clearCart() {
    this.saveCart([]);
  },
  getCartTotals() {
    const cart = this.getCart();
    const count = cart.reduce((acc, i) => acc + i.quantity, 0);
    const originalSubtotal = cart.reduce((acc, i) => acc + i.original_price * i.quantity, 0);
    const subtotal = cart.reduce((acc, i) => acc + i.unit_price * i.quantity, 0);
    const savings = Math.max(0, originalSubtotal - subtotal);
    const shipping = subtotal === 0 || subtotal >= 2000 ? 0 : 199;
    const total = subtotal + shipping;
    return { count, originalSubtotal, subtotal, savings, shipping, total };
  },

  // --- Wishlist ---
  getWishlist() {
    return readJSON(KEYS.WISHLIST, []);
  },
  isWishlisted(productId) {
    return this.getWishlist().some((p) => p.id === productId);
  },
  toggleWishlist(product) {
    const list = this.getWishlist();
    const exists = list.some((p) => p.id === product.id);
    const next = exists
      ? list.filter((p) => p.id !== product.id)
      : [
          ...list,
          {
            id: product.id,
            name: product.name,
            category: product.category,
            list_price: product.list_price,
            typical_deal_price: product.typical_deal_price,
            image: product.image,
          },
        ];
    writeJSON(KEYS.WISHLIST, next);
    return !exists;
  },

  // --- Compare (max 3) ---
  getCompare() {
    return readJSON(KEYS.COMPARE, []);
  },
  isCompared(productId) {
    return this.getCompare().some((p) => p.id === productId);
  },
  toggleCompare(product) {
    const list = this.getCompare();
    const exists = list.some((p) => p.id === product.id);
    if (exists) {
      const next = list.filter((p) => p.id !== product.id);
      writeJSON(KEYS.COMPARE, next);
      return { added: false, list: next };
    }
    if (list.length >= 3) {
      return { added: false, limitReached: true, list };
    }
    const next = [...list, product];
    writeJSON(KEYS.COMPARE, next);
    return { added: true, list: next };
  },
  clearCompare() {
    writeJSON(KEYS.COMPARE, []);
  },

  // --- Auth ---
  getAuth() {
    return readJSON(KEYS.AUTH, null);
  },
  setAuth(authPayload) {
    writeJSON(KEYS.AUTH, authPayload);
  },
  logout() {
    localStorage.removeItem(KEYS.AUTH);
    window.dispatchEvent(new CustomEvent('dealmate:state-change', { detail: { key: KEYS.AUTH } }));
  },

  // --- Saved Negotiated Deals ---
  getSavedDeals() {
    return readJSON(KEYS.DEALS, []);
  },
  saveNegotiatedDeal(deal) {
    const list = this.getSavedDeals().filter((d) => d.session_id !== deal.session_id);
    list.unshift(deal);
    writeJSON(KEYS.DEALS, list.slice(0, 15));
  },

  // --- Assistant Chat History ---
  getAssistantHistory() {
    return readJSON(KEYS.ASSISTANT, []);
  },
  saveAssistantHistory(messages) {
    writeJSON(KEYS.ASSISTANT, messages.slice(-20));
  },

  // --- Workspace Role ('buyer' | 'seller') ---
  getRole() {
    return readJSON(KEYS.ROLE, 'buyer');
  },
  setRole(role) {
    writeJSON(KEYS.ROLE, role === 'seller' ? 'seller' : 'buyer');
  },
};
