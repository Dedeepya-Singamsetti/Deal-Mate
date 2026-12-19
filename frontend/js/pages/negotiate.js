import { Api } from '../api.js';
import { Store } from '../store.js';
import { escapeHtml, fallbackImageSvg, formatExactDateTime, formatMoney, initShell, renderConvergenceChartSvg, showToast, statusBadgeHtml } from '../ui.js';

Store.setRole('buyer');
initShell('negotiate');

const catalogSelect = document.getElementById('neg-catalog-select');
const customQueryInput = document.getElementById('neg-custom-query');
const listPriceInput = document.getElementById('neg-list-price');
const budgetInput = document.getElementById('neg-budget');
const budgetSlider = document.getElementById('neg-budget-slider');
const targetDisplay = document.getElementById('neg-target-display');
const maxBudgetInput = document.getElementById('neg-max-budget');
const buyerEmailInput = document.getElementById('neg-buyer-email');
const autoEmailChk = document.getElementById('neg-auto-email-chk');
const buyerNoteInput = document.getElementById('neg-buyer-note');

const startForm = document.getElementById('neg-start-form');
const startBtn = document.getElementById('neg-start-btn');
const runControls = document.getElementById('neg-run-controls');
const toggleAutoBtn = document.getElementById('neg-toggle-auto-btn');
const jumpEndBtn = document.getElementById('neg-jump-end-btn');
const engineBadge = document.getElementById('neg-engine-badge');

const arenaImg = document.getElementById('arena-product-img');
const arenaName = document.getElementById('arena-product-name');
const arenaSeller = document.getElementById('arena-seller-name');
const arenaStatusPill = document.getElementById('arena-status-pill');
const arenaRoundLabel = document.getElementById('arena-round-label');
const metricOrig = document.getElementById('metric-original');
const metricProp = document.getElementById('metric-proposed');
const metricSeller = document.getElementById('metric-seller');
const metricSavings = document.getElementById('metric-savings');
const buyerKeyTag = document.getElementById('buyer-key-tag');
const sellerKeyTag = document.getElementById('seller-key-tag');
const coachLine = document.getElementById('arena-coach-line');
const chartWrap = document.getElementById('convergence-chart-wrap');
const fairnessPill = document.getElementById('fairness-pill');
const savingsPill = document.getElementById('savings-pill');
const chatStream = document.getElementById('arena-chat-stream');
const modelMeta = document.getElementById('neg-model-meta');

const offerBar = document.getElementById('arena-offer-bar');
const dealExpiryBanner = document.getElementById('deal-expiry-banner');
const withdrawBtn = document.getElementById('neg-withdraw-btn');

const approvalGate = document.getElementById('arena-approval-gate');
const approvalPrice = document.getElementById('approval-price');
const approvalSavingsSub = document.getElementById('approval-savings-sub');
const approvalValidityLine = document.getElementById('approval-validity-line');
const approvalSavingsBadge = document.getElementById('approval-savings-badge');
const buyerApprovalBadge = document.getElementById('buyer-approval-badge');
const sellerApprovalBadge = document.getElementById('seller-approval-badge');
const approveBuyerBtn = document.getElementById('approve-buyer-btn');
const rejectBuyerBtn = document.getElementById('reject-buyer-btn');

const summaryCard = document.getElementById('arena-deal-summary');
const summaryStatusBadge = document.getElementById('summary-status-badge');
const summaryFinal = document.getElementById('summary-final-price');
const summarySavings = document.getElementById('summary-savings-text');
const summaryExpiryText = document.getElementById('summary-expiry-text');
const summaryAddCartBtn = document.getElementById('summary-add-cart-btn');
const summaryEmailInput = document.getElementById('summary-email-input');
const summarySendEmailBtn = document.getElementById('summary-send-email-btn');
const summaryEmailStatus = document.getElementById('summary-email-status');
const withdrawnBanner = document.getElementById('arena-withdrawn-banner');
const rejectedBanner = document.getElementById('arena-rejected-banner');
const rejectedBannerTitle = document.getElementById('rejected-banner-title');
const rejectedBannerDesc = document.getElementById('rejected-banner-desc');

let catalog = [];
let activeSession = null;
let autoRunning = false;
let autoPaused = false;
let selectedTone = 'balanced';
let sellerSyncTimer = null;

// Tone buttons
document.querySelectorAll('.tone-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedTone = btn.dataset.tone;
    document.querySelectorAll('.tone-btn').forEach((b) => {
      b.className = `btn btn-sm ${b.dataset.tone === selectedTone ? 'btn-primary' : 'btn-secondary'} tone-btn`;
    });
  });
});

// Target slider sync
budgetSlider.addEventListener('input', () => {
  budgetInput.value = budgetSlider.value;
  targetDisplay.textContent = formatMoney(budgetSlider.value);
});
budgetInput.addEventListener('input', () => {
  budgetSlider.value = budgetInput.value;
  targetDisplay.textContent = formatMoney(budgetInput.value || 0);
});

async function initPage() {
  const authEmail = Store.getAuth()?.user?.email;
  if (authEmail && buyerEmailInput && !buyerEmailInput.value) {
    buyerEmailInput.value = authEmail;
  }
  try {
    const health = await Api.health();
    const count = health?.groq?.configured_key_count || 0;
    engineBadge.textContent =
      count > 0
        ? 'Smart Engine Live'
        : 'Demo Mode';
    engineBadge.className = `pill ${count > 0 ? 'pill-emerald' : 'pill-orange'}`;
  } catch {
    engineBadge.textContent = 'Backend Offline (Start FastAPI on :8000)';
    engineBadge.className = 'pill pill-orange';
  }

  const data = await Api.getProducts();
  catalog = data.products || [];

  catalogSelect.innerHTML =
    `<option value="">-- Custom product name or URL --</option>` +
    catalog
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${formatMoney(p.list_price)})</option>`
      )
      .join('');

  const qs = new URLSearchParams(window.location.search);
  const paramSession = qs.get('session');
  const paramId = qs.get('id');
  const paramBudget = qs.get('budget');

  if (paramSession) {
    try {
      const sess = await Api.getNegotiation(paramSession);
      activeSession = sess;
      renderSession(sess);
      startSellerSyncPolling();
      return;
    } catch {
      // fall through
    }
  }

  if (paramId) {
    const found = catalog.find((p) => p.id === paramId);
    if (found) {
      selectProductInForm(found, paramBudget ? Number(paramBudget) : null);
      chartWrap.innerHTML = renderConvergenceChartSvg([], found.list_price, null, false);
      const targetAmt = paramBudget ? Number(paramBudget) : Math.round(found.typical_deal_price);
      chatStream.innerHTML = `
        <div style="margin:auto;text-align:center;color:#475569;max-width:400px;">
          <p style="margin:0 0 8px;font-weight:700;color:#0F172A;">Ready to Negotiate ${escapeHtml(found.name)}</p>
          <p style="margin:0;font-size:0.86rem;">Adjust your target offer (${formatMoney(targetAmt)}) or tone on the left, then click <strong>Start Negotiation</strong> to begin.</p>
        </div>
      `;
      return;
    }
  }

  if (catalog.length > 0) {
    selectProductInForm(catalog[0]);
    chartWrap.innerHTML = renderConvergenceChartSvg([], catalog[0].list_price, null, false);
  }
}

function selectProductInForm(p, customBudget = null) {
  catalogSelect.value = p.id;
  customQueryInput.value = '';
  listPriceInput.value = String(p.list_price);
  const target = customBudget || Math.round(p.typical_deal_price);
  budgetSlider.min = String(Math.max(100, Math.round(p.list_price * 0.6)));
  budgetSlider.max = String(p.list_price);
  budgetSlider.step = String(Math.max(50, Math.round(p.list_price * 0.005)));
  budgetSlider.value = String(target);
  budgetInput.value = String(target);
  targetDisplay.textContent = formatMoney(target);
  maxBudgetInput.value = String(Math.min(Math.round(p.list_price * 0.94), Math.round(target * 1.07)));

  arenaImg.src = p.image || fallbackImageSvg(p.name);
  arenaName.textContent = p.name;
  arenaSeller.textContent = p.seller_name;
  metricOrig.textContent = formatMoney(p.list_price);
}

catalogSelect.addEventListener('change', () => {
  const found = catalog.find((p) => p.id === catalogSelect.value);
  if (found) {
    selectProductInForm(found);
    chartWrap.innerHTML = renderConvergenceChartSvg([], found.list_price, null, false);
  }
});

async function launchSession() {
  const productId = catalogSelect.value || null;
  const query = customQueryInput.value.trim() || null;
  const listedPrice = Number(listPriceInput.value);
  const targetBudget = Number(budgetInput.value);
  const maxBudget = Number(maxBudgetInput.value) || null;
  const maxRounds = 10;
  const buyerEmail = buyerEmailInput?.value.trim() || Store.getAuth()?.user?.email || null;
  const expiryReminderEnabled = autoEmailChk ? autoEmailChk.checked : true;
  const buyerNote = buyerNoteInput.value.trim() || null;

  if (!productId && !query) {
    showToast('Select a product or enter a product name/URL', 'error');
    return;
  }

  autoPaused = false;
  autoRunning = false;
  startBtn.disabled = true;
  startBtn.textContent = 'Starting Negotiation...';
  setAgentPills('Speaking', 'Active', 'Ready', 'Standby');

  try {
    const sess = await Api.startNegotiation({
      product_id: productId,
      product_query: query,
      listed_price: listedPrice,
      target_budget: targetBudget,
      max_budget: maxBudget,
      mode: 'autonomous',
      strategy: selectedTone,
      max_rounds: maxRounds,
      buyer_note: buyerNote,
      buyer_email: buyerEmail,
      expiry_reminder_enabled: expiryReminderEnabled,
    });
    activeSession = sess;
    renderSession(sess);
    if (sess.status === 'active') {
      runAutonomousLoop();
    }
  } catch (err) {
    showToast(err.message || 'Could not start negotiation', 'error');
  } finally {
    startBtn.disabled = false;
    startBtn.textContent = 'Start Negotiation →';
  }
}

async function runAutonomousLoop() {
  if (autoRunning) return;
  autoRunning = true;
  runControls.style.display = 'grid';
  updateAutoBtnLabel();

  while (
    activeSession &&
    activeSession.status === 'active' &&
    activeSession.round < activeSession.max_rounds &&
    !autoPaused
  ) {
    setAgentPills('Speaking', 'Evaluating', 'Bridging', 'Monitoring');
    const typingBubble = document.createElement('div');
    typingBubble.style.cssText =
      'align-self:center;padding:8px 14px;border-radius:999px;background:#EFF6FF;border:1px solid #BFDBFE;color:#1D4ED8;font-size:0.78rem;font-weight:700;display:inline-flex;align-items:center;gap:8px;';
    typingBubble.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div><span>Negotiating Round ${activeSession.round + 1}...</span>`;
    chatStream.appendChild(typingBubble);
    chatStream.scrollTop = chatStream.scrollHeight;

    try {
      const updated = await Api.runAutoRound(activeSession.session_id);
      typingBubble.remove();
      activeSession = updated;
      renderSession(updated);
      if (updated.status !== 'active') break;
      await new Promise((r) => setTimeout(r, 180));
    } catch (err) {
      typingBubble.remove();
      showToast(err.message || 'Auto-negotiation interrupted', 'error');
      break;
    }
  }

  autoRunning = false;
  updateAutoBtnLabel();
  if (activeSession?.status === 'pending_approval') {
    setAgentPills('Agreed', 'Agreed', 'Agreed', 'Speaking');
    startSellerSyncPolling();
  }
}

function setAgentPills(b, s, n, m) {
  document.getElementById('agent-status-buyer').textContent = b;
  document.getElementById('agent-status-seller').textContent = s;
  document.getElementById('agent-status-neg').textContent = n;
  document.getElementById('agent-status-med').textContent = m;
}

function updateAutoBtnLabel() {
  toggleAutoBtn.textContent = autoRunning && !autoPaused ? '⏸ Pause' : '▶ Resume';
}

toggleAutoBtn.addEventListener('click', () => {
  if (!activeSession || activeSession.status !== 'active') return;
  if (autoRunning && !autoPaused) {
    autoPaused = true;
    updateAutoBtnLabel();
  } else {
    autoPaused = false;
    runAutonomousLoop();
  }
});

jumpEndBtn.addEventListener('click', async () => {
  if (!activeSession || activeSession.status !== 'active') return;
  autoPaused = true;
  jumpEndBtn.disabled = true;
  jumpEndBtn.textContent = 'Completing...';
  try {
    const done = await Api.runAutoAll(activeSession.session_id);
    activeSession = done;
    renderSession(done);
    startSellerSyncPolling();
  } catch (err) {
    showToast(err.message || 'Could not jump to end', 'error');
  } finally {
    jumpEndBtn.disabled = false;
    jumpEndBtn.textContent = '⏭ Jump End';
  }
});

startForm.addEventListener('submit', (e) => {
  e.preventDefault();
  launchSession();
});

function renderSession(s) {
  const p = s.product;
  arenaImg.src = p.image || fallbackImageSvg(p.name);
  arenaImg.onerror = () => {
    arenaImg.onerror = null;
    arenaImg.src = fallbackImageSvg(p.name);
  };
  arenaName.textContent = p.name;
  arenaSeller.textContent = `${p.seller_name} · ${s.alternative_benefit || 'Free delivery'}`;

  const displayStatus = s.display_status || (s.status === 'withdrawn' ? 'Withdrawn' : s.status === 'accepted' ? 'Accepted' : 'Active');
  arenaStatusPill.textContent = displayStatus;
  arenaRoundLabel.textContent = `Round ${s.round}`;

  metricOrig.textContent = formatMoney(s.original_price);
  metricProp.textContent = s.current_buyer_offer ? formatMoney(s.current_buyer_offer) : '--';
  metricSeller.textContent = formatMoney(
    s.negotiated_price || s.proposed_final_price || s.current_seller_ask
  );
  metricSavings.textContent = `${formatMoney(s.savings_amount)} (${s.savings_pct}%)`;

  buyerKeyTag.textContent = '';
  sellerKeyTag.textContent = '';
  coachLine.textContent = s.coach_note || 'Live negotiation path — watch the gap close until both sides meet.';
  fairnessPill.textContent = `Fairness ${s.fairness_score || 92}%`;
  savingsPill.textContent = `Savings ${s.savings_pct}%`;

  const agreedForChart =
    s.status === 'accepted' || s.status === 'pending_approval'
      ? s.negotiated_price || s.proposed_final_price || s.current_seller_ask
      : null;
  chartWrap.innerHTML = renderConvergenceChartSvg(s.round_history || [], s.original_price, agreedForChart, false);

  chatStream.innerHTML = s.messages
    .map((m) => {
      const isBuyer = m.sender === 'buyer';
      const isMediator = m.sender === 'mediator' || m.sender === 'coach';
      let align = 'flex-start';
      let bg = '#FFFFFF';
      let border = '#FED7AA';
      let titleCol = '#C2410C';

      if (isBuyer) {
        align = 'flex-end';
        bg = '#EFF6FF';
        border = '#BFDBFE';
        titleCol = '#1D4ED8';
      } else if (isMediator) {
        align = 'center';
        bg = '#ECFDF5';
        border = '#A7F3D0';
        titleCol = '#047857';
      }

      return `
        <div style="align-self:${align};max-width:${isMediator ? '96%' : '86%'};padding:11px 14px;border-radius:15px;background:${bg};border:1px solid ${border};animation:slide-up 0.2s ease;">
          <div style="display:flex;justify-content:space-between;gap:12px;font-size:0.74rem;font-weight:700;color:${titleCol};margin-bottom:3px;flex-wrap:wrap;">
            <span>${escapeHtml(m.sender_label)}${m.round ? ` · Round ${m.round}` : ''}</span>
            <span class="font-mono-tabular">${escapeHtml(m.tag || '')}</span>
          </div>
          <div style="font-size:0.88rem;color:#0F172A;line-height:1.45;">${escapeHtml(m.text)}</div>
        </div>
      `;
    })
    .join('');
  chatStream.scrollTop = chatStream.scrollHeight;

  modelMeta.textContent = 'Live Buyer & Seller Exchange';

  runControls.style.display = s.status === 'active' ? 'grid' : 'none';
  offerBar.style.display = 'flex';
  const canWithdraw = s.status === 'active' || (s.status === 'pending_approval' && s.seller_approval !== 'approved');
  withdrawBtn.style.display = canWithdraw ? 'inline-flex' : 'none';

  if (displayStatus === 'Withdrawn') {
    dealExpiryBanner.innerHTML = `${statusBadgeHtml('Withdrawn')} <span style="margin-left:8px;">This offer was withdrawn by the buyer.</span>`;
  } else if (displayStatus === 'Expired' || s.is_expired) {
    dealExpiryBanner.innerHTML = `${statusBadgeHtml('Expired')} <span style="margin-left:8px;">48-hour deal window expired on <strong class="font-mono-tabular">${escapeHtml(formatExactDateTime(s.expires_at))}</strong>.</span>`;
  } else if (s.expires_at) {
    dealExpiryBanner.innerHTML = `${statusBadgeHtml(displayStatus)} <span style="margin-left:8px;">Valid <strong>48 hrs</strong> from Seller acceptance (${escapeHtml(formatExactDateTime(s.seller_accepted_at))}) · Exact Expiry: <strong class="font-mono-tabular">${escapeHtml(formatExactDateTime(s.expires_at))}</strong></span>`;
  } else {
    dealExpiryBanner.innerHTML = `${statusBadgeHtml(displayStatus)} <span style="margin-left:8px;">Each accepted deal is valid for <strong>48 hours</strong> before checkout (starts when Seller accepts).</span>`;
  }

  approvalGate.style.display = s.status === 'pending_approval' && !s.is_expired ? 'block' : 'none';
  summaryCard.style.display = s.status === 'accepted' && !s.is_expired ? 'block' : 'none';
  withdrawnBanner.style.display = s.status === 'withdrawn' || displayStatus === 'Withdrawn' ? 'block' : 'none';
  rejectedBanner.style.display = (s.status === 'rejected' || s.is_expired) && displayStatus !== 'Withdrawn' ? 'block' : 'none';

  if (s.status === 'pending_approval' && !s.is_expired) {
    const finalP = s.proposed_final_price || s.current_seller_ask;
    approvalPrice.textContent = formatMoney(finalP);
    approvalSavingsSub.textContent = `Includes ${s.alternative_benefit || 'Free delivery'} · Completed in ${s.round} rounds.`;
    if (approvalValidityLine) {
      approvalValidityLine.textContent = 'Valid for 48 hours before checkout once the Seller accepts this deal.';
    }
    approvalSavingsBadge.textContent = `-${formatMoney(s.savings_amount)} (${s.savings_pct}%)`;

    buyerApprovalBadge.textContent =
      s.buyer_approval === 'approved'
        ? 'Approved by Buyer'
        : s.buyer_approval === 'rejected'
          ? 'Declined'
          : 'Awaiting Your Response';
    buyerApprovalBadge.className = `pill ${s.buyer_approval === 'approved' ? 'pill-emerald' : 'pill-orange'}`;

    sellerApprovalBadge.textContent =
      s.seller_approval === 'approved'
        ? 'Approved by Seller'
        : s.buyer_approval === 'approved'
          ? 'Waiting for Seller in Seller Portal'
          : 'Sent After Buyer Approves';
    sellerApprovalBadge.className = `pill ${s.seller_approval === 'approved' ? 'pill-emerald' : 'pill-blue'}`;

    approveBuyerBtn.disabled = s.buyer_approval === 'approved';
  }

  if (s.status === 'accepted' && !s.is_expired) {
    setAgentPills('Confirmed', 'Confirmed', 'Closed', 'Verified');
    if (summaryStatusBadge) summaryStatusBadge.innerHTML = statusBadgeHtml(displayStatus);
    summaryFinal.textContent = formatMoney(s.negotiated_price);
    summarySavings.textContent = `Voucher ${s.deal_code} · Both Buyer & Seller approved · Saved ${formatMoney(s.savings_amount)} (${s.savings_pct}% off ${formatMoney(s.original_price)})`;
    if (summaryExpiryText) {
      summaryExpiryText.innerHTML = `Valid for 48 hours from Seller acceptance (${escapeHtml(formatExactDateTime(s.seller_accepted_at))}) · Exact Expiration: <strong class="font-mono-tabular">${escapeHtml(formatExactDateTime(s.expires_at))}</strong>`;
    }
    if (summaryEmailInput) {
      summaryEmailInput.value = s.buyer_email || buyerEmailInput?.value.trim() || Store.getAuth()?.user?.email || '';
    }
    if (summaryEmailStatus) {
      if (s.expiry_reminder_sent_at) {
        summaryEmailStatus.textContent = `Expiry reminder sent to ${s.buyer_email || 'buyer'} at ${formatExactDateTime(s.expiry_reminder_sent_at)}.`;
      } else if (s.expiry_reminder_enabled && s.buyer_email) {
        summaryEmailStatus.textContent = `Auto-reminder scheduled for ${s.buyer_email} before deal expires (or send now).`;
      } else {
        summaryEmailStatus.textContent = 'Enter your email to get alerted before this 48-hour deal expires.';
      }
    }
    Store.saveNegotiatedDeal({
      session_id: s.session_id,
      product_id: p.id,
      product_name: p.name,
      original_price: s.original_price,
      negotiated_price: s.negotiated_price,
      savings_amount: s.savings_amount,
      deal_code: s.deal_code,
      image: p.image,
      category: p.category,
      seller_accepted_at: s.seller_accepted_at || null,
      expires_at: s.expires_at || null,
      display_status: displayStatus,
    });
  } else if (s.is_expired) {
    if (rejectedBannerTitle) rejectedBannerTitle.textContent = 'Deal Expired (48-Hour Checkout Window Ended)';
    if (rejectedBannerDesc) {
      rejectedBannerDesc.textContent = `This deal expired on ${formatExactDateTime(s.expires_at)}. Start a new negotiation for a fresh offer.`;
    }
  } else if (s.status === 'rejected') {
    if (rejectedBannerTitle) rejectedBannerTitle.textContent = 'Offer Declined';
    if (rejectedBannerDesc) rejectedBannerDesc.textContent = 'Adjust your target offer and run a fresh negotiation anytime.';
  }
}

// Poll backend every 3s while waiting for Seller Portal approval so Buyer view updates live!
function startSellerSyncPolling() {
  if (sellerSyncTimer) clearInterval(sellerSyncTimer);
  sellerSyncTimer = setInterval(async () => {
    if (!activeSession || activeSession.status !== 'pending_approval') {
      clearInterval(sellerSyncTimer);
      return;
    }
    try {
      const fresh = await Api.getNegotiation(activeSession.session_id);
      if (fresh.status !== activeSession.status || fresh.seller_approval !== activeSession.seller_approval) {
        activeSession = fresh;
        renderSession(fresh);
        if (fresh.status === 'accepted') {
          showToast(`Seller approved! Voucher ${fresh.deal_code} unlocked for 48 hours.`, 'success');
        }
      }
    } catch {
      // ignore transient errors
    }
  }, 3000);
}

withdrawBtn.addEventListener('click', async () => {
  if (!activeSession) return;
  autoPaused = true;
  withdrawBtn.disabled = true;
  withdrawBtn.textContent = 'Withdrawing...';
  try {
    const updated = await Api.withdrawOffer(activeSession.session_id);
    activeSession = updated;
    renderSession(updated);
    showToast('Offer withdrawn.', 'success');
  } catch (err) {
    showToast(err.message || 'Could not withdraw offer', 'error');
  } finally {
    withdrawBtn.disabled = false;
    withdrawBtn.textContent = 'Withdraw Offer';
  }
});

approveBuyerBtn.addEventListener('click', async () => {
  if (!activeSession) return;
  try {
    const updated = await Api.approveNegotiation(activeSession.session_id, 'buyer', true);
    activeSession = updated;
    renderSession(updated);
    showToast('Buyer approved! Now review & approve in the Seller Portal.', 'success');
    startSellerSyncPolling();
  } catch (err) {
    showToast(err.message || 'Could not record Buyer approval', 'error');
  }
});

rejectBuyerBtn.addEventListener('click', async () => {
  if (!activeSession) return;
  try {
    const updated = await Api.approveNegotiation(activeSession.session_id, 'buyer', false);
    activeSession = updated;
    renderSession(updated);
  } catch (err) {
    showToast(err.message || 'Could not decline', 'error');
  }
});

document.getElementById('restart-after-reject-btn')?.addEventListener('click', launchSession);
document.getElementById('restart-after-withdraw-btn')?.addEventListener('click', launchSession);

summaryAddCartBtn.addEventListener('click', () => {
  if (!activeSession) return;
  if (activeSession.is_expired || activeSession.display_status === 'Expired') {
    showToast('This 48-hour deal has expired. Please start a new negotiation.', 'error');
    return;
  }
  const p = activeSession.product;
  Store.addToCart(
    {
      id: p.id,
      name: p.name,
      category: p.category,
      image: p.image,
      list_price: activeSession.original_price,
    },
    activeSession.negotiated_price,
    activeSession.deal_code,
    activeSession.expires_at
  );
  showToast(`Added ${p.name} at ${formatMoney(activeSession.negotiated_price)} to Cart!`, 'success');
});

summarySendEmailBtn?.addEventListener('click', async () => {
  if (!activeSession) return;
  const emailVal = summaryEmailInput?.value.trim() || activeSession.buyer_email || Store.getAuth()?.user?.email || '';
  if (!emailVal || !emailVal.includes('@')) {
    showToast('Please enter a valid buyer email address.', 'error');
    summaryEmailInput?.focus();
    return;
  }
  summarySendEmailBtn.disabled = true;
  summarySendEmailBtn.textContent = 'Sending...';
  try {
    const resp = await Api.sendExpiryEmail(activeSession.session_id, emailVal, true, true);
    if (resp.session) {
      activeSession = resp.session;
      renderSession(resp.session);
    }
    if (resp.email_result?.sent) {
      showToast(`Expiration alert email sent to ${emailVal}!`, 'success');
    } else {
      showToast(resp.email_result?.error || 'Saved email, but Resend rejected delivery.', 'error');
    }
  } catch (err) {
    showToast(err.message || 'Could not send expiration alert email', 'error');
  } finally {
    summarySendEmailBtn.disabled = false;
    summarySendEmailBtn.textContent = 'Send Expiry Alert Email';
  }
});

initPage();
