import { Api } from '../api.js';
import { createProductCard, escapeHtml, formatMoney, initShell } from '../ui.js';

initShell('explore');

const searchInput = document.getElementById('filter-search');
const catSelect = document.getElementById('filter-category');
const priceRange = document.getElementById('filter-price');
const priceVal = document.getElementById('filter-price-val');
const sortSelect = document.getElementById('filter-sort');
const chipsWrap = document.getElementById('category-chips');
const grid = document.getElementById('explore-grid');
const countEl = document.getElementById('explore-count');

let activeCategory = 'All';
let categoriesLoaded = false;

async function fetchAndRender() {
  grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:48px;color:#64748B;">Searching deals...</div>';

  const data = await Api.getProducts({
    q: searchInput.value.trim(),
    category: activeCategory,
    max_price: Number(priceRange.value),
    sort: sortSelect.value,
  });

  if (!categoriesLoaded && data.categories) {
    categoriesLoaded = true;
    const cats = ['All', ...data.categories];
    catSelect.innerHTML = cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    renderChips(cats);
  }

  const items = data.products || [];
  countEl.textContent = `${items.length} ${items.length === 1 ? 'product' : 'products'} available`;
  grid.innerHTML = '';

  if (items.length === 0) {
    grid.innerHTML = `
      <div class="dm-card" style="grid-column:1/-1;padding:48px;text-align:center;">
        <h3 style="margin-bottom:8px;">No matching deals found</h3>
        <p style="color:#64748B;margin:0 0 18px;">Try raising your max price filter or clearing your search query.</p>
        <button type="button" id="reset-filters-btn" class="btn btn-primary">Reset Filters</button>
      </div>
    `;
    document.getElementById('reset-filters-btn').addEventListener('click', () => {
      searchInput.value = '';
      activeCategory = 'All';
      catSelect.value = 'All';
      priceRange.value = '200000';
      priceVal.textContent = formatMoney(200000);
      sortSelect.value = 'popularity';
      renderChips(Array.from(catSelect.options).map((o) => o.value));
      fetchAndRender();
    });
    return;
  }

  items.forEach((p) => grid.appendChild(createProductCard(p)));
}

function renderChips(cats) {
  chipsWrap.innerHTML = cats
    .map(
      (c) => `
      <button type="button" class="btn btn-sm ${c === activeCategory ? 'btn-primary' : 'btn-secondary'}" data-cat="${escapeHtml(c)}">
        ${escapeHtml(c)}
      </button>
    `
    )
    .join('');

  chipsWrap.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.cat;
      catSelect.value = activeCategory;
      renderChips(cats);
      fetchAndRender();
    });
  });
}

let debounceTimer = null;
searchInput.addEventListener('input', () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(fetchAndRender, 220);
});

catSelect.addEventListener('change', () => {
  activeCategory = catSelect.value;
  renderChips(Array.from(catSelect.options).map((o) => o.value));
  fetchAndRender();
});

priceRange.addEventListener('input', () => {
  priceVal.textContent = formatMoney(priceRange.value);
});
priceRange.addEventListener('change', fetchAndRender);
sortSelect.addEventListener('change', fetchAndRender);

fetchAndRender();
