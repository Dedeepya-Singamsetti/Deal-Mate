// Modular REST API Client for DEAL-MATE Backend
import { API_BASE_URL, FALLBACK_PRODUCTS } from './config.js';

async function request(path, options = {}) {
  const url = `${API_BASE_URL}${path}`;
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.message || `Request failed (${res.status})`);
  }
  return data;
}

export const Api = {
  health() {
    return request('/api/health');
  },

  async getProducts(params = {}) {
    try {
      const qs = new URLSearchParams();
      if (params.q) qs.set('q', params.q);
      if (params.category && params.category !== 'All') qs.set('category', params.category);
      if (params.max_price) qs.set('max_price', String(params.max_price));
      if (params.sort) qs.set('sort', params.sort);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return await request(`/api/products${suffix}`);
    } catch {
      return {
        count: FALLBACK_PRODUCTS.length,
        categories: ['Laptops', 'Audio'],
        products: FALLBACK_PRODUCTS,
        offline_fallback: true,
      };
    }
  },

  async getProduct(id) {
    try {
      return await request(`/api/products/${encodeURIComponent(id)}`);
    } catch {
      const found = FALLBACK_PRODUCTS.find((p) => p.id === id);
      if (!found) throw new Error('Product not found');
      return found;
    }
  },

  startNegotiation(payload) {
    return request('/api/negotiate/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getNegotiation(sessionId) {
    return request(`/api/negotiate/${encodeURIComponent(sessionId)}`);
  },

  sendNegotiationMessage(sessionId, message, proposed_price = null) {
    return request(`/api/negotiate/${encodeURIComponent(sessionId)}/message`, {
      method: 'POST',
      body: JSON.stringify({ message, proposed_price }),
    });
  },

  runAutoRound(sessionId) {
    return request(`/api/negotiate/${encodeURIComponent(sessionId)}/auto-round`, {
      method: 'POST',
    });
  },

  runAutoAll(sessionId) {
    return request(`/api/negotiate/${encodeURIComponent(sessionId)}/auto-run`, {
      method: 'POST',
    });
  },

  acceptNegotiationOffer(sessionId) {
    return request(`/api/negotiate/${encodeURIComponent(sessionId)}/accept`, {
      method: 'POST',
    });
  },

  approveNegotiation(sessionId, role, approved = true, note = null) {
    return request(`/api/negotiate/${encodeURIComponent(sessionId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ role, approved, note }),
    });
  },
  withdrawOffer(sessionId) {
    return request(`/api/negotiate/${encodeURIComponent(sessionId)}/withdraw`, {
      method: 'POST',
    });
  },
  sendExpiryEmail(sessionId, buyerEmail = null, sendNow = true, enableAuto = true) {
    return request(`/api/negotiate/${encodeURIComponent(sessionId)}/expiry-email`, {
      method: 'POST',
      body: JSON.stringify({
        buyer_email: buyerEmail,
        send_now: sendNow,
        enable_auto: enableAuto,
      }),
    });
  },

  chatAssistant(message, history = [], current_page = '') {
    return request('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history, current_page }),
    });
  },

  login(identifier, password) {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
  },

  signup(payload) {
    return request('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resetPassword(email) {
    return request('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  getDashboard() {
    return request('/api/dashboard');
  },

  checkout(payload) {
    return request('/api/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  contact(payload) {
    return request('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getSellerInventory() {
    return request('/api/seller/inventory');
  },

  publishSellerProduct(payload) {
    return request('/api/seller/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteSellerProduct(productId) {
    return request(`/api/seller/products/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    });
  },

  getSellerNegotiations() {
    return request('/api/seller/negotiations');
  },
};
