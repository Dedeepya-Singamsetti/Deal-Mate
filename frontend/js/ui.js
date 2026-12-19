// Shared UI Shell: Navbar, Footer, Product Cards, Compare Modal, Convergence Chart, Toasts
import { Store } from './store.js';

export function formatMoney(val) {
  const num = Number(val || 0);
  return num % 1 === 0
    ? `₹${num.toLocaleString('en-IN')}`
    : `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatExactDateTime(isoStr) {
  if (!isoStr) return 'Available once Seller accepts (48h validity)';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return String(isoStr);
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export function statusBadgeHtml(displayStatus) {
  const status = displayStatus || 'Active';
  const palette = {
    Active: { bg: '#DBEAFE', fg: '#1D4ED8', border: '#BFDBFE' },
    'Expiring Soon': { bg: '#FEF3C7', fg: '#B45309', border: '#FDE68A' },
    Expired: { bg: '#FFE4E6', fg: '#BE123C', border: '#FECDD3' },
    Withdrawn: { bg: '#F1F5F9', fg: '#475569', border: '#CBD5E1' },
    Accepted: { bg: '#D1FAE5', fg: '#047857', border: '#A7F3D0' },
  };
  const c = palette[status] || palette.Active;
  return `<span class="pill" style="background:${c.bg};color:${c.fg};border:1px solid ${c.border};font-weight:700;">${status}</span>`;
}

export function renderConvergenceChartSvg(roundHistory = [], listPrice = 1000, agreedPrice = null, dark = false) {
  const points = roundHistory && roundHistory.length
    ? roundHistory
    : [{ round: 1, buyer_offer: Math.round(listPrice * 0.8), seller_counter: listPrice }];

  const allVals = [listPrice];
  points.forEach((pt) => {
    if (pt.buyer_offer) allVals.push(pt.buyer_offer);
    if (pt.seller_counter) allVals.push(pt.seller_counter);
  });
  if (agreedPrice) allVals.push(agreedPrice);

  const minV = Math.min(...allVals) * 0.96;
  const maxV = Math.max(...allVals) * 1.03;
  const spanV = Math.max(1, maxV - minV);

  const W = 560;
  const H = 175;
  const padL = 54;
  const padR = 24;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const totalSlots = Math.max(points.length, 2);

  const xAt = (idx) => padL + (totalSlots === 1 ? plotW / 2 : (idx / (totalSlots - 1)) * plotW);
  const yAt = (val) => padT + plotH - ((val - minV) / spanV) * plotH;

  const buyerCoords = points.map((p, i) => [xAt(i), yAt(p.buyer_offer)]);
  const sellerCoords = points.map((p, i) => [xAt(i), yAt(p.seller_counter)]);

  const toPath = (coords) => coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
  const gridColor = dark ? 'rgba(148,163,184,0.18)' : '#E2E8F0';
  const labelColor = dark ? '#94A3B8' : '#64748B';

  const yTicks = [maxV, minV + spanV * 0.5, minV].map((v) => ({
    y: yAt(v),
    label: formatMoney(Math.round(v)),
  }));

  const lastPt = points[points.length - 1];
  const lastX = xAt(points.length - 1);

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">
      ${yTicks
        .map(
          (t) => `
          <line x1="${padL}" y1="${t.y.toFixed(1)}" x2="${W - padR}" y2="${t.y.toFixed(1)}" stroke="${gridColor}" stroke-dasharray="4 4"/>
          <text x="${padL - 8}" y="${(t.y + 4).toFixed(1)}" text-anchor="end" fill="${labelColor}" font-size="10" font-family="JetBrains Mono, monospace">${t.label}</text>
        `
        )
        .join('')}

      ${points
        .map(
          (p, i) => `
          <text x="${xAt(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="${labelColor}" font-size="10" font-family="JetBrains Mono, monospace">#${p.round}</text>
        `
        )
        .join('')}

      <path d="${toPath(sellerCoords)}" fill="none" stroke="#6366F1" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${toPath(buyerCoords)}" fill="none" stroke="#2563EB" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>

      ${sellerCoords.map((c) => `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="4" fill="#6366F1" stroke="#FFFFFF" stroke-width="1.5"/>`).join('')}
      ${buyerCoords.map((c) => `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="4" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5"/>`).join('')}

      ${
        agreedPrice
          ? `<circle cx="${lastX.toFixed(1)}" cy="${yAt(agreedPrice).toFixed(1)}" r="6" fill="#10B981" stroke="#FFFFFF" stroke-width="2"/>
             <rect x="${Math.max(padL, Math.min(W - 92, lastX - 42)).toFixed(1)}" y="${Math.max(4, yAt(agreedPrice) - 24).toFixed(1)}" width="84" height="18" rx="9" fill="#10B981"/>
             <text x="${Math.max(padL + 42, Math.min(W - 50, lastX)).toFixed(1)}" y="${Math.max(16, yAt(agreedPrice) - 12).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">${formatMoney(agreedPrice)}</text>`
          : ''
      }
    </svg>
  `;
}

export function fallbackImageSvg(title = 'DEAL-MATE Product') {
  const encoded = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#EFF6FF"/><stop offset="100%" stop-color="#DBEAFE"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)"/><circle cx="300" cy="180" r="54" fill="#2563EB" opacity="0.14"/><path d="M275 190 L292 172 L306 184 L328 160" stroke="#1D4ED8" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="300" y="265" font-family="sans-serif" font-size="18" font-weight="700" fill="#1E3A8A" text-anchor="middle">${title.slice(0, 28)}</text></svg>`
  );
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}

export function brandLogoSvg() {
  return `
    <svg width="24" height="24" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="10" cy="24" r="3" fill="#FFFFFF"/>
      <circle cx="26" cy="24" r="3" fill="#93C5FD"/>
      <line x1="13" y1="24" x2="23" y2="24" stroke="#BFDBFE" stroke-width="2" stroke-linecap="round"/>
      <path d="M9 17L15.5 11.5L20 15L27 8.5" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M22.5 8.5H27V13" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `;
}

export function showToast(message, type = 'info') {
  let stack = document.getElementById('dm-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'dm-toast-stack';
    stack.className = 'dm-toast-stack';
    document.body.appendChild(stack);
  }
  const toast = document.createElement('div');
  toast.className = 'dm-toast';
  const dotColor = type === 'success' ? '#10B981' : type === 'error' ? '#F43F5E' : '#38BDF8';
  toast.innerHTML = `<span style="width:9px;height:9px;border-radius:50%;background:${dotColor};flex-shrink:0"></span><span>${escapeHtml(message)}</span>`;
  stack.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-6px)';
    toast.style.transition = 'all 0.2s ease';
    setTimeout(() => toast.remove(), 220);
  }, 3200);
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function initShell(activeKey = 'home') {
  // Ensure ambient glows wrapper exists
  if (!document.querySelector('.ambient-glows')) {
    const glow = document.createElement('div');
    glow.className = 'ambient-glows';
    document.body.prepend(glow);
  }

  renderNavbar(activeKey);
  renderFooter();
  renderCompareBarAndModal();

  window.addEventListener('dealmate:state-change', () => {
    updateBadges();
    renderCompareBar();
  });

  window.addEventListener('scroll', () => {
    const nav = document.querySelector('.dm-navbar');
    if (nav) nav.classList.toggle('scrolled', window.scrollY > 12);
  });

  updateBadges();
  renderCompareBar();
}

function renderNavbar(activeKey) {
  const host = document.getElementById('dm-header');
  if (!host) return;
  const auth = Store.getAuth();

  const wishCount = Store.getWishlist().length;
  const dealsCount = Store.getSavedDeals().length;
  const currentRole = activeKey === 'seller' ? 'seller' : (activeKey === 'role' ? 'role' : Store.getRole());

  let links = [];
  if (currentRole === 'seller') {
    links = [
      { key: 'seller-add', label: 'Add Product', href: 'seller.html?tab=add' },
      { key: 'seller-inv', label: 'Seller Inventory', href: 'seller.html?tab=inventory' },
      { key: 'seller-live', label: 'Live Negotiation', href: 'seller.html?tab=live' },
      { key: 'seller-pending', label: 'Pending & Completed', href: 'seller.html?tab=pending' },
    ];
  } else if (currentRole === 'buyer') {
    links = [
      { key: 'home', label: 'Home', href: 'buyer.html' },
      { key: 'explore', label: 'Explore', href: 'explore.html' },
      { key: 'how', label: 'How It Works', href: 'buyer.html#how-it-works' },
      { key: 'dashboard', label: `My Deals (${dealsCount})`, href: 'dashboard.html' },
      { key: 'wishlist', label: `Wishlist (${wishCount})`, href: 'dashboard.html#wishlist' },
    ];
  }

  const brandHref = currentRole === 'seller' ? 'seller.html' : (currentRole === 'role' ? 'index.html' : 'buyer.html');
  const roleChip = '';

  const authBlock = auth?.user
    ? `
      ${roleChip}
      <a href="${currentRole === 'seller' ? 'seller.html' : 'dashboard.html'}" class="btn btn-sm btn-secondary hide-sm">
        <span style="width:8px;height:8px;border-radius:50%;background:#10B981"></span>
        ${escapeHtml(auth.user.full_name.split(' ')[0])}
      </a>
      <button type="button" id="dm-nav-logout" class="btn btn-sm btn-ghost hide-sm">Logout</button>
    `
    : `
      ${roleChip}
      <a href="auth.html?mode=login" class="btn btn-sm btn-secondary hide-sm">Login</a>
      <a href="auth.html?mode=signup" class="btn btn-sm btn-primary hide-sm">Sign Up</a>
    `;

  const buyerIcons =
    currentRole === 'buyer'
      ? `
          <a href="dashboard.html" class="dm-icon-btn" title="Saved & Dashboard" aria-label="Dashboard">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            <span class="dm-badge-count" id="dm-wish-count" style="display:none">0</span>
          </a>
          <a href="cart.html" class="dm-icon-btn" title="Shopping Cart" aria-label="Shopping Cart">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
            <span class="dm-badge-count" id="dm-cart-count" style="display:none">0</span>
          </a>
        `
      : '';

  host.innerHTML = `
    <header class="dm-navbar">
      <div class="container dm-nav-inner">
        <a href="${brandHref}" class="dm-brand" aria-label="DEAL-MATE Home">
          <div class="dm-logo-badge">${brandLogoSvg()}</div>
          <div class="dm-brand-text">
            <span class="dm-brand-name">DEAL-MATE</span>
            <span class="dm-brand-tag">Smart Deals. Smarter Negotiations.</span>
          </div>
        </a>

        <nav class="dm-nav-links" aria-label="Primary navigation">
          ${links
            .map(
              (l) =>
                `<a href="${l.href}" class="dm-nav-link ${l.key === activeKey ? 'active' : ''}">${l.label}</a>`
            )
            .join('')}
        </nav>

        <div class="dm-nav-actions">
          ${buyerIcons}
          ${authBlock}
          <button type="button" class="dm-mobile-toggle" id="dm-mobile-toggle" aria-label="Toggle Menu">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          </button>
        </div>
      </div>

      <div id="dm-mobile-drawer" style="display:none;border-top:1px solid #DBEAFE;background:#FFFFFF;padding:14px 20px 20px;">
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${links
            .map(
              (l) =>
                `<a href="${l.href}" class="dm-nav-link ${l.key === activeKey ? 'active' : ''}">${l.label}</a>`
            )
            .join('')}
          <div style="display:flex;gap:10px;margin-top:8px;">
            ${
              auth?.user
                ? `<button type="button" id="dm-mobile-logout" class="btn btn-secondary" style="flex:1">Logout</button>`
                : `<a href="auth.html?mode=login" class="btn btn-secondary" style="flex:1">Login</a>
                   <a href="auth.html?mode=signup" class="btn btn-primary" style="flex:1">Sign Up</a>`
            }
          </div>
        </div>
      </div>
    </header>
  `;

  const toggle = document.getElementById('dm-mobile-toggle');
  const drawer = document.getElementById('dm-mobile-drawer');
  toggle?.addEventListener('click', () => {
    drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
  });

  document.getElementById('dm-nav-logout')?.addEventListener('click', () => {
    Store.logout();
    showToast('Signed out of DEAL-MATE');
    renderNavbar(activeKey);
  });
  document.getElementById('dm-mobile-logout')?.addEventListener('click', () => {
    Store.logout();
    showToast('Signed out of DEAL-MATE');
    renderNavbar(activeKey);
  });
}

function updateBadges() {
  const { count } = Store.getCartTotals();
  const cartEl = document.getElementById('dm-cart-count');
  if (cartEl) {
    cartEl.textContent = String(count);
    cartEl.style.display = count > 0 ? 'grid' : 'none';
  }
  const wishCount = Store.getWishlist().length;
  const wishEl = document.getElementById('dm-wish-count');
  if (wishEl) {
    wishEl.textContent = String(wishCount);
    wishEl.style.display = wishCount > 0 ? 'grid' : 'none';
  }
}

function renderFooter() {
  const host = document.getElementById('dm-footer');
  if (!host) return;
  host.innerHTML = `
    <footer class="dm-footer">
      <div class="container">
        <div class="dm-footer-grid">
          <div>
            <a href="index.html" class="dm-brand" style="margin-bottom:12px;">
              <div class="dm-logo-badge">${brandLogoSvg()}</div>
              <div class="dm-brand-text">
                <span class="dm-brand-name">DEAL-MATE</span>
                <span class="dm-brand-tag">Smart Deals. Smarter Negotiations.</span>
              </div>
            </a>
            <p style="font-size:0.88rem;color:#475569;max-width:340px;margin:10px 0 14px;">
              AI-powered e-commerce negotiation platform connecting Buyers &amp; Sellers to unlock transparent, win-win pricing in seconds.
            </p>
            <div style="display:inline-flex;align-items:center;gap:7px;font-size:0.78rem;color:#64748B;font-weight:600;">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
              Protected DealMate workspace · Role-verified access
            </div>
          </div>

          <div>
            <h4 style="font-size:0.92rem;margin-bottom:12px;">Platform</h4>
            <div style="display:flex;flex-direction:column;gap:8px;font-size:0.86rem;color:#475569;">
              <a href="buyer.html">Buyer Home</a>
              <a href="explore.html">Explore Deals</a>
              <a href="seller.html">Seller Portal</a>
              <a href="cart.html">Shopping Cart</a>
            </div>
          </div>

          <div>
            <h4 style="font-size:0.92rem;margin-bottom:12px;">Company</h4>
            <div style="display:flex;flex-direction:column;gap:8px;font-size:0.86rem;color:#475569;">
              <a href="about.html">About Us</a>
              <a href="buyer.html#how-it-works">How It Works</a>
              <a href="contact.html">Contact & Support</a>
            </div>
          </div>

          <div>
            <h4 style="font-size:0.92rem;margin-bottom:12px;">Smart Engine</h4>
            <div style="display:flex;flex-direction:column;gap:8px;font-size:0.84rem;color:#475569;">
              <span>High-Speed Inference</span>
              <span>Multi-Channel Reliability</span>
              <span>Dual Buyer / Seller Perspectives</span>
            </div>
          </div>
        </div>
        <div style="margin-top:32px;padding-top:18px;border-top:1px solid #E2E8F0;display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;font-size:0.8rem;color:#64748B;">
          <span>© 2026 DEAL-MATE Technologies. All rights reserved.</span>
          <span>Built with FastAPI + Modular Web Standards</span>
        </div>
      </div>
    </footer>
  `;
}

// --- Product Card Component ---
export function createProductCard(product, options = {}) {
  const wishlisted = Store.isWishlisted(product.id);
  const compared = Store.isCompared(product.id);
  const card = document.createElement('article');
  card.className = 'product-card fade-in';
  card.dataset.productId = product.id;
  const savingsPct = product.potential_savings_pct || Math.round(((product.list_price - product.typical_deal_price) / product.list_price) * 100);

  card.innerHTML = `
    <div class="product-media" style="cursor:pointer;">
      <a href="product.html?id=${encodeURIComponent(product.id)}" class="card-detail-link">
        <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy"
             onerror="this.onerror=null;this.src='${fallbackImageSvg(product.name)}'">
      </a>
      <span class="product-badge">-${savingsPct}%</span>
      <div class="product-quick-actions">
        <button type="button" class="quick-circle-btn ${wishlisted ? 'wish-active' : ''}" data-action="wish" title="Save to Wishlist" aria-label="Wishlist">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${wishlisted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
        </button>
        <button type="button" class="quick-circle-btn ${compared ? 'active' : ''}" data-action="compare" title="Compare Product" aria-label="Compare">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="M15 15 21 21"/><path d="M4 4l5 5"/></svg>
        </button>
      </div>
    </div>

    <div class="product-body">
      <div class="product-meta">
        <span>${escapeHtml(product.category)} · ${escapeHtml(product.brand)}</span>
        <span style="color:#D97706;">★ ${product.rating} (${product.reviews_count})</span>
      </div>

      <a href="product.html?id=${encodeURIComponent(product.id)}" class="product-title card-detail-link">${escapeHtml(product.name)}</a>
      <p class="product-desc">${escapeHtml(product.short_description)}</p>

      <div class="product-price-row">
        <div>
          <div style="font-size:0.72rem;color:#64748B;font-weight:700;">Seller Max Price</div>
          <div class="font-mono-tabular" style="font-size:1.18rem;font-weight:800;color:#0F172A;">${formatMoney(product.list_price)}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:0.72rem;color:#059669;font-weight:700;">Target Deal (~${savingsPct}% off)</div>
          <div class="font-mono-tabular" style="font-size:1rem;font-weight:700;color:#059669;">${formatMoney(product.typical_deal_price)}</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1.25fr;gap:8px;margin-top:6px;">
        <a href="product.html?id=${encodeURIComponent(product.id)}" class="btn btn-sm btn-secondary">View Details</a>
        <a href="negotiate.html?id=${encodeURIComponent(product.id)}" class="btn btn-sm btn-primary">Start Negotiation</a>
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-action="cart" style="width:100%;border:1px dashed #CBD5E1;">+ Add to Cart (${formatMoney(product.list_price)})</button>
    </div>
  `;

  if (typeof options.onSelect === 'function') {
    card.style.cursor = 'pointer';
    card.addEventListener('click', (e) => {
      if (e.target.closest('button') || e.target.closest('a.btn')) return;
      if (e.target.closest('a.card-detail-link')) {
        e.preventDefault();
      }
      options.onSelect(product, card);
    });
  }

  card.querySelector('[data-action="wish"]').addEventListener('click', (e) => {
    const added = Store.toggleWishlist(product);
    const btn = e.currentTarget;
    btn.classList.toggle('wish-active', added);
    btn.querySelector('svg').setAttribute('fill', added ? 'currentColor' : 'none');
    showToast(added ? `Saved ${product.name} to Wishlist` : `Removed from Wishlist`, added ? 'success' : 'info');
  });

  card.querySelector('[data-action="compare"]').addEventListener('click', (e) => {
    const res = Store.toggleCompare(product);
    if (res.limitReached) {
      showToast('Compare up to 3 products at a time', 'error');
      return;
    }
    e.currentTarget.classList.toggle('active', res.added);
    showToast(res.added ? `Added ${product.name} to Compare` : `Removed from Compare`);
  });

  card.querySelector('[data-action="cart"]').addEventListener('click', () => {
    Store.addToCart(product);
    showToast(`Added ${product.name} to Cart`, 'success');
  });

  return card;
}

// --- Compare Bar & Modal ---
function renderCompareBarAndModal() {
  if (document.getElementById('dm-compare-bar')) return;

  const bar = document.createElement('div');
  bar.id = 'dm-compare-bar';
  bar.className = 'compare-bar';
  document.body.appendChild(bar);

  const backdrop = document.createElement('div');
  backdrop.id = 'dm-compare-modal';
  backdrop.className = 'dm-modal-backdrop';
  backdrop.innerHTML = `
    <div class="dm-modal">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
        <div>
          <span class="pill pill-blue" style="margin-bottom:6px;">Side-by-Side Comparison</span>
          <h2 style="margin:0;font-size:1.4rem;">Compare Selected Products</h2>
        </div>
        <button type="button" id="dm-close-compare" class="btn btn-sm btn-secondary">Close</button>
      </div>
      <div id="dm-compare-table-wrap"></div>
    </div>
  `;
  document.body.appendChild(backdrop);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.classList.remove('open');
  });
  document.getElementById('dm-close-compare').addEventListener('click', () => {
    backdrop.classList.remove('open');
  });
}

function renderCompareBar() {
  const bar = document.getElementById('dm-compare-bar');
  if (!bar) return;
  const items = Store.getCompare();
  if (items.length === 0) {
    bar.classList.remove('visible');
    return;
  }
  bar.classList.add('visible');
  bar.innerHTML = `
    <span style="font-size:0.86rem;font-weight:700;">Compare (${items.length}/3):</span>
    <span style="font-size:0.82rem;color:#CBD5E1;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
      ${items.map((i) => escapeHtml(i.name)).join(' · ')}
    </span>
    <button type="button" id="dm-open-compare-btn" class="btn btn-sm btn-primary">Compare Now</button>
    <button type="button" id="dm-clear-compare-btn" class="btn btn-sm btn-ghost" style="color:#94A3B8;">Clear</button>
  `;

  document.getElementById('dm-open-compare-btn').addEventListener('click', openCompareModal);
  document.getElementById('dm-clear-compare-btn').addEventListener('click', () => {
    Store.clearCompare();
    document.querySelectorAll('[data-action="compare"].active').forEach((el) => el.classList.remove('active'));
  });
}

function openCompareModal() {
  const items = Store.getCompare();
  const wrap = document.getElementById('dm-compare-table-wrap');
  const modal = document.getElementById('dm-compare-modal');
  if (!items.length || !wrap || !modal) return;

  const cols = items.length;
  wrap.innerHTML = `
    <div style="overflow-x:auto;">
      <table style="width:100%;border-collapse:collapse;font-size:0.9rem;">
        <thead>
          <tr>
            <th style="text-align:left;padding:12px;border-bottom:1px solid #E2E8F0;color:#64748B;">Feature</th>
            ${items
              .map(
                (p) => `
              <th style="text-align:left;padding:12px;border-bottom:1px solid #E2E8F0;min-width:190px;">
                <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" style="width:100%;height:110px;object-fit:cover;border-radius:12px;margin-bottom:8px;" onerror="this.src='${fallbackImageSvg(p.name)}'">
                <div style="font-family:var(--font-display);font-weight:700;color:#0F172A;">${escapeHtml(p.name)}</div>
              </th>
            `
              )
              .join('')}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #F1F5F9;font-weight:600;">Category / Brand</td>
            ${items.map((p) => `<td style="padding:10px 12px;border-bottom:1px solid #F1F5F9;">${escapeHtml(p.category)} · ${escapeHtml(p.brand)}</td>`).join('')}
          </tr>
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #F1F5F9;font-weight:600;">Listed Price</td>
            ${items.map((p) => `<td class="font-mono-tabular" style="padding:10px 12px;border-bottom:1px solid #F1F5F9;font-weight:700;">${formatMoney(p.list_price)}</td>`).join('')}
          </tr>
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #F1F5F9;font-weight:600;">Typical AI Deal</td>
            ${items.map((p) => `<td class="font-mono-tabular" style="padding:10px 12px;border-bottom:1px solid #F1F5F9;font-weight:700;color:#059669;">${formatMoney(p.typical_deal_price)}</td>`).join('')}
          </tr>
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #F1F5F9;font-weight:600;">Rating</td>
            ${items.map((p) => `<td style="padding:10px 12px;border-bottom:1px solid #F1F5F9;">★ ${p.rating} (${p.reviews_count} reviews)</td>`).join('')}
          </tr>
          <tr>
            <td style="padding:10px 12px;font-weight:600;">Action</td>
            ${items
              .map(
                (p) => `
              <td style="padding:12px;">
                <a href="negotiate.html?id=${encodeURIComponent(p.id)}" class="btn btn-sm btn-primary" style="width:100%;">Negotiate Price</a>
              </td>
            `
              )
              .join('')}
          </tr>
        </tbody>
      </table>
    </div>
  `;
  modal.classList.add('open');
}

