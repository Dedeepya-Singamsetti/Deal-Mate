import { Api } from '../api.js';
import { Store } from '../store.js';
import { createProductCard, escapeHtml, fallbackImageSvg, formatExactDateTime, formatMoney, initShell, showToast, statusBadgeHtml } from '../ui.js';

Store.setRole('buyer');
initShell('home');

const gridEl = document.getElementById('home-featured-grid');
const offersListEl = document.getElementById('buyer-offers-list');
const pillsWrap = document.getElementById('home-category-pills');
const searchInput = document.getElementById('home-search');
const sortSelect = document.getElementById('home-sort');

let allProducts = [];
let activeCategory = 'All';
let selectedProduct = null;

function selectHomeProduct(product, cardEl) {
  selectedProduct = product;

  document.querySelectorAll('.product-card').forEach((el) => {
    el.style.borderColor = '';
    el.style.boxShadow = '';
  });
  if (cardEl) {
    cardEl.style.borderColor = '#2563EB';
    cardEl.style.boxShadow = '0 0 0 3px rgba(37, 99, 235, 0.2), 0 22px 44px -15px rgba(30, 64, 175, 0.22)';
  }

  const bar = document.getElementById('home-selected-bar');
  const img = document.getElementById('sel-img');
  const name = document.getElementById('sel-name');
  const maxPrice = document.getElementById('sel-max-price');
  const targetPrice = document.getElementById('sel-target-price');
  const budgetInput = document.getElementById('sel-budget-input');
  const detailsLink = document.getElementById('sel-details-link');

  img.src = product.image || fallbackImageSvg(product.name);
  img.onerror = () => {
    img.onerror = null;
    img.src = fallbackImageSvg(product.name);
  };
  name.textContent = product.name;
  maxPrice.textContent = formatMoney(product.list_price);
  targetPrice.textContent = formatMoney(product.typical_deal_price);
  budgetInput.value = String(Math.round(product.typical_deal_price));
  budgetInput.max = String(product.list_price);
  detailsLink.href = `product.html?id=${encodeURIComponent(product.id)}`;

  bar.style.display = 'block';
  bar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

document.getElementById('sel-start-neg-btn')?.addEventListener('click', () => {
  if (!selectedProduct) return;
  const budget = Number(document.getElementById('sel-budget-input').value) || Math.round(selectedProduct.typical_deal_price);
  window.location.href = `negotiate.html?id=${encodeURIComponent(selectedProduct.id)}&budget=${encodeURIComponent(budget)}`;
});

function renderCategoryPills(categories) {
  const cats = ['All', ...categories];
  pillsWrap.innerHTML = cats
    .map((c) => {
      const label = c === 'All' ? `All Products (${allProducts.length})` : c;
      const active = c === activeCategory;
      return `<button type="button" class="btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}" data-cat="${escapeHtml(c)}">${escapeHtml(label)}</button>`;
    })
    .join('');

  pillsWrap.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.cat;
      renderCategoryPills(categories);
      renderMarketplaceGrid();
    });
  });
}

function renderMarketplaceGrid() {
  const needle = searchInput.value.trim().toLowerCase();
  const sort = sortSelect.value;

  let items = allProducts.filter((p) => {
    const matchCat = activeCategory === 'All' || p.category.toLowerCase() === activeCategory.toLowerCase();
    const matchQ =
      !needle ||
      p.name.toLowerCase().includes(needle) ||
      p.brand.toLowerCase().includes(needle) ||
      p.category.toLowerCase().includes(needle) ||
      p.short_description.toLowerCase().includes(needle);
    return matchCat && matchQ;
  });

  if (sort === 'price_asc') items.sort((a, b) => a.list_price - b.list_price);
  else if (sort === 'price_desc') items.sort((a, b) => b.list_price - a.list_price);
  else if (sort === 'savings') items.sort((a, b) => (b.potential_savings_pct || 0) - (a.potential_savings_pct || 0));
  else items.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));

  gridEl.innerHTML = '';
  if (!items.length) {
    gridEl.innerHTML = `<div class="dm-card" style="grid-column:1/-1;padding:36px;text-align:center;color:#64748B;">No matching products found.</div>`;
    return;
  }
  items.forEach((p) => gridEl.appendChild(createProductCard(p, { onSelect: selectHomeProduct })));
}

async function initHome() {
  gridEl.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:#64748B;">Loading products...</div>';
  const data = await Api.getProducts({ sort: 'popularity' });

  // Deduplicate by id, name, and image so zero repeated products/images appear
  const seenIds = new Set();
  const seenNames = new Set();
  const seenImages = new Set();
  allProducts = (data.products || []).filter((p) => {
    const normName = p.name.trim().toLowerCase();
    if (seenIds.has(p.id) || seenNames.has(normName) || seenImages.has(p.image)) return false;
    seenIds.add(p.id);
    seenNames.add(normName);
    seenImages.add(p.image);
    return true;
  });

  const categories = data.categories || [...new Set(allProducts.map((p) => p.category))];
  renderCategoryPills(categories);
  renderMarketplaceGrid();
  loadBuyerOffers();
}

async function loadBuyerOffers() {
  if (!offersListEl) return;
  try {
    const dash = await Api.getDashboard();
    const byId = new Map();
    [...(dash.approved_deals || []), ...(dash.recent_negotiations || [])].forEach((item) => {
      if (item && item.session_id && !byId.has(item.session_id)) {
        byId.set(item.session_id, item);
      }
    });
    const offers = Array.from(byId.values());

    if (!offers.length) {
      offersListEl.innerHTML = `<div style="padding:18px;border:1px dashed #CBD5E1;border-radius:14px;color:#64748B;font-size:0.9rem;">No active or accepted deals yet. Select any product above and click <strong>Start Negotiation</strong>.</div>`;
      return;
    }

    offersListEl.innerHTML = offers
      .map((o) => {
        const displayStatus = o.display_status || 'Active';
        const price = o.negotiated_price || o.proposed_final_price || o.current_buyer_offer || o.original_price;
        const canWithdraw = displayStatus === 'Active';
        const canAddToCart = (displayStatus === 'Accepted' || displayStatus === 'Expiring Soon') && !o.is_expired && o.deal_code;
        const canEmailAlert = canAddToCart;
        const emailNote = o.expiry_reminder_sent_at
          ? `Expiry email sent to ${o.buyer_email || 'buyer'} at ${formatExactDateTime(o.expiry_reminder_sent_at)}`
          : o.buyer_email && o.expiry_reminder_enabled
            ? `Auto-email alert scheduled for ${o.buyer_email} before expiry`
            : '';
        const expiryLine = o.expires_at
          ? `Valid 48h from Seller acceptance (${escapeHtml(formatExactDateTime(o.seller_accepted_at))}) · Exact Expiry: <strong class="font-mono-tabular">${escapeHtml(formatExactDateTime(o.expires_at))}</strong>`
          : '48-hour checkout window starts as soon as the Seller accepts the deal.';

        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 16px;border:1px solid #E2E8F0;border-radius:16px;background:#F8FAFC;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:12px;flex:1;min-width:240px;">
              <img src="${escapeHtml(o.image || '')}" alt="${escapeHtml(o.product_name)}" style="width:56px;height:56px;border-radius:12px;object-fit:cover;background:#FFFFFF;" onerror="this.onerror=null;this.src='${fallbackImageSvg(o.product_name)}'">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                  <strong style="color:#0F172A;font-size:0.98rem;">${escapeHtml(o.product_name)}</strong>
                  ${statusBadgeHtml(displayStatus)}
                </div>
                <div style="font-size:0.84rem;color:#334155;">
                  Offer/Agreed Price: <strong class="font-mono-tabular" style="color:#059669;">${formatMoney(price)}</strong>
                  <span style="text-decoration:line-through;color:#94A3B8;margin-left:6px;">${formatMoney(o.original_price)}</span>
                  ${o.deal_code ? ` · Voucher <span class="font-mono-tabular" style="font-weight:700;">${escapeHtml(o.deal_code)}</span>` : ''}
                </div>
                <div style="font-size:0.78rem;color:#475569;margin-top:3px;">${expiryLine}</div>
                ${emailNote ? `<div style="font-size:0.75rem;color:#1D4ED8;margin-top:2px;font-weight:600;">${escapeHtml(emailNote)}</div>` : ''}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${canWithdraw ? `<button type="button" class="btn btn-sm btn-secondary buyer-withdraw-btn" data-sid="${escapeHtml(o.session_id)}" style="color:#BE123C;border-color:#FECDD3;background:#FFF1F2;">Withdraw Offer</button>` : ''}
              ${canEmailAlert ? `<button type="button" class="btn btn-sm btn-secondary buyer-email-alert-btn" data-sid="${escapeHtml(o.session_id)}" data-email="${escapeHtml(o.buyer_email || '')}">Email Expiry Alert</button>` : ''}
              ${canAddToCart ? `<button type="button" class="btn btn-sm btn-emerald buyer-add-deal-btn" data-sid="${escapeHtml(o.session_id)}">Add to Cart</button>` : ''}
              <a href="negotiate.html?session=${encodeURIComponent(o.session_id)}" class="btn btn-sm btn-primary">Open</a>
            </div>
          </div>
        `;
      })
      .join('');

    offersListEl.querySelectorAll('.buyer-withdraw-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = 'Withdrawing...';
        try {
          await Api.withdrawOffer(btn.dataset.sid);
          showToast('Offer withdrawn.', 'success');
          loadBuyerOffers();
        } catch (err) {
          showToast(err.message || 'Could not withdraw offer', 'error');
          btn.disabled = false;
          btn.textContent = 'Withdraw Offer';
        }
      });
    });

    offersListEl.querySelectorAll('.buyer-add-deal-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deal = offers.find((x) => x.session_id === btn.dataset.sid);
        if (!deal || deal.is_expired) return;
        Store.addToCart(
          {
            id: deal.product_id,
            name: deal.product_name,
            category: deal.category || 'Marketplace',
            image: deal.image || '',
            list_price: deal.original_price,
          },
          deal.negotiated_price,
          deal.deal_code,
          deal.expires_at
        );
        showToast(`Added ${deal.product_name} to Cart!`, 'success');
      });
    });

    offersListEl.querySelectorAll('.buyer-email-alert-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        let email = btn.dataset.email || Store.getAuth()?.user?.email || '';
        if (!email) {
          email = window.prompt('Enter buyer email to receive deal expiration alert before the 48h window ends:', '') || '';
        }
        email = email.trim();
        if (!email || !email.includes('@')) {
          showToast('Please provide a valid buyer email address.', 'error');
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Sending...';
        try {
          const res = await Api.sendExpiryEmail(btn.dataset.sid, email, true, true);
          if (res.email_result?.sent) {
            showToast(`Expiration email sent to ${email}!`, 'success');
          } else {
            showToast(res.email_result?.error || 'Could not send email via Resend.', 'error');
          }
          loadBuyerOffers();
        } catch (err) {
          showToast(err.message || 'Could not send expiration alert', 'error');
          btn.disabled = false;
          btn.textContent = 'Email Expiry Alert';
        }
      });
    });
  } catch {
    offersListEl.innerHTML = `<div style="color:#64748B;font-size:0.86rem;">Unable to load recent offer statuses right now.</div>`;
  }
}

searchInput?.addEventListener('input', renderMarketplaceGrid);
sortSelect?.addEventListener('change', renderMarketplaceGrid);

initHome();
