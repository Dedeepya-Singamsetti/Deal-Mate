import { Api } from '../api.js';
import { Store } from '../store.js';
import { escapeHtml, fallbackImageSvg, formatExactDateTime, formatMoney, initShell, showToast, statusBadgeHtml } from '../ui.js';

initShell('dashboard');

const root = document.getElementById('dashboard-root');

async function renderDashboard() {
  const auth = Store.getAuth();
  const wishlist = Store.getWishlist();

  let backendData = {
    metrics: { total_saved: 8000, completed_orders: 2, active_negotiations: 0, won_deals: 2 },
    orders: [],
    approved_deals: [],
    recent_negotiations: [],
    groq_status: { configured_key_count: 0, active_slot: null, slots: [] },
  };

  try {
    backendData = await Api.getDashboard();
  } catch {
    // gracefully render local state if backend offline
  }

  // Merge backend dual-approved deals into local Store so "My Deals" always stays synced
  const backendApprovedMap = new Map();
  (backendData.approved_deals || []).forEach((d) => {
    backendApprovedMap.set(d.session_id, d);
    Store.saveNegotiatedDeal({
      session_id: d.session_id,
      product_id: d.product_id,
      product_name: d.product_name,
      original_price: d.original_price,
      negotiated_price: d.negotiated_price,
      savings_amount: d.savings_amount,
      deal_code: d.deal_code,
      image: d.image,
      category: d.category,
      seller_accepted_at: d.seller_accepted_at || null,
      expires_at: d.expires_at || null,
      display_status: d.display_status || 'Accepted',
      is_expired: Boolean(d.is_expired),
      buyer_email: d.buyer_email || null,
      expiry_reminder_enabled: d.expiry_reminder_enabled !== false,
      expiry_reminder_sent_at: d.expiry_reminder_sent_at || null,
    });
  });

  const localDeals = Store.getSavedDeals().map((d) => {
    const live = backendApprovedMap.get(d.session_id);
    if (!live) {
      const localExpired = d.expires_at ? new Date(d.expires_at) <= new Date() : false;
      return {
        ...d,
        is_expired: Boolean(d.is_expired || localExpired),
        display_status: localExpired ? 'Expired' : d.display_status || 'Accepted',
      };
    }
    return {
      ...d,
      seller_accepted_at: live.seller_accepted_at,
      expires_at: live.expires_at,
      display_status: live.display_status,
      is_expired: Boolean(live.is_expired),
      buyer_email: live.buyer_email || d.buyer_email || null,
      expiry_reminder_enabled: live.expiry_reminder_enabled !== false,
      expiry_reminder_sent_at: live.expiry_reminder_sent_at || null,
    };
  });
  const recentOffers = backendData.recent_negotiations || [];
  const m = backendData.metrics;
  const userName = auth?.user?.full_name || 'Alex Chen';
  const userRole = auth?.user?.role ? auth.user.role.toUpperCase() : 'BUYER';
  const groq = backendData.groq_status;

  root.innerHTML = `
    <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:26px;">
      <div>
        <span class="pill pill-blue" style="margin-bottom:8px;">${escapeHtml(userRole)} Workspace</span>
        <h1 style="font-size:clamp(1.75rem,3vw,2.35rem);font-weight:800;margin:0;">My Deals &amp; Dashboard · ${escapeHtml(userName)}</h1>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <a href="buyer.html" class="btn btn-secondary">← Back to Buyer Home</a>
        <a href="negotiate.html" class="btn btn-primary">+ New Negotiation</a>
      </div>
    </div>

    <!-- KPI Grid -->
    <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:18px;margin-bottom:28px;">
      <div class="dm-card" style="padding:20px;">
        <div style="font-size:0.78rem;color:#64748B;font-weight:700;">Total Negotiated Savings</div>
        <div class="font-mono-tabular" style="font-size:1.85rem;font-weight:800;color:#059669;margin-top:4px;">${formatMoney(m.total_saved)}</div>
      </div>
      <div class="dm-card" style="padding:20px;">
        <div style="font-size:0.78rem;color:#64748B;font-weight:700;">Approved Deals (My Deals)</div>
        <div class="font-mono-tabular" style="font-size:1.85rem;font-weight:800;color:#1D4ED8;margin-top:4px;">${localDeals.length}</div>
      </div>
      <div class="dm-card" style="padding:20px;">
        <div style="font-size:0.78rem;color:#64748B;font-weight:700;">Completed Orders</div>
        <div class="font-mono-tabular" style="font-size:1.85rem;font-weight:800;color:#0F172A;margin-top:4px;">${m.completed_orders}</div>
      </div>
      <div class="dm-card" style="padding:20px;">
        <div style="font-size:0.78rem;color:#64748B;font-weight:700;">Wishlist Items</div>
        <div class="font-mono-tabular" style="font-size:1.85rem;font-weight:800;color:#0F172A;margin-top:4px;">${wishlist.length}</div>
      </div>
    </section>

    <div style="display:grid;grid-template-columns:1.25fr 1fr;gap:24px;align-items:start;" class="dash-grid">
      <!-- Left Column: My Approved Deals & Order History -->
      <div style="display:flex;flex-direction:column;gap:24px;">
        <section id="my-deals" class="dm-card" style="padding:24px;border:2px solid #BFDBFE;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:8px;">
            <h2 style="font-size:1.25rem;margin:0;">My Approved Deals (${localDeals.length})</h2>
            <span class="pill pill-emerald">Approved by Buyer &amp; Seller</span>
          </div>
          ${
            localDeals.length === 0
              ? `<p style="color:#64748B;margin:0;">No approved deals yet. Once both Buyer and Seller approve a negotiated price, the product automatically appears here ready for Cart checkout.</p>`
              : `<div style="display:flex;flex-direction:column;gap:12px;">
                  ${localDeals
                    .map(
                      (d) => {
                        const status = d.display_status || 'Accepted';
                        const isBlocked = d.is_expired || status === 'Expired' || status === 'Withdrawn';
                        return `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px;border:1px solid #DBEAFE;border-radius:16px;flex-wrap:wrap;background:#F8FAFF;">
                      <div style="display:flex;align-items:center;gap:12px;">
                        <img src="${escapeHtml(d.image || '')}" alt="${escapeHtml(d.product_name)}" style="width:58px;height:58px;border-radius:12px;object-fit:cover;" onerror="this.src='${fallbackImageSvg(d.product_name)}'">
                        <div>
                          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:2px;">
                            <span style="font-weight:700;color:#0F172A;">${escapeHtml(d.product_name)}</span>
                            ${statusBadgeHtml(status)}
                          </div>
                          <div style="font-size:0.82rem;color:#059669;font-weight:700;">
                            Final Price: <span class="font-mono-tabular">${formatMoney(d.negotiated_price)}</span>
                            <span style="text-decoration:line-through;color:#94A3B8;margin-left:6px;">${formatMoney(d.original_price)}</span>
                            · Voucher ${escapeHtml(d.deal_code)}
                          </div>
                          <div style="font-size:0.76rem;color:${isBlocked ? '#BE123C' : '#475569'};margin-top:3px;">
                            Valid 48h from Seller acceptance · Exact Expiry: <strong class="font-mono-tabular">${escapeHtml(formatExactDateTime(d.expires_at))}</strong>
                          </div>
                          ${
                            d.expiry_reminder_sent_at
                              ? `<div style="font-size:0.74rem;color:#1D4ED8;font-weight:600;margin-top:2px;">Expiry alert emailed to ${escapeHtml(d.buyer_email || 'buyer')} at ${escapeHtml(formatExactDateTime(d.expiry_reminder_sent_at))}</div>`
                              : d.buyer_email && d.expiry_reminder_enabled
                                ? `<div style="font-size:0.74rem;color:#1D4ED8;font-weight:600;margin-top:2px;">Auto-alert scheduled for ${escapeHtml(d.buyer_email)} before expiry</div>`
                                : ''
                          }
                        </div>
                      </div>
                      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                        ${
                          isBlocked
                            ? `<a href="negotiate.html?id=${encodeURIComponent(d.product_id)}" class="btn btn-sm btn-secondary">Renegotiate</a>`
                            : `<button type="button" class="btn btn-sm btn-secondary dash-email-alert" data-sid="${escapeHtml(d.session_id)}" data-email="${escapeHtml(d.buyer_email || '')}">Email Expiry Alert</button>
                               <button type="button" class="btn btn-sm btn-emerald dash-add-deal" data-sid="${escapeHtml(d.session_id)}">Add to Cart</button>`
                        }
                      </div>
                    </div>
                  `;
                      }
                    )
                    .join('')}
                </div>`
          }
        </section>

        <section class="dm-card" style="padding:24px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
            <div>
              <h2 style="font-size:1.2rem;margin:0;">Active Offers &amp; Status History (${recentOffers.length})</h2>
              <p style="margin:2px 0 0;font-size:0.82rem;color:#64748B;">Deals expire 48 hours after Seller acceptance. Active offers can be withdrawn anytime.</p>
            </div>
          </div>
          ${
            recentOffers.length === 0
              ? `<p style="color:#64748B;margin:0;">No negotiation offers recorded yet.</p>`
              : `<div style="display:flex;flex-direction:column;gap:10px;">
                  ${recentOffers
                    .map((o) => {
                      const status = o.display_status || 'Active';
                      const canWithdraw = status === 'Active';
                      const price = o.negotiated_price || o.proposed_final_price || o.current_buyer_offer || o.original_price;
                      return `
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid #E2E8F0;border-radius:14px;flex-wrap:wrap;">
                          <div>
                            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px;">
                              <strong style="color:#0F172A;font-size:0.94rem;">${escapeHtml(o.product_name)}</strong>
                              ${statusBadgeHtml(status)}
                            </div>
                            <div style="font-size:0.8rem;color:#475569;">
                              Price: <strong class="font-mono-tabular">${formatMoney(price)}</strong>
                              · ${o.expires_at ? `Expires: <strong class="font-mono-tabular">${escapeHtml(formatExactDateTime(o.expires_at))}</strong>` : '48h validity begins once Seller accepts'}
                            </div>
                          </div>
                          <div style="display:flex;gap:8px;align-items:center;">
                            ${canWithdraw ? `<button type="button" class="btn btn-sm btn-secondary dash-withdraw-offer" data-sid="${escapeHtml(o.session_id)}" style="color:#BE123C;border-color:#FECDD3;background:#FFF1F2;">Withdraw Offer</button>` : ''}
                            <a href="negotiate.html?session=${encodeURIComponent(o.session_id)}" class="btn btn-sm btn-secondary">Open</a>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </section>

        <section class="dm-card" style="padding:24px;">
          <h2 style="font-size:1.2rem;margin-bottom:16px;">Order History</h2>
          ${
            backendData.orders.length === 0
              ? `<p style="color:#64748B;margin:0;">No orders yet. Start negotiating and checkout from your cart!</p>`
              : `<div style="overflow-x:auto;">
                  <table style="width:100%;border-collapse:collapse;font-size:0.88rem;">
                    <thead>
                      <tr style="text-align:left;color:#64748B;border-bottom:1px solid #E2E8F0;">
                        <th style="padding:8px 6px;">Order</th>
                        <th style="padding:8px 6px;">Product</th>
                        <th style="padding:8px 6px;">Paid</th>
                        <th style="padding:8px 6px;">Saved</th>
                        <th style="padding:8px 6px;">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${backendData.orders
                        .map(
                          (o) => `
                        <tr style="border-bottom:1px solid #F1F5F9;">
                          <td class="font-mono-tabular" style="padding:10px 6px;font-weight:700;">${escapeHtml(o.order_id)}</td>
                          <td style="padding:10px 6px;">${escapeHtml(o.product_name)}</td>
                          <td class="font-mono-tabular" style="padding:10px 6px;font-weight:700;">${formatMoney(o.paid_price)}</td>
                          <td class="font-mono-tabular" style="padding:10px 6px;color:#059669;font-weight:700;">${formatMoney(o.saved)}</td>
                          <td style="padding:10px 6px;"><span class="pill pill-emerald">${escapeHtml(o.status)}</span></td>
                        </tr>
                      `
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </section>
      </div>

      <!-- Right Column: Wishlist & Groq 3-Key Health -->
      <div style="display:flex;flex-direction:column;gap:24px;">
        <section id="wishlist" class="dm-card" style="padding:24px;">
          <h2 style="font-size:1.2rem;margin-bottom:14px;">Saved Wishlist (${wishlist.length})</h2>
          ${
            wishlist.length === 0
              ? `<p style="color:#64748B;margin:0;">Tap the heart icon on any product in <a href="explore.html" style="color:#2563EB;font-weight:700;">Explore</a> to save it here.</p>`
              : `<div style="display:flex;flex-direction:column;gap:10px;">
                  ${wishlist
                    .map(
                      (w) => `
                    <div style="display:flex;align-items:center;gap:12px;padding:10px;border:1px solid #E2E8F0;border-radius:14px;">
                      <img src="${escapeHtml(w.image)}" alt="${escapeHtml(w.name)}" style="width:52px;height:52px;border-radius:10px;object-fit:cover;" onerror="this.src='${fallbackImageSvg(w.name)}'">
                      <div style="flex:1;min-width:120px;">
                        <a href="product.html?id=${encodeURIComponent(w.id)}" style="font-weight:700;font-size:0.9rem;">${escapeHtml(w.name)}</a>
                        <div class="font-mono-tabular" style="font-size:0.8rem;color:#059669;">Target ${formatMoney(w.typical_deal_price)}</div>
                      </div>
                      <a href="negotiate.html?id=${encodeURIComponent(w.id)}" class="btn btn-sm btn-primary">Start Negotiation</a>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </section>

        <section class="ai-arena" style="padding:22px;">
          <div class="arena-grid-dots"></div>
          <div style="position:relative;z-index:1;">
            <span class="pill" style="background:rgba(56,189,248,0.16);color:#BAE6FD;border:1px solid rgba(56,189,248,0.35);margin-bottom:8px;">System Health</span>
            <h2 style="color:#FFFFFF;font-size:1.15rem;margin-bottom:8px;">Service Status (${groq.configured_key_count || 0}/3 Active)</h2>
            <p style="color:#94A3B8;font-size:0.82rem;margin:0 0 14px;">
              Real-time negotiation engine monitor
            </p>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${
                groq.slots && groq.slots.length > 0
                  ? groq.slots
                      .map((s) => {
                        const roleName =
                          s.slot === 1
                            ? 'Buyer Channel'
                            : s.slot === 2
                              ? 'Seller Channel'
                              : 'Backup Channel';
                        return `
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-radius:12px;background:rgba(15,23,42,0.72);border:1px solid ${s.healthy ? 'rgba(16,185,129,0.4)' : 'rgba(249,115,22,0.45)'};font-size:0.8rem;">
                      <span>Channel #${s.slot} · <strong>${roleName}</strong></span>
                      <span style="font-weight:700;color:${s.healthy ? '#34D399' : '#FB923C'};">${s.healthy ? 'Healthy' : 'Cooldown'} · ${s.total_calls} calls</span>
                    </div>
                  `;
                      })
                      .join('')
                  : `<div style="padding:12px;border-radius:12px;background:rgba(15,23,42,0.72);border:1px solid rgba(251,146,60,0.4);color:#FDBA74;font-size:0.82rem;">Running in Demo Fallback Mode.</div>`
              }
            </div>
          </div>
        </section>
      </div>
    </div>

    <style>
      @media (max-width: 900px) {
        .dash-grid {
          grid-template-columns: 1fr !important;
        }
      }
    </style>
  `;

  root.querySelectorAll('.dash-add-deal').forEach((btn) => {
    btn.addEventListener('click', () => {
      const deal = localDeals.find((d) => d.session_id === btn.dataset.sid);
      if (!deal || deal.is_expired) return;
      Store.addToCart(
        {
          id: deal.product_id,
          name: deal.product_name,
          category: deal.category,
          image: deal.image,
          list_price: deal.original_price,
        },
        deal.negotiated_price,
        deal.deal_code,
        deal.expires_at
      );
      showToast(`Added ${deal.product_name} at ${formatMoney(deal.negotiated_price)} to Cart`, 'success');
    });
  });

  root.querySelectorAll('.dash-withdraw-offer').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Withdrawing...';
      try {
        await Api.withdrawOffer(btn.dataset.sid);
        showToast('Offer withdrawn.', 'success');
        renderDashboard();
      } catch (err) {
        showToast(err.message || 'Could not withdraw offer', 'error');
        btn.disabled = false;
        btn.textContent = 'Withdraw Offer';
      }
    });
  });

  root.querySelectorAll('.dash-email-alert').forEach((btn) => {
    btn.addEventListener('click', async () => {
      let email = btn.dataset.email || Store.getAuth()?.user?.email || '';
      if (!email) {
        email = window.prompt('Enter buyer email to receive deal expiration alert before expiry:', '') || '';
      }
      email = email.trim();
      if (!email || !email.includes('@')) {
        showToast('Please enter a valid buyer email address.', 'error');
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
        renderDashboard();
      } catch (err) {
        showToast(err.message || 'Could not send expiration alert', 'error');
        btn.disabled = false;
        btn.textContent = 'Email Expiry Alert';
      }
    });
  });
}

renderDashboard();
