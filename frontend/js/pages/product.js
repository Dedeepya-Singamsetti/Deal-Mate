import { Api } from '../api.js';
import { Store } from '../store.js';
import { escapeHtml, fallbackImageSvg, formatMoney, initShell, showToast } from '../ui.js';

initShell('explore');

const root = document.getElementById('product-detail-root');
const params = new URLSearchParams(window.location.search);
const productId = params.get('id') || 'dm-laptop-pro-15';

async function loadProduct() {
  try {
    const p = await Api.getProduct(productId);
    const wishlisted = Store.isWishlisted(p.id);
    const compared = Store.isCompared(p.id);
    const defaultBudget = Math.round(p.typical_deal_price * 0.98);

    const sampleTurns = p.sample_negotiation?.length
      ? p.sample_negotiation
      : [
          { sender: 'buyer', round: 1, price: Math.round(p.list_price * 0.83), message: `Hi, would you accept ${formatMoney(Math.round(p.list_price * 0.83))} if I purchase today?` },
          { sender: 'seller', round: 1, price: Math.round(p.list_price * 0.92), message: `I can trim the price to ${formatMoney(Math.round(p.list_price * 0.92))} for a quick checkout.` },
          { sender: 'buyer', round: 2, price: p.typical_deal_price, message: `Meet me at ${formatMoney(p.typical_deal_price)} and it's a deal.` },
          { sender: 'seller', round: 2, price: p.typical_deal_price, message: `Accepted at ${formatMoney(p.typical_deal_price)}! Voucher unlocked.` },
        ];

    root.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:32px;align-items:start;">
        <!-- Left Media -->
        <div class="dm-card" style="overflow:hidden;padding:16px;">
          <div style="border-radius:18px;overflow:hidden;background:#F8FAFC;height:380px;">
            <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" style="width:100%;height:100%;object-fit:cover;"
                 onerror="this.onerror=null;this.src='${fallbackImageSvg(p.name)}'">
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 6px 4px;font-size:0.84rem;color:#475569;">
            <span>Seller: <strong style="color:#0F172A;">${escapeHtml(p.seller_name)}</strong></span>
            <span class="pill pill-emerald">${p.stock} in stock · Ready to ship</span>
          </div>
        </div>

        <!-- Right Info -->
        <div class="dm-card" style="padding:28px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
            <span class="pill pill-blue">${escapeHtml(p.category)} · ${escapeHtml(p.brand)}</span>
            <span style="font-size:0.88rem;font-weight:700;color:#D97706;">★ ${p.rating} (${p.reviews_count} verified reviews)</span>
          </div>

          <h1 style="font-size:clamp(1.7rem,2.8vw,2.25rem);font-weight:800;margin-bottom:12px;">${escapeHtml(p.name)}</h1>
          <p style="color:#475569;font-size:0.98rem;margin:0 0 22px;">${escapeHtml(p.description || p.short_description)}</p>

          <!-- Pricing Box -->
          <div style="background:#F8FAFC;border:1px solid #DBEAFE;border-radius:18px;padding:18px;margin-bottom:22px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
              <div>
                <div style="font-size:0.78rem;color:#64748B;font-weight:700;">Max Price (Set by Seller)</div>
                <div class="font-mono-tabular" style="font-size:1.65rem;font-weight:800;color:#0F172A;">${formatMoney(p.list_price)}</div>
              </div>
              <div>
                <div style="font-size:0.78rem;color:#059669;font-weight:700;">Typical AI Deal Price</div>
                <div class="font-mono-tabular" style="font-size:1.65rem;font-weight:800;color:#059669;">${formatMoney(p.typical_deal_price)}</div>
                <div style="font-size:0.76rem;color:#047857;font-weight:600;">Potential savings: ${formatMoney(p.list_price - p.typical_deal_price)} (${p.potential_savings_pct || 14}%)</div>
              </div>
            </div>
          </div>

          <!-- Quick Negotiation Starter -->
          <div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:18px;padding:18px;margin-bottom:20px;">
            <label class="dm-label" for="pd-target-budget" style="display:block;margin-bottom:8px;">
              Set Your Target Budget (₹) &amp; Launch AI Negotiation
            </label>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <input type="number" id="pd-target-budget" class="dm-input font-mono-tabular" value="${defaultBudget}" min="100" max="${p.list_price}" style="flex:1;min-width:140px;background:#FFFFFF;" />
              <button type="button" id="pd-start-neg" class="btn btn-primary">Start Negotiation →</button>
            </div>
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" id="pd-add-cart" class="btn btn-secondary" style="flex:1;">Add to Cart (${formatMoney(p.list_price)})</button>
            <button type="button" id="pd-wish" class="btn ${wishlisted ? 'btn-primary' : 'btn-secondary'}">${wishlisted ? '♥ Wishlisted' : '♡ Wishlist'}</button>
            <button type="button" id="pd-compare" class="btn ${compared ? 'btn-primary' : 'btn-secondary'}">${compared ? '✓ Comparing' : '⇄ Compare'}</button>
          </div>
        </div>
      </div>

      <!-- Specs & Sample Negotiation -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:28px;margin-top:32px;">
        <section class="dm-card" style="padding:26px;">
          <h2 style="font-size:1.3rem;margin-bottom:16px;">Technical Specifications</h2>
          <table style="width:100%;border-collapse:collapse;font-size:0.92rem;">
            ${Object.entries(p.specs || {})
              .map(
                ([k, v]) => `
                <tr>
                  <td style="padding:10px 4px;border-bottom:1px solid #F1F5F9;color:#64748B;font-weight:600;">${escapeHtml(k)}</td>
                  <td style="padding:10px 4px;border-bottom:1px solid #F1F5F9;color:#0F172A;font-weight:600;text-align:right;">${escapeHtml(v)}</td>
                </tr>
              `
              )
              .join('')}
          </table>
        </section>

        <section class="ai-arena" style="padding:26px;">
          <div class="arena-grid-dots"></div>
          <div style="position:relative;z-index:1;">
            <span class="pill" style="background:rgba(56,189,248,0.16);color:#BAE6FD;border:1px solid rgba(56,189,248,0.35);margin-bottom:10px;">Sample AI Exchange</span>
            <h2 style="font-size:1.3rem;color:#FFFFFF;margin-bottom:14px;">How Buyers Negotiate This Item</h2>
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${sampleTurns
                .map((t) => {
                  const isBuyer = t.sender === 'buyer';
                  return `
                    <div style="align-self:${isBuyer ? 'flex-start' : 'flex-end'};max-width:90%;padding:10px 14px;border-radius:14px;background:${isBuyer ? 'rgba(30,58,138,0.55)' : 'rgba(124,45,18,0.45)'};border:1px solid ${isBuyer ? 'rgba(96,165,250,0.35)' : 'rgba(251,146,60,0.35)'};font-size:0.84rem;">
                      <div style="font-size:0.72rem;font-weight:700;color:${isBuyer ? '#93C5FD' : '#FDBA74'};margin-bottom:3px;">
                        ${isBuyer ? 'Buyer' : 'Seller'} · Round ${t.round} (${formatMoney(t.price)})
                      </div>
                      <div style="color:#F8FAFC;">${escapeHtml(t.message)}</div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </section>
      </div>
    `;

    document.getElementById('pd-start-neg').addEventListener('click', () => {
      const budget = Number(document.getElementById('pd-target-budget').value) || defaultBudget;
      window.location.href = `negotiate.html?id=${encodeURIComponent(p.id)}&budget=${encodeURIComponent(budget)}`;
    });

    document.getElementById('pd-add-cart').addEventListener('click', () => {
      Store.addToCart(p);
      showToast(`Added ${p.name} to Cart`, 'success');
    });

    document.getElementById('pd-wish').addEventListener('click', (e) => {
      const added = Store.toggleWishlist(p);
      e.currentTarget.textContent = added ? '♥ Wishlisted' : '♡ Wishlist';
      e.currentTarget.className = `btn ${added ? 'btn-primary' : 'btn-secondary'}`;
      showToast(added ? 'Saved to Wishlist' : 'Removed from Wishlist');
    });

    document.getElementById('pd-compare').addEventListener('click', (e) => {
      const res = Store.toggleCompare(p);
      if (res.limitReached) return showToast('Compare up to 3 products at a time', 'error');
      e.currentTarget.textContent = res.added ? '✓ Comparing' : '⇄ Compare';
      e.currentTarget.className = `btn ${res.added ? 'btn-primary' : 'btn-secondary'}`;
    });
  } catch (err) {
    root.innerHTML = `<div class="dm-card" style="padding:40px;text-align:center;"><h2>Product not found</h2><p>${escapeHtml(err.message)}</p><a href="explore.html" class="btn btn-primary">Browse Catalog</a></div>`;
  }
}

loadProduct();
