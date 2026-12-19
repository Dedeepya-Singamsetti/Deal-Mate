import { Api } from '../api.js';
import { Store } from '../store.js';
import { escapeHtml, fallbackImageSvg, formatExactDateTime, formatMoney, initShell, showToast } from '../ui.js';

initShell('cart');

const root = document.getElementById('cart-root');

function renderCart() {
  const items = Store.getCart();
  const totals = Store.getCartTotals();
  const auth = Store.getAuth();

  if (items.length === 0) {
    root.innerHTML = `
      <div class="dm-card" style="padding:56px 24px;text-align:center;max-width:620px;margin:20px auto;">
        <div style="width:64px;height:64px;border-radius:20px;background:#EFF6FF;color:#2563EB;display:grid;place-items:center;margin:0 auto 16px;">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
        </div>
        <h2 style="margin-bottom:8px;">Your cart is empty</h2>
        <p style="color:#64748B;margin:0 0 22px;">Explore our catalog or negotiate a custom deal to unlock savings before checkout.</p>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
          <a href="explore.html" class="btn btn-primary">Explore Deals</a>
          <a href="negotiate.html" class="btn btn-secondary">Start AI Negotiation</a>
        </div>
      </div>
    `;
    return;
  }

  root.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 390px;gap:26px;align-items:start;" class="cart-grid">
      <!-- Items List -->
      <section class="dm-card" style="padding:24px;display:flex;flex-direction:column;gap:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h2 style="font-size:1.2rem;margin:0;">Cart Items (${totals.count})</h2>
          <button type="button" id="clear-cart-btn" class="btn btn-sm btn-ghost" style="color:#E11D48;">Clear Cart</button>
        </div>

        ${items
          .map((item) => {
            const hasDiscount = item.unit_price < item.original_price;
            const itemSavings = (item.original_price - item.unit_price) * item.quantity;
            return `
              <div style="display:flex;gap:16px;padding:16px;border:1px solid #E2E8F0;border-radius:18px;align-items:center;flex-wrap:wrap;">
                <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}"
                     style="width:86px;height:86px;border-radius:14px;object-fit:cover;background:#F8FAFC;"
                     onerror="this.onerror=null;this.src='${fallbackImageSvg(item.name)}'">
                <div style="flex:1;min-width:190px;">
                  <div style="font-size:0.74rem;font-weight:700;color:#64748B;">${escapeHtml(item.category)}</div>
                  <a href="product.html?id=${encodeURIComponent(item.id)}" style="font-family:var(--font-display);font-weight:700;font-size:1.05rem;color:#0F172A;">${escapeHtml(item.name)}</a>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px;">
                    <span class="font-mono-tabular" style="font-weight:800;font-size:1.05rem;color:#0F172A;">${formatMoney(item.unit_price)}</span>
                    ${
                      hasDiscount
                        ? `<span class="font-mono-tabular" style="text-decoration:line-through;color:#94A3B8;font-size:0.86rem;">${formatMoney(item.original_price)}</span>
                           <span class="pill pill-emerald" style="font-size:0.7rem;">Saved ${formatMoney(itemSavings)}${item.deal_code ? ` · ${escapeHtml(item.deal_code)}` : ''}</span>`
                        : `<a href="negotiate.html?id=${encodeURIComponent(item.id)}" style="font-size:0.76rem;font-weight:700;color:#2563EB;">Negotiate lower price →</a>`
                    }
                  </div>
                  ${
                    item.expires_at
                      ? `<div style="font-size:0.76rem;margin-top:4px;color:${new Date(item.expires_at) <= new Date() ? '#BE123C' : '#065F46'};font-weight:600;">
                          ${
                            new Date(item.expires_at) <= new Date()
                              ? `Expired on ${escapeHtml(formatExactDateTime(item.expires_at))} (48h window ended)`
                              : `Valid 48h from Seller acceptance · Expires: <span class="font-mono-tabular">${escapeHtml(formatExactDateTime(item.expires_at))}</span>`
                          }
                        </div>`
                      : ''
                  }
                </div>

                <div style="display:flex;align-items:center;gap:8px;">
                  <button type="button" class="btn btn-sm btn-secondary qty-btn" data-id="${escapeHtml(item.id)}" data-delta="-1">−</button>
                  <span class="font-mono-tabular" style="min-width:26px;text-align:center;font-weight:700;">${item.quantity}</span>
                  <button type="button" class="btn btn-sm btn-secondary qty-btn" data-id="${escapeHtml(item.id)}" data-delta="1">+</button>
                  <button type="button" class="btn btn-sm btn-ghost remove-btn" data-id="${escapeHtml(item.id)}" style="color:#E11D48;" title="Remove">✕</button>
                </div>
              </div>
            `;
          })
          .join('')}
      </section>

      <!-- Summary & Checkout Form -->
      <section class="dm-card" style="padding:24px;">
        <h2 style="font-size:1.2rem;margin-bottom:16px;">Order Summary</h2>

        <div style="display:flex;flex-direction:column;gap:10px;font-size:0.92rem;padding-bottom:14px;border-bottom:1px solid #E2E8F0;">
          <div style="display:flex;justify-content:space-between;color:#475569;">
            <span>Original Retail Subtotal</span>
            <span class="font-mono-tabular">${formatMoney(totals.originalSubtotal)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;color:#059669;font-weight:700;">
            <span>Negotiated AI Savings</span>
            <span class="font-mono-tabular">− ${formatMoney(totals.savings)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;color:#475569;">
            <span>Subtotal</span>
            <span class="font-mono-tabular">${formatMoney(totals.subtotal)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;color:#475569;">
            <span>Express Shipping</span>
            <span class="font-mono-tabular">${totals.shipping === 0 ? 'FREE' : formatMoney(totals.shipping)}</span>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:baseline;margin:16px 0 22px;">
          <span style="font-weight:700;font-size:1.05rem;">Total Due</span>
          <span class="font-mono-tabular" style="font-size:1.6rem;font-weight:800;color:#1D4ED8;">${formatMoney(totals.total)}</span>
        </div>

        <form id="checkout-form" style="display:flex;flex-direction:column;gap:12px;">
          <div class="dm-input-group">
            <label class="dm-label" for="co-name">Full Name</label>
            <input type="text" id="co-name" class="dm-input" required value="${escapeHtml(auth?.user?.full_name || '')}" placeholder="Alex Chen" />
          </div>
          <div class="dm-input-group">
            <label class="dm-label" for="co-email">Email Address</label>
            <input type="email" id="co-email" class="dm-input" required value="${escapeHtml(auth?.user?.email || '')}" placeholder="alex@example.com" />
          </div>
          <div class="dm-input-group">
            <label class="dm-label" for="co-address">Shipping Address</label>
            <input type="text" id="co-address" class="dm-input" required placeholder="742 Evergreen Terrace, San Francisco, CA" />
          </div>
          <button type="submit" id="co-submit-btn" class="btn btn-lg btn-primary" style="width:100%;margin-top:4px;">
            Complete Checkout →
          </button>
        </form>
      </section>
    </div>

    <style>
      @media (max-width: 920px) {
        .cart-grid {
          grid-template-columns: 1fr !important;
        }
      }
    </style>
  `;

  document.getElementById('clear-cart-btn').addEventListener('click', () => {
    Store.clearCart();
    renderCart();
  });

  root.querySelectorAll('.qty-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      Store.updateCartQty(btn.dataset.id, Number(btn.dataset.delta));
      renderCart();
    });
  });

  root.querySelectorAll('.remove-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      Store.removeFromCart(btn.dataset.id);
      showToast('Removed item from cart');
      renderCart();
    });
  });

  document.getElementById('checkout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('co-submit-btn');
    btn.disabled = true;
    btn.textContent = 'Processing Order...';

    const payload = {
      customer_name: document.getElementById('co-name').value.trim(),
      customer_email: document.getElementById('co-email').value.trim(),
      shipping_address: document.getElementById('co-address').value.trim(),
      items: items.map((i) => ({
        id: i.id,
        name: i.name,
        quantity: i.quantity,
        original_price: i.original_price,
        unit_price: i.unit_price,
        deal_code: i.deal_code || null,
      })),
    };

    try {
      const res = await Api.checkout(payload);
      Store.clearCart();
      showToast(res.message, 'success');
      root.innerHTML = `
        <div class="dm-card" style="padding:48px 28px;text-align:center;max-width:620px;margin:20px auto;">
          <span class="pill pill-emerald" style="margin-bottom:12px;">Order Confirmed</span>
          <h2 style="font-size:1.75rem;margin-bottom:8px;">Thank you, ${escapeHtml(payload.customer_name)}!</h2>
          <p style="color:#475569;margin:0 0 18px;">Order <strong class="font-mono-tabular">${escapeHtml(res.order.order_id)}</strong> is confirmed. You saved <strong class="font-mono-tabular" style="color:#059669;">${formatMoney(res.order.saved)}</strong> with DEAL-MATE.</p>
          <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
            <a href="dashboard.html" class="btn btn-primary">View Order in Dashboard</a>
            <a href="explore.html" class="btn btn-secondary">Keep Exploring Deals</a>
          </div>
        </div>
      `;
    } catch (err) {
      showToast(err.message || 'Checkout failed', 'error');
      btn.disabled = false;
      btn.textContent = 'Complete Checkout →';
    }
  });
}

renderCart();
