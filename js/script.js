const SUPABASE_URL = 'https://' + 'zjpxcnzdbvuhuachbtfq' + '.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpqcHhjbnpkYnZ1aHVhY2hidGZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3MDcwMjgsImV4cCI6MjExMzI4MzAyOH0.Qw0P9_4VmRYAYtzHavtSU3OK2Nt19ivKgpWCOfPDc_U';

let currentItems = [];
let onlyZero = false;
let currentSort = { key: 'sort_stock', asc: true };

const headers = {
  'apikey': SUPABASE_ANON_KEY
};

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const NO_IMG_PLACEHOLDER = `
  <div class="dec-hero-placeholder">
    <svg xmlns="http://w3.org" width="34" height="34" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
      <path stroke-linecap="round" stroke-linejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
    </svg>
    <span>No Image</span>
  </div>
`;

function handleImgError(imgEl) {
  if (!imgEl || !imgEl.parentElement) return;
  imgEl.insertAdjacentHTML('afterend', NO_IMG_PLACEHOLDER);
  imgEl.remove();
}

function checkBlankImg(imgEl) {
  // Catches 1x1 or tiny blank white placeholder images returned by Decathlon's CDN
  if (imgEl.naturalWidth <= 10 || imgEl.naturalHeight <= 10) {
    handleImgError(imgEl);
  }
}

// Consistent modern color coordination per department
const DEPT_PALETTES = [
  { bg: '#eef2ff', text: '#3643ba' }, // Decathlon Indigo/Cobalt
  { bg: '#ecfdf5', text: '#047857' }, // Emerald Green
  { bg: '#f0f9ff', text: '#0369a1' }, // Sky Blue
  { bg: '#fffbeb', text: '#b45309' }, // Warm Amber
  { bg: '#fdf2f8', text: '#be185d' }, // Berry Rose
  { bg: '#f5f3ff', text: '#6d28d9' }, // Electric Violet
  { bg: '#f0fdfa', text: '#0f766e' }  // Deep Teal
];

function getDeptStyle(dept) {
  const str = String(dept || 'Other');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const palette = DEPT_PALETTES[Math.abs(hash) % DEPT_PALETTES.length];
  return `background-color:${palette.bg}; color:${palette.text};`;
}

function openImgModal(src, code, product, crumbs) {
  if (!src) return;
  document.getElementById('modalImg').src = src;
  document.getElementById('modalTitle').textContent = `${code} — ${product}`;
  document.getElementById('modalCrumbs').textContent = crumbs;
  new bootstrap.Modal(document.getElementById('imgModal')).show();
}

async function sbFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.status === 204 || options.method === 'DELETE') return null;
  return res.json();
}

// Automatically fetches all pages in batches of 1,000 so large trucks never get cut off
async function sbFetchAll(basePath) {
  const pageSize = 1000;
  let allRows = [];
  let offset = 0;

  while (true) {
    const separator = basePath.includes('?') ? '&' : '?';
    const batch = await sbFetch(`${basePath}${separator}limit=${pageSize}&offset=${offset}`);
    allRows = allRows.concat(batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return allRows;
}

async function deleteSelectedTruck() {
  const truck = document.getElementById('truckSelect').value;
  if (!truck) return alert('No truck selected.');
  if (!confirm(`Delete all items for Truck ${truck}?`)) return;
  try {
    await sbFetch(`truck_items?truck_number=eq.${encodeURIComponent(truck)}`, { method: 'DELETE' });
    await loadTrucks();
  } catch (err) {
    alert('Failed to delete truck — check Supabase DELETE permissions.');
    console.error(err);
  }
}

async function clearAllDatabase() {
  if (!confirm('Are you sure you want to delete ALL trucks and items from the database?')) return;
  try {
    await sbFetch('truck_items?id=gt.0', { method: 'DELETE' });
    await loadTrucks();
  } catch (err) {
    alert('Failed to clear database — check Supabase DELETE permissions.');
    console.error(err);
  }
}

async function loadTrucks() {
  const summaryEl = document.getElementById('summary');
  const truckSel = document.getElementById('truckSelect');
  try {
    const rows = await sbFetchAll('truck_items?select=truck_number,created_at&order=created_at.desc');
    const seen = new Map();
    for (const r of rows) {
      if (!seen.has(r.truck_number)) seen.set(r.truck_number, r.created_at);
    }

    if (seen.size === 0) {
      truckSel.innerHTML = '<option value="">No trucks uploaded yet</option>';
      document.getElementById('deptSelect').innerHTML = '<option value="">All Departments</option>';
      document.getElementById('famFilter').innerHTML = '<option value="">All Families</option>';
      document.getElementById('btnZero').textContent = '0 Stock Only (0)';
      document.getElementById('kpiTotal').textContent = '0';
      document.getElementById('kpiZero').textContent = '0';
      document.getElementById('kpiExpected').textContent = '0';
      summaryEl.textContent = 'Database is empty. Run your Tampermonkey scraper to add trucks.';
      document.getElementById('tb').innerHTML = '<div class="col-12 text-center py-5 text-muted">No trucks found.</div>';
      return;
    }

    const prevTruck = truckSel.value;
    truckSel.innerHTML = Array.from(seen.entries()).map(([num, dt]) => {
      const dateStr = new Date(dt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      return `<option value="${esc(num)}">Truck ${esc(num)} (${dateStr})</option>`;
    }).join('');

    if (prevTruck && seen.has(prevTruck)) truckSel.value = prevTruck;
    await onTruckChange();
  } catch (err) {
    console.error(err);
    summaryEl.textContent = 'Connection error — check your SUPABASE_ANON_KEY.';
  }
}

async function onTruckChange() {
  const truck = document.getElementById('truckSelect').value;
  if (!truck) return;
  document.getElementById('tb').innerHTML = '<div class="col-12 text-center py-5 text-muted">Loading truck items...</div>';

  currentItems = await sbFetchAll(`truck_items?truck_number=eq.${encodeURIComponent(truck)}&order=sort_stock.asc`);

  const depts = [...new Set(currentItems.map(i => i.department).filter(Boolean))].sort();
  const deptSel = document.getElementById('deptSelect');
  deptSel.innerHTML = `<option value="">All Departments (${depts.length})</option>` +
    depts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');

  onDeptChange();
}

function onDeptChange() {
  const dept = document.getElementById('deptSelect').value;
  const scoped = dept ? currentItems.filter(i => i.department === dept) : currentItems;

  const families = [...new Set(scoped.map(i => i.family).filter(Boolean))].sort();
  const famSel = document.getElementById('famFilter');
  famSel.innerHTML = `<option value="">All Families (${families.length})</option>` +
    families.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('');

  applyFilters();
}

function toggleZero() {
  onlyZero = !onlyZero;
  const btn = document.getElementById('btnZero');
  btn.classList.toggle('btn-danger', onlyZero);
  btn.classList.toggle('btn-outline-danger', !onlyZero);
  applyFilters();
}

function sortBy(key, asc, btnEl) {
  currentSort = { key, asc };
  document.querySelectorAll('.btn-sort').forEach(b => b.classList.remove('active-sort'));
  if (btnEl) btnEl.classList.add('active-sort');
  applyFilters();
}

function applyFilters() {
  const truck = document.getElementById('truckSelect').value;
  const dept = document.getElementById('deptSelect').value;
  const q = document.getElementById('q').value.toLowerCase().trim();
  const fam = document.getElementById('famFilter').value;
  const minP = parseFloat(document.getElementById('minP').value);
  const maxP = parseFloat(document.getElementById('maxP').value);

  const deptScoped = dept ? currentItems.filter(i => i.department === dept) : currentItems;
  const totalZeroInScope = deptScoped.filter(i => i.is_zero_stock).length;
  document.getElementById('btnZero').textContent = `0 Stock Only (${totalZeroInScope})`;

  const filtered = deptScoped.filter(r => {
    const p = Number(r.price_num) || 0;
    const okTxt = !q || `${r.code} ${r.product} ${r.family} ${r.sub_family}`.toLowerCase().includes(q);
    const okFam = !fam || r.family === fam;
    const okZero = !onlyZero || r.is_zero_stock;
    const okMin = isNaN(minP) || p >= minP;
    const okMax = isNaN(maxP) || p <= maxP;
    return okTxt && okFam && okZero && okMin && okMax;
  });

  filtered.sort((a, b) => {
    const av = Number(a[currentSort.key]) || 0;
    const bv = Number(b[currentSort.key]) || 0;
    return currentSort.asc ? av - bv : bv - av;
  });

  const zeroFiltered = filtered.filter(r => r.is_zero_stock).length;
  const expectedFiltered = filtered.reduce((sum, r) => sum + (Number(r.expected) || 0), 0);

  document.getElementById('kpiTotal').textContent = filtered.length;
  document.getElementById('kpiZero').textContent = zeroFiltered;
  document.getElementById('kpiExpected').textContent = expectedFiltered;
  document.getElementById('summary').textContent =
    `Truck ${truck} • Showing ${filtered.length} of ${deptScoped.length} items`;

  const tb = document.getElementById('tb');
  if (filtered.length === 0) {
    tb.innerHTML = '<div class="col-12 text-center py-5 text-muted">No items match your current filters.</div>';
    return;
  }

  tb.innerHTML = filtered.map(r => {
    const cardClass = r.is_zero_stock ? 'dec-card dec-card-zero' : 'dec-card';
    const deptStyle = getDeptStyle(r.department);
    const crumbs = [r.universe, r.sport, r.family, r.sub_family].filter(Boolean).map(esc).join(' › ');

    const imgUrl = r.img ? String(r.img).trim() : '';
    const imgHtml = imgUrl
      ? `<img src="${esc(imgUrl)}" alt="${esc(r.product)}" loading="lazy" class="dec-hero-img" onload="checkBlankImg(this)" onerror="handleImgError(this)" onclick="openImgModal('${esc(imgUrl)}', '${esc(r.code)}', '${esc(r.product)}', '${crumbs}')">`
      : NO_IMG_PLACEHOLDER;

    const cubePillClass = r.is_zero_stock ? 'dec-pill dec-pill-zero' : 'dec-pill dec-pill-ok';
    const cubeDot = r.is_zero_stock ? '<span class="dec-zero-dot"></span>' : '';

    return `
      <div class="col-12 col-md-6 col-lg-4">
        <div class="${cardClass}">
          <div class="dec-hero-box">
            <span class="dec-dept-badge" style="${deptStyle}">${esc(r.department)}</span>
            <span class="dec-code-tag">#${esc(r.code)}</span>
            ${imgHtml}
          </div>

          <div class="dec-body">
            <div class="dec-title">${esc(r.product)}</div>

            <div class="dec-footer">
              <div class="dec-price">${esc(r.price)}</div>
              <div class="dec-stock-stack">
                <span class="dec-pill dec-pill-truck">
                  🚚 In Truck: <strong>${r.expected ?? 0}</strong>
                </span>
                <span class="${cubePillClass}">
                  ${cubeDot}CubeInStore: <strong>${esc(r.stock)}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

loadTrucks();
