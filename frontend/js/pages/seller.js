import { Api } from '../api.js';
import { Store } from '../store.js';
import { escapeHtml, fallbackImageSvg, formatMoney, initShell, renderConvergenceChartSvg, showToast } from '../ui.js';

Store.setRole('seller');
initShell('seller');

const tabBtns = document.querySelectorAll('.seller-tab-btn');
const panels = {
  add: document.getElementById('seller-tab-add'),
  inventory: document.getElementById('seller-tab-inventory'),
  live: document.getElementById('seller-tab-live'),
  pending: document.getElementById('seller-tab-pending'),
};

let activeTab = 'add';
let pendingFilter = 'all';
let selectedDealId = null;
let sellerSessions = [];

function switchTab(tab) {
  activeTab = tab;
  Object.entries(panels).forEach(([k, el]) => {
    el.style.display = k === tab ? 'block' : 'none';
  });
  tabBtns.forEach((b) => {
    const isMatch = b.dataset.tab === tab;
    b.className = `btn btn-sm ${isMatch ? 'btn-primary' : 'btn-secondary'} seller-tab-btn`;
  });
  if (tab !== 'add') refreshSellerData();
}

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// --- Live Add Product Preview ---
const spName = document.getElementById('sp-name');
const spList = document.getElementById('sp-list-price');
const spFloor = document.getElementById('sp-floor-price');
const spStock = document.getElementById('sp-stock');
const spDisc = document.getElementById('sp-discount');
const spImg = document.getElementById('sp-image');

function syncPreview() {
  const listVal = Number(spList.value) || 0;
  const discVal = Number(spDisc.value) || 10;
  const capFloor = Math.round(listVal * (1 - discVal / 100));
  document.getElementById('sp-discount-val').textContent = String(discVal);
  document.getElementById('sp-discount-cap').textContent = `Discount cap floor: ${formatMoney(capFloor)}`;

  document.getElementById('prev-name').textContent = spName.value || 'New Product';
  document.getElementById('prev-list').textContent = formatMoney(listVal);
  document.getElementById('prev-floor').textContent = formatMoney(Number(spFloor.value) || 0);
  document.getElementById('prev-stock').textContent = spStock.value || '1';
  document.getElementById('prev-disc').textContent = `${discVal}%`;
  const benefit = document.querySelector('input[name="sp-benefit"]:checked')?.value || 'Free delivery';
  document.getElementById('prev-benefit').textContent = benefit;
  const prevImg = document.getElementById('prev-img');
  prevImg.src = spImg.value.trim() || fallbackImageSvg(spName.value);
  prevImg.onerror = () => {
    prevImg.onerror = null;
    prevImg.src = fallbackImageSvg(spName.value);
  };
}

[spName, spList, spFloor, spStock, spDisc, spImg].forEach((el) => el.addEventListener('input', syncPreview));
document.querySelectorAll('input[name="sp-benefit"]').forEach((el) => el.addEventListener('change', syncPreview));
syncPreview();

// --- Publish Product ---
document.getElementById('seller-add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('sp-publish-btn');
  btn.disabled = true;
  btn.textContent = 'Publishing...';
  try {
    const benefit = document.querySelector('input[name="sp-benefit"]:checked')?.value || 'Free delivery';
    const res = await Api.publishSellerProduct({
      name: spName.value.trim(),
      list_price: Number(spList.value),
      floor_price: Number(spFloor.value),
      stock: Number(spStock.value),
      category: document.getElementById('sp-category').value,
      image: spImg.value.trim(),
      max_discount_pct: Number(spDisc.value),
      alternative_benefit: benefit,
      short_description: document.getElementById('sp-desc').value.trim(),
    });
    showToast(res.message, 'success');
    await refreshSellerData();
    switchTab('inventory');
  } catch (err) {
    showToast(err.message || 'Could not publish product', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '+ Publish Product to DEAL-MATE';
  }
});

async function refreshSellerData() {
  try {
    const [inv, negs] = await Promise.all([Api.getSellerInventory(), Api.getSellerNegotiations()]);
    document.getElementById('seller-kpi-skus').textContent = String(inv.active_skus);
    document.getElementById('seller-kpi-awaiting').textContent = String(inv.awaiting_approval);
    document.getElementById('tab-btn-inventory').textContent = `Seller Inventory (${inv.active_skus})`;
    document.getElementById('tab-btn-live').textContent = `Live Negotiation (${negs.live.length})`;
    document.getElementById('tab-btn-pending').textContent = `Pending & Completed (${negs.pending_approval.length + negs.completed.length})`;

    renderInventory(inv.inventory);
    renderLive(negs.live);
    sellerSessions = [...negs.pending_approval, ...negs.completed];
    renderPendingAndCompleted();
  } catch {
    // ignore if offline
  }
}

function renderInventory(items) {
  const wrap = document.getElementById('seller-inventory-table');
  wrap.innerHTML = `
    <table style="width:100%;border-collapse:collapse;font-size:0.9rem;">
      <thead>
        <tr style="text-align:left;color:#64748B;border-bottom:1px solid #E2E8F0;">
          <th style="padding:10px 8px;">Product</th>
          <th style="padding:10px 8px;">Listed / Max Price</th>
          <th style="padding:10px 8px;">Private Floor</th>
          <th style="padding:10px 8px;">Stock</th>
          <th style="padding:10px 8px;">Max Discount</th>
          <th style="padding:10px 8px;">Seller Benefit</th>
          <th style="padding:10px 8px;text-align:right;">Action</th>
        </tr>
      </thead>
      <tbody>
        ${items
          .map(
            (p) => {
              const isUploaded = p.is_uploaded || String(p.id).startsWith('dm-seller-');
              return `
          <tr style="border-bottom:1px solid #F1F5F9;">
            <td style="padding:12px 8px;">
              <div style="font-weight:700;color:#0F172A;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span>${escapeHtml(p.name)}</span>
                ${isUploaded ? '<span class="pill pill-blue" style="font-size:0.68rem;padding:2px 8px;">Uploaded</span>' : ''}
              </div>
              <div style="font-size:0.76rem;color:#64748B;">${escapeHtml(p.category)} · ${escapeHtml(p.seller_name)}</div>
            </td>
            <td class="font-mono-tabular" style="padding:12px 8px;font-weight:700;">${formatMoney(p.list_price)}</td>
            <td class="font-mono-tabular" style="padding:12px 8px;font-weight:700;color:#059669;">${formatMoney(p.floor_price)}</td>
            <td class="font-mono-tabular" style="padding:12px 8px;">${p.stock}</td>
            <td class="font-mono-tabular" style="padding:12px 8px;">${p.max_discount_pct || 15}%</td>
            <td style="padding:12px 8px;"><span class="pill pill-blue">${escapeHtml(p.alternative_benefit || 'Free delivery')}</span></td>
            <td style="padding:12px 8px;text-align:right;">
              <button type="button" class="btn btn-sm btn-secondary seller-remove-btn" data-id="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}" style="color:#E11D48;border-color:#FECDD3;">
                Remove
              </button>
            </td>
          </tr>
        `;
            }
          )
          .join('')}
      </tbody>
    </table>
  `;

  wrap.querySelectorAll('.seller-remove-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const name = btn.dataset.name;
      btn.disabled = true;
      btn.textContent = 'Removing...';
      try {
        await Api.deleteSellerProduct(id);
        showToast(`Removed "${name}" from inventory`, 'success');
        await refreshSellerData();
      } catch (err) {
        showToast(err.message || 'Could not remove product', 'error');
        btn.disabled = false;
        btn.textContent = 'Remove';
      }
    });
  });
}

function renderLive(liveList) {
  const wrap = document.getElementById('seller-live-wrap');
  if (!liveList.length) {
    wrap.innerHTML = `
      <div style="text-align:center;padding:36px 16px;">
        <h3 style="margin-bottom:6px;">There are no live negotiations right now</h3>
        <p style="color:#64748B;margin:0;">When a buyer starts negotiating one of your products, their live session streams here automatically.</p>
      </div>
    `;
    return;
  }

  wrap.innerHTML = liveList
    .map(
      (s) => `
    <div style="padding:18px;border:1px solid #DBEAFE;border-radius:18px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <div>
          <span class="pill pill-blue">Live Round ${s.round}/${s.max_rounds}</span>
          <strong style="margin-left:8px;font-size:1.05rem;">${escapeHtml(s.product.name)}</strong>
        </div>
        <div class="font-mono-tabular" style="font-size:0.88rem;">
          Buyer: <strong>${formatMoney(s.current_buyer_offer)}</strong> · Seller Ask: <strong>${formatMoney(s.current_seller_ask)}</strong> · Private Floor: <strong style="color:#059669;">${formatMoney(s.private_floor)}</strong>
        </div>
      </div>
      ${renderConvergenceChartSvg(s.round_history, s.original_price, null, false)}
    </div>
  `
    )
    .join('');
}

document.querySelectorAll('.sp-filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    pendingFilter = btn.dataset.filter;
    document.querySelectorAll('.sp-filter-btn').forEach((b) => {
      b.className = `btn btn-sm ${b.dataset.filter === pendingFilter ? 'btn-primary' : 'btn-secondary'} sp-filter-btn`;
    });
    renderPendingAndCompleted();
  });
});

function renderPendingAndCompleted() {
  const listWrap = document.getElementById('seller-deals-list');
  const detailWrap = document.getElementById('seller-deal-detail');

  let filtered = sellerSessions;
  if (pendingFilter === 'pending') {
    filtered = sellerSessions.filter((s) => s.status === 'pending_approval');
  } else if (pendingFilter === 'completed') {
    filtered = sellerSessions.filter((s) => s.status === 'accepted' || s.status === 'rejected');
  }

  if (!filtered.length) {
    listWrap.innerHTML = `<p style="color:#64748B;font-size:0.86rem;margin:8px 0;">No negotiations in this filter yet.</p>`;
    detailWrap.innerHTML = `
      <div style="text-align:center;padding:36px 16px;">
        <h3 style="margin-bottom:8px;">No Deals Awaiting Approval Yet</h3>
        <p style="color:#64748B;margin:0 0 18px;">Once a Buyer completes an AI negotiation and clicks "Approve &amp; Send to Seller", it appears here for your final Seller sign-off.</p>
        <a href="negotiate.html" class="btn btn-secondary">Launch Test Negotiation</a>
      </div>
    `;
    return;
  }

  if (!selectedDealId || !filtered.some((s) => s.session_id === selectedDealId)) {
    selectedDealId = filtered[0].session_id;
  }

  listWrap.innerHTML = filtered
    .map((s) => {
      const isSelected = s.session_id === selectedDealId;
      const price = s.negotiated_price || s.proposed_final_price || s.current_seller_ask;
      const pillCls = s.status === 'accepted' ? 'pill-emerald' : s.status === 'rejected' ? 'pill-orange' : 'pill-blue';
      const label = s.status === 'accepted' ? 'Confirmed' : s.status === 'rejected' ? 'Rejected' : 'Needs Seller Approval';
      return `
        <button type="button" class="seller-deal-item" data-sid="${escapeHtml(s.session_id)}"
                style="text-align:left;padding:12px;border-radius:14px;border:2px solid ${isSelected ? '#2563EB' : '#E2E8F0'};background:${isSelected ? '#EFF6FF' : '#FFFFFF'};cursor:pointer;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
            <strong style="font-size:0.9rem;color:#0F172A;">${escapeHtml(s.product.name)}</strong>
            <span class="pill ${pillCls}" style="font-size:0.68rem;">${label}</span>
          </div>
          <div class="font-mono-tabular" style="font-size:0.8rem;color:#475569;">
            Proposed: <strong>${formatMoney(price)}</strong> · ${s.round} Rounds
          </div>
        </button>
      `;
    })
    .join('');

  listWrap.querySelectorAll('.seller-deal-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedDealId = btn.dataset.sid;
      renderPendingAndCompleted();
    });
  });

  const active = filtered.find((s) => s.session_id === selectedDealId);
  if (!active) return;

  const finalPrice = active.negotiated_price || active.proposed_final_price || active.current_seller_ask;
  const aboveFloor = finalPrice >= active.private_floor;

  detailWrap.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
      <div>
        <div style="font-size:0.78rem;color:#64748B;font-weight:700;">Negotiation Summary</div>
        <h2 style="margin:2px 0 0;font-size:1.45rem;">${escapeHtml(active.product.name)}</h2>
      </div>
      <div style="text-align:right;">
        <div style="font-size:0.74rem;color:#64748B;">Proposed Price vs Private Floor</div>
        <div class="font-mono-tabular" style="font-size:1.15rem;font-weight:800;color:${aboveFloor ? '#059669' : '#E11D48'};">
          ${formatMoney(finalPrice)} (${aboveFloor ? 'Above' : 'Below'} ${formatMoney(active.private_floor)} floor)
        </div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:18px;padding:14px;background:#F8FAFC;border-radius:16px;border:1px solid #E2E8F0;">
      <div>
        <div style="font-size:0.74rem;color:#64748B;">Your Listed Price</div>
        <div class="font-mono-tabular" style="font-weight:700;">${formatMoney(active.original_price)}</div>
      </div>
      <div>
        <div style="font-size:0.74rem;color:#64748B;">Buyer Decision</div>
        <div style="font-weight:700;color:${active.buyer_approval === 'approved' ? '#059669' : '#D97706'};">
          ${active.buyer_approval === 'approved' ? 'Approved by Buyer' : active.buyer_approval === 'rejected' ? 'Rejected by Buyer' : 'Awaiting Buyer'}
        </div>
      </div>
      <div>
        <div style="font-size:0.74rem;color:#64748B;">Seller Benefit</div>
        <div style="font-weight:700;">${escapeHtml(active.alternative_benefit || 'Free delivery')}</div>
      </div>
    </div>

    ${
      active.status === 'accepted'
        ? `<div style="padding:16px;border-radius:16px;background:#ECFDF5;border:1px solid #A7F3D0;color:#047857;font-weight:700;margin-bottom:18px;">
            ✓ Approved at ${formatMoney(finalPrice)} · Voucher ${escapeHtml(active.deal_code)} Confirmed
           </div>`
        : active.status === 'rejected'
          ? `<div style="padding:16px;border-radius:16px;background:#FEF2F2;border:1px solid #FECDD3;color:#BE123C;font-weight:700;margin-bottom:18px;">
              ✕ Offer Rejected
             </div>`
          : `<div style="padding:18px;border-radius:16px;background:#EFF6FF;border:1px solid #BFDBFE;margin-bottom:18px;">
              <div style="font-weight:700;margin-bottom:4px;">Do you accept this negotiated price of ${formatMoney(finalPrice)}?</div>
              <div style="font-size:0.82rem;color:#475569;margin-bottom:14px;">Your decision syncs immediately with the Buyer's Negotiation Studio and My Deals ledger.</div>
              <div style="display:flex;gap:10px;flex-wrap:wrap;">
                <button type="button" id="seller-approve-offer-btn" class="btn btn-emerald" style="flex:1;">✓ Approve at ${formatMoney(finalPrice)}</button>
                <button type="button" id="seller-reject-offer-btn" class="btn btn-secondary" style="color:#E11D48;">✕ Reject Offer</button>
              </div>
             </div>`
    }

    <div>
      <div style="font-size:0.82rem;font-weight:700;color:#334155;margin-bottom:8px;">Buyer &amp; Seller Price Convergence Chart</div>
      ${renderConvergenceChartSvg(active.round_history, active.original_price, finalPrice, false)}
    </div>
  `;

  document.getElementById('seller-approve-offer-btn')?.addEventListener('click', async () => {
    try {
      const updated = await Api.approveNegotiation(active.session_id, 'seller', true);
      if (updated.status === 'accepted') {
        Store.saveNegotiatedDeal({
          session_id: updated.session_id,
          product_id: updated.product.id,
          product_name: updated.product.name,
          original_price: updated.original_price,
          negotiated_price: updated.negotiated_price,
          savings_amount: updated.savings_amount,
          deal_code: updated.deal_code,
          image: updated.product.image,
          category: updated.product.category,
        });
      }
      showToast(
        updated.status === 'accepted'
          ? `Deal confirmed at ${formatMoney(finalPrice)} and added to My Deals! Voucher ${updated.deal_code}`
          : 'Seller approved! Waiting for Buyer confirmation.',
        'success'
      );
      await refreshSellerData();
    } catch (err) {
      showToast(err.message || 'Approval failed', 'error');
    }
  });

  document.getElementById('seller-reject-offer-btn')?.addEventListener('click', async () => {
    try {
      await Api.approveNegotiation(active.session_id, 'seller', false);
      showToast('Offer rejected by Seller', 'info');
      await refreshSellerData();
    } catch (err) {
      showToast(err.message || 'Rejection failed', 'error');
    }
  });
}

// Handle deep-linking to ?tab=pending&session=...
const qs = new URLSearchParams(window.location.search);
if (qs.get('session')) selectedDealId = qs.get('session');
const initTab = qs.get('tab');
if (initTab && panels[initTab]) {
  switchTab(initTab);
} else {
  refreshSellerData();
}
