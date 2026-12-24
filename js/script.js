const SUPABASE_URL = 'https://' + 'zjpxcnzdbvuhuachbtfq' + '.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpqcHhjbnpkYnZ1aHVhY2hidGZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3MDcwMjgsImV4cCI6MjExMzI4MzAyOH0.Qw0P9_4VmRYAYtzHavtSU3OK2Nt19ivKgpWCOfPDc_U';

// Ensure Flatpickr CSS & JS load cleanly even if CDN link in HTML was shortened
(function ensureFlatpickrLoaded() {
  if (!document.querySelector('link[href*="flatpickr"]')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://' + 'cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.css';
    document.head.appendChild(css);
  }
  if (typeof flatpickr === 'undefined' && !document.querySelector('script[src*="flatpickr.min.js"]')) {
    const s = document.createElement('script');
    s.src = 'https://' + 'cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.js';
    s.onload = () => initSalesDatePickers();
    document.head.appendChild(s);
  }
})();

let currentItems = [];
let onlyZero = false;
let currentSort = { key: 'sort_stock', asc: true };
let activeView = 'truck';

let allForecasts = [];
let onlyUrgent = false;
let salesSort = { key: 'daysLeft', asc: true };
let deptChartInstance = null;
let healthChartInstance = null;
let topProdChartInstance = null;
let itemHistoryChartInstance = null;

let truckDateSet = new Set();
let fromPicker = null;
let toPicker = null;

let adminToken = localStorage.getItem('rfid_admin_token') || '';

function getAuthHeaders(extra = {}) {
  const h = { 'apikey': SUPABASE_ANON_KEY, ...extra };
  if (adminToken) h['Authorization'] = `Bearer ${adminToken}`;
  return h;
}

function updateAdminUI() {
  const isAdmin = Boolean(adminToken);
  document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('d-none', !isAdmin));
  const authBtn = document.getElementById('btnAdminAuth');
  if (authBtn) {
    authBtn.textContent = isAdmin ? 'Logout' : 'Admin';
    authBtn.classList.toggle('btn-warning', isAdmin);
    authBtn.classList.toggle('text-dark', isAdmin);
    authBtn.classList.toggle('btn-outline-light', !isAdmin);
  }
}

function handleAdminAuthClick() {
  if (adminToken) {
    if (confirm('Sign out of Admin mode?')) {
      adminToken = '';
      localStorage.removeItem('rfid_admin_token');
      updateAdminUI();
    }
  } else {
    document.getElementById('adminLoginErr').classList.add('d-none');
    new bootstrap.Modal(document.getElementById('adminLoginModal')).show();
  }
}

async function submitAdminLogin(e) {
  e.preventDefault();
  const email = document.getElementById('adminEmail').value.trim();
  const password = document.getElementById('adminPass').value;
  const errEl = document.getElementById('adminLoginErr');
  errEl.classList.add('d-none');

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) throw new Error(data.error_description || data.msg || 'Invalid credentials');

    adminToken = data.access_token;
    localStorage.setItem('rfid_admin_token', adminToken);
    bootstrap.Modal.getInstance(document.getElementById('adminLoginModal'))?.hide();
    updateAdminUI();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('d-none');
  }
}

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
  if (imgEl.naturalWidth <= 10 || imgEl.naturalHeight <= 10) {
    handleImgError(imgEl);
  }
}

const DEPT_PALETTES = [
  { bg: '#eef2ff', text: '#2B3EB4' },
  { bg: '#ecfdf5', text: '#047857' },
  { bg: '#f0f9ff', text: '#0369a1' },
  { bg: '#fffbeb', text: '#b45309' },
  { bg: '#fdf2f8', text: '#be185d' },
  { bg: '#f5f3ff', text: '#6d28d9' },
  { bg: '#f0fdfa', text: '#0f766e' }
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

function openImgModal(src, code, product, crumbs, event) {
  if (event) event.stopPropagation();
  if (!src) return;
  document.getElementById('modalImg').src = src;
  document.getElementById('modalTitle').textContent = `${code} — ${product}`;
  document.getElementById('modalCrumbs').textContent = crumbs;
  new bootstrap.Modal(document.getElementById('imgModal')).show();
}

async function switchView(view, btnEl) {
  activeView = view;
  document.querySelectorAll('#viewTabs .nav-link').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');

  const truckSections = document.querySelectorAll(
    'section[aria-label="Stock Overview"], section[aria-label="Filters and Sorting"], section[aria-label="Product Results"]'
  );
  const salesSec = document.getElementById('salesSection');
  const analyticsSec = document.getElementById('analyticsSection');

  truckSections.forEach(s => s.classList.toggle('d-none', view !== 'truck'));
  salesSec.classList.toggle('d-none', view !== 'sales');
  analyticsSec.classList.toggle('d-none', view !== 'analytics');

  if (view === 'sales') {
    await loadSalesForecast();
  } else if (view === 'analytics') {
    if (allForecasts.length === 0) await loadSalesForecast();
    populateAnalyticsDepts();
    renderAnalyticsTab();
  }
}

async function sbFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: getAuthHeaders(options.headers || {})
  });
  if (res.status === 401 && adminToken) {
    adminToken = '';
    localStorage.removeItem('rfid_admin_token');
    updateAdminUI();
    throw new Error('Admin session expired — please sign in again.');
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.status === 204 || options.method === 'DELETE' || options.method === 'PATCH') return null;
  return res.json();
}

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
  if (!adminToken) return alert('Admin login required.');
  const truck = document.getElementById('truckSelect').value;
  if (!truck) return alert('No truck selected.');
  if (!confirm(`Delete all items for Truck ${truck}?`)) return;
  try {
    await sbFetch(`truck_items?truck_number=eq.${encodeURIComponent(truck)}`, { method: 'DELETE' });
    await loadTrucks();
    if (activeView === 'sales' || activeView === 'analytics') await loadSalesForecast();
  } catch (err) {
    alert(err.message || 'Failed to delete truck — check Admin permissions.');
    console.error(err);
  }
}

async function deleteSelectedDepartment() {
  if (!adminToken) return alert('Admin login required.');
  const truck = document.getElementById('truckSelect').value;
  const dept = document.getElementById('deptSelect').value;
  if (!truck) return alert('No truck selected.');
  if (!dept) return alert('Select a specific department from the dropdown first.');
  if (!confirm(`Delete all "${dept}" items from Truck ${truck}?`)) return;

  try {
    await sbFetch(
      `truck_items?truck_number=eq.${encodeURIComponent(truck)}&department=eq.${encodeURIComponent(dept)}`,
      { method: 'DELETE' }
    );
    await onTruckChange();
    if (activeView === 'sales' || activeView === 'analytics') await loadSalesForecast();
  } catch (err) {
    alert(err.message || 'Failed to delete department — check Admin permissions.');
    console.error(err);
  }
}

async function clearAllDatabase() {
  if (!adminToken) return alert('Admin login required.');
  if (!confirm('Are you sure you want to delete ALL trucks and items from the database?')) return;
  try {
    await sbFetch('truck_items?id=gt.0', { method: 'DELETE' });
    await loadTrucks();
    if (activeView === 'sales' || activeView === 'analytics') await loadSalesForecast();
  } catch (err) {
    alert(err.message || 'Failed to clear database — check Admin permissions.');
    console.error(err);
  }
}

async function clearForecastData() {
  if (!adminToken) return alert('Admin login required.');
  if (!confirm('Clear all historical forecast data? (Your current active trucks in the Truck Finder tab will remain untouched.)')) return;
  try {
    await sbFetch('truck_items?is_archived=eq.true', { method: 'DELETE' });
    await sbFetch('truck_items?is_archived=eq.false', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
      body: JSON.stringify({ exclude_from_forecast: true })
    });
    await loadSalesForecast();
  } catch (err) {
    alert(err.message || 'Failed to clear forecast data — check Admin permissions.');
    console.error(err);
  }
}

async function loadTrucks() {
  const summaryEl = document.getElementById('summary');
  const truckSel = document.getElementById('truckSelect');
  try {
    const rows = await sbFetchAll('truck_items?select=truck_number,created_at&is_archived=eq.false&order=created_at.desc,id.desc');
    const seen = new Map();
    for (const r of rows) {
      if (!seen.has(r.truck_number)) seen.set(r.truck_number, r.created_at);
    }

    // Auto-archive anything older than the 10 most recent trucks
    const allTruckNums = Array.from(seen.keys());
    if (allTruckNums.length > 10) {
      const toArchive = allTruckNums.slice(10);
      await sbFetch(`truck_items?truck_number=in.(${toArchive.map(encodeURIComponent).join(',')})`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
        body: JSON.stringify({ is_archived: true })
      });
      toArchive.forEach(num => seen.delete(num));
    }

    if (seen.size === 0) {
      truckSel.innerHTML = '<option value="">No active trucks (max 10)</option>';
      document.getElementById('deptSelect').innerHTML = '<option value="">All Departments</option>';
      document.getElementById('famFilter').innerHTML = '<option value="">All Families</option>';
      document.getElementById('btnZero').textContent = '0 Stock Only (0)';
      document.getElementById('kpiTotal').textContent = '0';
      document.getElementById('kpiZero').textContent = '0';
      document.getElementById('kpiExpected').textContent = '0';
      summaryEl.textContent = 'No active trucks. Run your scraper to add trucks.';
      document.getElementById('tb').innerHTML = '<div class="col-12 text-center py-5 text-muted">No active trucks found.</div>';
      return;
    }

    const prevTruck = truckSel.value;
    truckSel.innerHTML = Array.from(seen.entries()).map(([num, dt]) => {
      const dateStr = new Date(dt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      return `<option value="${esc(num)}">Truck ${esc(num)} (${dateStr})</option>`;
    }).join('');

    if (prevTruck && seen.has(prevTruck)) truckSel.value = prevTruck;
    await onTruckChange();
    if (activeView === 'sales' || activeView === 'analytics') await loadSalesForecast();
  } catch (err) {
    console.error(err);
    summaryEl.textContent = 'Connection error — check Supabase permissions.';
  }
}

async function onTruckChange() {
  const truck = document.getElementById('truckSelect').value;
  if (!truck) return;
  document.getElementById('tb').innerHTML = '<div class="col-12 text-center py-5 text-muted">Loading truck items...</div>';

  const rawItems = await sbFetchAll(
    `truck_items?truck_number=eq.${encodeURIComponent(truck)}&order=snapshot_date.desc,created_at.desc,id.desc`
  );

  // Keep only the most recent scrape snapshot per department + product code
  const latestByKey = new Map();
  for (const item of rawItems) {
    const key = `${item.department}__${item.code}`;
    if (!latestByKey.has(key)) {
      latestByKey.set(key, item);
    }
  }
  currentItems = Array.from(latestByKey.values()).sort(
    (a, b) => (Number(a.sort_stock) || 0) - (Number(b.sort_stock) || 0)
  );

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
  document.querySelectorAll('.btn-sort:not(.btn-sales-sort)').forEach(b => b.classList.remove('active-sort'));
  if (btnEl) btnEl.classList.add('active-sort');
  applyFilters();
}

function resetTruckFilters() {
  document.getElementById('deptSelect').value = '';
  document.getElementById('q').value = '';
  document.getElementById('minP').value = '';
  document.getElementById('maxP').value = '';
  onlyZero = false;
  const zeroBtn = document.getElementById('btnZero');
  if (zeroBtn) {
    zeroBtn.classList.remove('btn-danger');
    zeroBtn.classList.add('btn-outline-danger');
  }
  onDeptChange();
}

function applyFilters() {
  const truck = document.getElementById('truckSelect').value;
  const dept = document.getElementById('deptSelect').value;
  const q = document.getElementById('q').value.toLowerCase().trim();
  const fam = document.getElementById('famFilter').value;
  const minP = parseFloat(document.getElementById('minP').value);
  const maxP = parseFloat(document.getElementById('maxP').value);

  const activeTruckFilters = [dept, fam, onlyZero, !isNaN(minP), !isNaN(maxP)].filter(Boolean).length;
  const truckFilterBtn = document.getElementById('btnToggleTruckFilters');
  if (truckFilterBtn) {
    truckFilterBtn.textContent = activeTruckFilters ? `Filters (${activeTruckFilters})` : 'Filters';
    truckFilterBtn.classList.toggle('btn-primary', activeTruckFilters > 0);
    truckFilterBtn.classList.toggle('btn-outline-primary', activeTruckFilters === 0);
  }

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
      ? `<img src="${esc(imgUrl)}" alt="${esc(r.product)}" loading="lazy" class="dec-hero-img" onload="checkBlankImg(this)" onerror="handleImgError(this)" onclick="openImgModal('${esc(imgUrl)}', '${esc(r.code)}', '${esc(r.product)}', '${crumbs}', event)">`
      : NO_IMG_PLACEHOLDER;

    const cubePillClass = r.is_zero_stock ? 'dec-pill dec-pill-zero' : 'dec-pill dec-pill-ok';
    const cubeDot = r.is_zero_stock ? '<span class="dec-zero-dot"></span>' : '';

    return `
      <div class="col-12 col-md-6 col-lg-4">
        <div class="${cardClass}" style="cursor:pointer;" onclick="copyItemCode('${esc(r.code)}', event)">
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
                  In Truck: <strong>${r.expected ?? 0}</strong>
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

// ==========================================
// DATE PICKERS & VALIDATION (FLATPICKR)
// ==========================================
function toLocalYMD(dateInput) {
  const d = new Date(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function initSalesDatePickers() {
  if (typeof flatpickr === 'undefined') return;
  const fromEl = document.getElementById('salesFromDate');
  const toEl = document.getElementById('salesToDate');
  if (!fromEl || !toEl) return;

  const markTruckDays = (dObj, dStr, fp, dayElem) => {
    const ymd = toLocalYMD(dayElem.dateObj);
    if (truckDateSet.has(ymd)) {
      dayElem.classList.add('has-truck');
      dayElem.title = 'Truck delivery recorded on this date';
    }
  };

  if (!fromPicker) {
    fromPicker = flatpickr(fromEl, {
      dateFormat: 'Y-m-d',
      altInput: true,
      altFormat: 'j M Y',
      disableMobile: true,
      onDayCreate: markTruckDays,
      onChange: () => onSalesDateChange()
    });
  } else {
    fromPicker.redraw();
  }

  if (!toPicker) {
    toPicker = flatpickr(toEl, {
      dateFormat: 'Y-m-d',
      altInput: true,
      altFormat: 'j M Y',
      disableMobile: true,
      onDayCreate: markTruckDays,
      onChange: () => onSalesDateChange()
    });
  } else {
    toPicker.redraw();
  }
}

async function onSalesDateChange() {
  const fromEl = document.getElementById('salesFromDate');
  const toEl = document.getElementById('salesToDate');
  let fromVal = fromEl?.value || '';
  let toVal = toEl?.value || '';

  // Prevent invalid ranges: "To" cannot precede "From"
  if (fromVal && toVal && toVal < fromVal) {
    toVal = fromVal;
    if (toPicker) toPicker.setDate(fromVal, false);
    else if (toEl) toEl.value = fromVal;
  }

  // Grey out illogical dates in both calendars
  if (toPicker) toPicker.set('minDate', fromVal || null);
  if (fromPicker) fromPicker.set('maxDate', toVal || null);

  await loadSalesForecast();
}

async function resetSalesDates() {
  if (fromPicker) {
    fromPicker.clear(false);
    fromPicker.set('maxDate', null);
  }
  if (toPicker) {
    toPicker.clear(false);
    toPicker.set('minDate', null);
  }
  const fromEl = document.getElementById('salesFromDate');
  const toEl = document.getElementById('salesToDate');
  if (fromEl) fromEl.value = '';
  if (toEl) toEl.value = '';
  await loadSalesForecast();
}

// ==========================================
// SALES VELOCITY & STOCKOUT FORECAST ENGINE
// ==========================================
async function loadSalesForecast() {
  const grid = document.getElementById('salesGrid');
  if (grid) grid.innerHTML = '<div class="col-12 text-center py-5 text-muted">Analyzing historical truck trends...</div>';

  try {
    const fromVal = document.getElementById('salesFromDate')?.value || '';
    const toVal = document.getElementById('salesToDate')?.value || '';

    let queryPath = 'truck_items?select=code,product,department,universe,sport,family,sub_family,price,price_num,expected,stock,img,truck_number,created_at&exclude_from_forecast=eq.false&order=created_at.asc,id.asc';

    if (fromVal) {
      const startIso = new Date(`${fromVal}T00:00:00`).toISOString();
      queryPath += `&created_at=gte.${encodeURIComponent(startIso)}`;
    }
    if (toVal) {
      const endIso = new Date(`${toVal}T23:59:59.999`).toISOString();
      queryPath += `&created_at=lte.${encodeURIComponent(endIso)}`;
    }

    const allRows = await sbFetchAll(queryPath);

    if (!fromVal && !toVal) {
      truckDateSet = new Set(allRows.map(r => toLocalYMD(r.created_at)));
    }
    initSalesDatePickers();

    const byCode = new Map();
    for (const r of allRows) {
      const stockNum = Number(r.stock);
      if (isNaN(stockNum)) continue;
      if (!byCode.has(r.code)) byCode.set(r.code, []);
      byCode.get(r.code).push({
        ...r,
        stockNum,
        expectedNum: Number(r.expected) || 0,
        ts: new Date(r.created_at).getTime()
      });
    }

    const forecasts = [];

    for (const [code, history] of byCode.entries()) {
      // Keep the latest scrape per truck + calendar day so Day 1 vs Day 2 of the same truck compares cleanly
      const byDayKey = new Map();
      for (const h of history) {
        const dayKey = `${h.truck_number}_${toLocalYMD(h.created_at)}`;
        byDayKey.set(dayKey, h);
      }
      const uniqueTrucks = Array.from(byDayKey.values());

      if (uniqueTrucks.length < 2) continue;

      let totalSold = 0;
      let totalDays = 0;

      for (let i = 1; i < uniqueTrucks.length; i++) {
        const prev = uniqueTrucks[i - 1];
        const curr = uniqueTrucks[i];
        const daysDiff = Math.max((curr.ts - prev.ts) / (1000 * 60 * 60 * 24), 1);

        let sold = (prev.stockNum + prev.expectedNum) - curr.stockNum;
        if (sold < 0) sold = Math.max(prev.stockNum - curr.stockNum, 0);

        totalSold += sold;
        totalDays += daysDiff;
      }

      const latest = uniqueTrucks[uniqueTrucks.length - 1];
      const dailyRate = totalDays > 0 ? totalSold / totalDays : 0;
      const availableNow = Math.max(latest.stockNum, 0) + latest.expectedNum;
      const daysLeft = dailyRate > 0 ? availableNow / dailyRate : Infinity;

      const trail = uniqueTrucks.slice(-3).map(u => {
        const dt = new Date(u.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        return `${dt}: ${u.stockNum} (+${u.expectedNum})`;
      }).join(' -> ');

      const points = uniqueTrucks.map(u => ({
        date: new Date(u.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        stock: u.stockNum,
        truck: u.expectedNum
      }));

      forecasts.push({
        code,
        product: latest.product,
        department: latest.department,
        family: latest.family,
        sub_family: latest.sub_family,
        crumbs: [latest.universe, latest.sport, latest.family, latest.sub_family].filter(Boolean).map(esc).join(' › '),
        price: latest.price,
        priceNum: Number(latest.price_num) || 0,
        img: latest.img,
        snapshots: uniqueTrucks.length,
        totalSold,
        dailyRate,
        currentStock: latest.stockNum,
        incomingTruck: latest.expectedNum,
        availableNow,
        daysLeft,
        trail,
        points,
        estRevenue: totalSold * (Number(latest.price_num) || 0)
      });
    }

    allForecasts = forecasts;

    const depts = [...new Set(allForecasts.map(f => f.department).filter(Boolean))].sort();
    const deptSel = document.getElementById('salesDeptSelect');
    const prevDept = deptSel.value;
    deptSel.innerHTML = `<option value="">All Departments (${depts.length})</option>` +
      depts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    if (prevDept && depts.includes(prevDept)) deptSel.value = prevDept;

    applySalesFilters();
    if (activeView === 'analytics') {
      populateAnalyticsDepts();
      renderAnalyticsTab();
    }
  } catch (err) {
    console.error(err);
    if (grid) grid.innerHTML = '<div class="col-12 text-center py-5 text-danger">Failed to load sales forecast data.</div>';
  }
}

function toggleUrgent() {
  onlyUrgent = !onlyUrgent;
  const btn = document.getElementById('btnUrgent');
  btn.classList.toggle('btn-danger', onlyUrgent);
  btn.classList.toggle('btn-outline-danger', !onlyUrgent);
  applySalesFilters();
}

function sortSalesBy(key, asc, btnEl) {
  salesSort = { key, asc };
  document.querySelectorAll('.btn-sales-sort').forEach(b => b.classList.remove('active-sort'));
  if (btnEl) btnEl.classList.add('active-sort');
  applySalesFilters();
}

function applySalesFilters() {
  const dept = document.getElementById('salesDeptSelect').value;
  const q = document.getElementById('salesSearch').value.toLowerCase().trim();

  const hasFrom = Boolean(document.getElementById('salesFromDate')?.value);
  const hasTo = Boolean(document.getElementById('salesToDate')?.value);
  const activeSalesFilters = [dept, onlyUrgent, hasFrom, hasTo].filter(Boolean).length;
  const salesFilterBtn = document.getElementById('btnToggleSalesFilters');
  if (salesFilterBtn) {
    salesFilterBtn.textContent = activeSalesFilters ? `Filters (${activeSalesFilters})` : 'Filters';
    salesFilterBtn.classList.toggle('btn-primary', activeSalesFilters > 0);
    salesFilterBtn.classList.toggle('btn-outline-primary', activeSalesFilters === 0);
  }

  const deptScoped = dept ? allForecasts.filter(f => f.department === dept) : allForecasts;
  const urgentInScope = deptScoped.filter(f => f.daysLeft <= 5).length;
  document.getElementById('btnUrgent').textContent = `Risk <= 5d (${urgentInScope})`;

  const filtered = deptScoped.filter(f => {
    const okTxt = !q || `${f.code} ${f.product} ${f.family} ${f.sub_family}`.toLowerCase().includes(q);
    const okUrgent = !onlyUrgent || f.daysLeft <= 5;
    return okTxt && okUrgent;
  });

  filtered.sort((a, b) => {
    const av = Number(a[salesSort.key]);
    const bv = Number(b[salesSort.key]);
    return salesSort.asc ? av - bv : bv - av;
  });

  const urgentCount = filtered.filter(f => f.daysLeft <= 5).length;
  const totalEstUnits = filtered.reduce((s, f) => s + f.totalSold, 0);
  const totalEstRev = filtered.reduce((s, f) => s + f.estRevenue, 0);

  document.getElementById('salesSummary').innerHTML = `
    <div class="col-4">
      <div class="card kpi-card h-100 p-2 p-md-3 border-start border-decathlon border-4 justify-content-between">
        <div class="text-muted fw-semibold" style="font-size:11px;">Multi-Truck</div>
        <div class="fs-5 fs-md-4 fw-bold text-decathlon">${filtered.length}</div>
      </div>
    </div>
    <div class="col-4">
      <div class="card kpi-card h-100 p-2 p-md-3 border-start border-danger border-4 justify-content-between">
        <div class="text-danger fw-semibold" style="font-size:11px;">Risk (&lt;= 5d)</div>
        <div class="fs-5 fs-md-4 fw-bold text-danger">${urgentCount}</div>
      </div>
    </div>
    <div class="col-4">
      <div class="card kpi-card h-100 p-2 p-md-3 border-start border-success border-4 justify-content-between">
        <div class="text-success fw-semibold" style="font-size:11px;">Rev (${totalEstUnits} sold)</div>
        <div class="fs-5 fs-md-4 fw-bold text-success text-nowrap">€${Math.round(totalEstRev).toLocaleString()}</div>
      </div>
    </div>
  `;

  const grid = document.getElementById('salesGrid');
  if (allForecasts.length === 0) {
    const hasDates = document.getElementById('salesFromDate')?.value || document.getElementById('salesToDate')?.value;
    grid.innerHTML = hasDates
      ? '<div class="col-12 text-center py-5 text-muted">No overlapping multi-truck items found in this date range. Try widening your dates or clicking All Dates.</div>'
      : '<div class="col-12 text-center py-5 text-muted">Upload at least 2 trucks containing overlapping items to unlock sales velocity &amp; stockout forecasts.</div>';
    return;
  }
  if (filtered.length === 0) {
    grid.innerHTML = '<div class="col-12 text-center py-5 text-muted">No forecast items match your current filters.</div>';
    return;
  }

  grid.innerHTML = filtered.map(f => {
    const isUrgent = f.daysLeft <= 5;
    const isWarn = f.daysLeft > 5 && f.daysLeft <= 14;
    const badgeClass = isUrgent ? 'bg-danger text-white' : isWarn ? 'bg-warning text-dark' : 'bg-success-subtle text-success-emphasis';
    const daysLabel = f.daysLeft === Infinity
      ? '0 sold so far'
      : f.daysLeft < 1
        ? 'Out in < 24 hrs'
        : `Out in ~${f.daysLeft.toFixed(1)} days`;

    const imgUrl = f.img ? String(f.img).trim() : '';
    const imgHtml = imgUrl
      ? `<img src="${esc(imgUrl)}" alt="${esc(f.product)}" loading="lazy" class="dec-hero-img" onload="checkBlankImg(this)" onerror="handleImgError(this)" onclick="openImgModal('${esc(imgUrl)}', '${esc(f.code)}', '${esc(f.product)}', '${f.crumbs}', event)">`
      : NO_IMG_PLACEHOLDER;

    return `
      <div class="col-12 col-md-6 col-lg-4">
        <div class="dec-card ${isUrgent ? 'dec-card-zero' : ''}" style="cursor:pointer;" onclick="copyItemCode('${esc(f.code)}', event)">
          <div class="dec-hero-box">
            <span class="dec-dept-badge" style="${getDeptStyle(f.department)}">${esc(f.department)}</span>
            <span class="dec-code-tag">#${esc(f.code)}</span>
            ${imgHtml}
          </div>

          <div class="dec-body">
            <div class="dec-title">${esc(f.product)}</div>

            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="badge rounded-pill ${badgeClass} px-3 py-2">${daysLabel}</span>
              <span class="small fw-bold text-decathlon">~${f.dailyRate.toFixed(1)} sold/day</span>
            </div>

            <div class="mb-3">
              <button type="button" class="btn btn-sm w-100 rounded-pill fw-semibold d-flex align-items-center justify-content-center gap-2"
                style="background:#EEF0FC; color:#2B3EB4; font-size:12px;"
                onclick="openItemHistoryChart('${esc(f.code)}', event)">
                <svg xmlns="http://w3.org" width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3 17l6-6 4 4 8-8m0 0h-6m6 0v6"/>
                </svg>
                Stock Trend (${f.snapshots} snapshots)
              </button>
            </div>

            <div class="dec-footer pt-2 border-top">
              <div>
                <div class="text-muted" style="font-size:11px;">Est. Sales (${f.snapshots} trucks • ${esc(f.price)})</div>
                <div class="fw-bold fs-5 text-dark">
                  ${f.totalSold} ${f.totalSold === 1 ? 'unit' : 'units'}
                  <span class="text-success fw-bold ms-1" style="font-size:15px;">• €${f.estRevenue.toFixed(2)}</span>
                </div>
              </div>
              <div class="dec-stock-stack">
                <span class="dec-pill dec-pill-truck">Pool: <strong>${f.availableNow}</strong></span>
                <span class="dec-pill dec-pill-ok">Store: <strong>${f.currentStock}</strong> + Truck: <strong>${f.incomingTruck}</strong></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// ==========================================
// DEDICATED ANALYTICS TAB CHARTS
// ==========================================
function populateAnalyticsDepts() {
  const depts = [...new Set(allForecasts.map(f => f.department).filter(Boolean))].sort();
  const sel = document.getElementById('analyticsDeptSelect');
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = `<option value="">All Departments (${depts.length})</option>` +
    depts.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
  if (prev && depts.includes(prev)) sel.value = prev;
}

async function openProductDetail(item) {
  if (!item) return;

  const badge = document.getElementById('detailDeptBadge');
  badge.textContent = item.department || 'Other';
  badge.style.cssText = getDeptStyle(item.department);

  const imgWrap = document.getElementById('detailImgWrap');
  imgWrap.innerHTML = item.img
    ? `<img src="${esc(item.img)}" alt="${esc(item.product)}" class="img-fluid rounded" style="max-height:160px; object-fit:contain; mix-blend-mode:multiply;" onerror="handleImgError(this)">`
    : NO_IMG_PLACEHOLDER;

  document.getElementById('detailTitle').textContent = item.product;
  document.getElementById('detailCrumbs').innerHTML = item.crumbs || '';
  document.getElementById('detailRev').textContent = `€${item.estRevenue.toFixed(2)} (${item.totalSold} sold)`;
  document.getElementById('detailSpeed').textContent = `~${item.dailyRate.toFixed(1)} sold/day`;
  document.getElementById('detailPool').textContent = `${item.availableNow} (Store: ${item.currentStock} + Truck: ${item.incomingTruck})`;

  const daysEl = document.getElementById('detailDays');
  daysEl.textContent = item.daysLeft === Infinity
    ? '0 sold so far'
    : item.daysLeft < 1
      ? 'Out in < 24 hrs'
      : `Out in ~${item.daysLeft.toFixed(1)} days`;
  daysEl.className = item.daysLeft <= 5 ? 'fw-bold text-danger' : item.daysLeft <= 14 ? 'fw-bold text-warning' : 'fw-bold text-success';

  const trendBtn = document.getElementById('detailTrendBtn');
  if (trendBtn) {
    trendBtn.innerHTML = `
      <svg xmlns="http://w3.org" width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M3 17l6-6 4 4 8-8m0 0h-6m6 0v6"/>
      </svg>
      Stock Trend (${item.snapshots} snapshots)
    `;
    trendBtn.onclick = (e) => openItemHistoryChart(item.code, e);
  }

  const copyBtn = document.getElementById('detailCopyBtn');
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(String(item.code));
      copyBtn.innerHTML = `Copied <strong>#${esc(item.code)}</strong>`;
      copyBtn.className = 'btn btn-success rounded-pill fw-bold px-4 py-2 mb-3';
    } catch {
      copyBtn.innerHTML = `Copy Code: <strong>#${esc(item.code)}</strong>`;
      copyBtn.className = 'btn btn-outline-primary rounded-pill fw-bold px-4 py-2 mb-3';
    }
  };

  copyBtn.onclick = copyCode;
  new bootstrap.Modal(document.getElementById('productDetailModal')).show();
  await copyCode();
}


function renderAnalyticsTab() {
  if (typeof Chart === 'undefined') return;
  const dept = document.getElementById('analyticsDeptSelect')?.value || '';
  const items = dept ? allForecasts.filter(f => f.department === dept) : allForecasts;

  // 1. Department Revenue (Clickable Horizontal Bar)
  const deptMap = new Map();
  for (const f of allForecasts) {
    const d = f.department || 'Other';
    deptMap.set(d, (deptMap.get(d) || 0) + f.estRevenue);
  }
  const sortedDepts = Array.from(deptMap.entries()).sort((a, b) => b[1] - a[1]);

  if (deptChartInstance) deptChartInstance.destroy();
  deptChartInstance = new Chart(document.getElementById('deptRevenueChart'), {
    type: 'bar',
    data: {
      labels: sortedDepts.map(([name]) => name),
      datasets: [{
        label: 'Est. Revenue (€)',
        data: sortedDepts.map(([, rev]) => Number(rev.toFixed(2))),
        backgroundColor: sortedDepts.map(([name]) => (dept && name === dept) ? '#10b981' : '#2B3EB4'),
        borderRadius: 6
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length ? 'pointer' : 'default';
      },
      onClick: (event, elements) => {
        if (!elements.length) return;
        const clickedDept = sortedDepts[elements[0].index][0];
        const sel = document.getElementById('analyticsDeptSelect');
        sel.value = sel.value === clickedDept ? '' : clickedDept;
        renderAnalyticsTab();
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ` €${ctx.parsed.x.toFixed(2)} • Tap to filter` } }
      },
      scales: {
        x: { beginAtZero: true, ticks: { callback: val => `€${val}` }, grid: { color: '#f1f5f9' } },
        y: { grid: { display: false } }
      }
    }
  });

  // 2. Stockout Risk Breakdown (Donut)
  const critical = items.filter(f => f.daysLeft <= 5).length;
  const warning = items.filter(f => f.daysLeft > 5 && f.daysLeft <= 14).length;
  const healthy = items.filter(f => f.daysLeft > 14).length;

  if (healthChartInstance) healthChartInstance.destroy();
  healthChartInstance = new Chart(document.getElementById('stockHealthChart'), {
    type: 'doughnut',
    data: {
      labels: ['Critical (<= 5d)', 'Warning (6-14d)', 'Healthy (15d+)'],
      datasets: [{
        data: [critical, warning, healthy],
        backgroundColor: ['#dc2626', '#f59e0b', '#10b981'],
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: { position: 'bottom' }
      }
    }
  });

  // 3. Top 10 Products by Revenue (Clickable Horizontal Bar -> Opens Detail & Copies Code)
  const topProducts = [...items]
    .filter(f => f.estRevenue > 0)
    .sort((a, b) => b.estRevenue - a.estRevenue)
    .slice(0, 10);

  if (topProdChartInstance) topProdChartInstance.destroy();
  topProdChartInstance = new Chart(document.getElementById('topProductsChart'), {
    type: 'bar',
    data: {
      labels: topProducts.map(p => p.product.length > 26 ? p.product.slice(0, 24) + '...' : p.product),
      datasets: [{
        label: 'Est. Revenue (€)',
        data: topProducts.map(p => Number(p.estRevenue.toFixed(2))),
        backgroundColor: topProducts.map(p =>
          p.daysLeft <= 5 ? '#dc2626' : p.daysLeft <= 14 ? '#f59e0b' : '#10b981'
        ),
        borderRadius: 6
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length ? 'pointer' : 'default';
      },
      onClick: (event, elements) => {
        if (!elements.length) return;
        const clickedItem = topProducts[elements[0].index];
        openProductDetail(clickedItem);
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => {
              const item = topProducts[ctx.dataIndex];
              return ` €${item.estRevenue.toFixed(2)} (${item.totalSold} sold) • Tap for details`;
            }
          }
        }
      },
      scales: {
        x: { beginAtZero: true, ticks: { callback: val => `€${val}` }, grid: { color: '#f1f5f9' } },
        y: { grid: { display: false } }
      }
    }
  });
}

updateAdminUI();
loadTrucks();

// Detect installed PWA mode (Android + iOS)
const isStandaloneApp =
  window.matchMedia('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

if (isStandaloneApp) {
  document.documentElement.classList.add('is-app-mode');
}

// Capture Android Chrome's native install prompt
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const installBtn = document.getElementById('btnInstallApp');
  if (installBtn && !isStandaloneApp) installBtn.classList.remove('d-none');
});

async function promptInstallApp() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  document.getElementById('btnInstallApp')?.classList.add('d-none');
}

async function copyItemCode(code, event) {
  if (event) event.stopPropagation();
  const cleanCode = String(code || '').replace(/^#/, '').trim();
  if (!cleanCode) return;

  try {
    await navigator.clipboard.writeText(cleanCode);
  } catch (err) {
    const tmp = document.createElement('textarea');
    tmp.value = cleanCode;
    document.body.appendChild(tmp);
    tmp.select();
    document.execCommand('copy');
    tmp.remove();
  }

  let toast = document.getElementById('copyToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'copyToast';
    toast.style.cssText = 'position:fixed; bottom:84px; left:50%; transform:translateX(-50%); background:#111827; color:#fff; padding:10px 18px; border-radius:999px; font-size:13px; font-weight:700; z-index:9999; box-shadow:0 6px 20px rgba(0,0,0,0.25); transition:opacity 0.25s ease; white-space:nowrap;';
    document.body.appendChild(toast);
  }
  toast.textContent = `Copied #${cleanCode} — paste in Cube`;
  toast.style.opacity = '1';
  clearTimeout(window._copyToastTimer);
  window._copyToastTimer = setTimeout(() => { toast.style.opacity = '0'; }, 2200);
}

// ==========================================
// 7-STEP SINGLE-ACTION GIF TUTORIAL
// ==========================================
const TUTORIAL_STEPS = [
  {
    title: '1. Select Incoming Truck',
    gif: 'img/tut-1-truck.gif',
    desc: 'Use the truck dropdown at the top to switch between recent deliveries.'
  },
  {
    title: '2. Spot 0-Stock Items',
    gif: 'img/tut-2-zerostock.gif',
    desc: 'Cards outlined in red have 0 stock in CubeInStore. Tap "0 Stock Only" to filter straight to them.'
  },
  {
    title: '3. Filter by Department & Family',
    gif: 'img/tut-3-filters.gif',
    desc: 'Tap "Filters" to narrow results by your Department, Product Family, or Price.'
  },
  {
    title: '4. One-Tap Copy Item Code',
    gif: 'img/tut-4-copy.gif',
    desc: 'Tap anywhere on a product card to copy its 7-digit code, then switch to CubeInStore and paste.'
  },
  {
    title: '5. Zoom Photo & Family Path',
    gif: 'img/tut-5-zoom.gif',
    desc: 'Tap a product thumbnail to zoom in and see its exact Universe › Sport › Family location.'
  },
  {
    title: '6. Check Stockout Forecast',
    gif: 'img/tut-6-forecast.gif',
    desc: 'Open the Forecast tab and tap "Risk <= 5d" to catch hot selling items before they run out of stock.'
  },
  {
    title: '7. Install on Home Screen',
    gif: 'img/tut-7-install.gif',
    desc: 'In Chrome, tap ⋮ → "Add to Home screen" for full-screen mode and ease of access.'
  }
];

let currentTutStep = 0;

function renderTutStep() {
  const step = TUTORIAL_STEPS[currentTutStep];
  document.getElementById('tutStepBadge').textContent = `Step ${currentTutStep + 1} of ${TUTORIAL_STEPS.length}`;
  document.getElementById('tutorialTitle').textContent = step.title;
  document.getElementById('tutStepDesc').textContent = step.desc;

  const gifWrap = document.getElementById('tutGifWrap');
  const gifImg = document.getElementById('tutGifImg');
  if (step.gif) {
    gifWrap.classList.remove('d-none');
    gifImg.src = step.gif;
  } else {
    gifWrap.classList.add('d-none');
  }

  const dotsEl = document.getElementById('tutDots');
  dotsEl.innerHTML = TUTORIAL_STEPS.map((_, idx) => `
    <span onclick="goToTutStep(${idx})" style="cursor:pointer; width:${idx === currentTutStep ? '20px' : '8px'}; height:8px; border-radius:999px; background:${idx === currentTutStep ? '#2B3EB4' : '#CBD5E1'}; transition:all 0.2s;"></span>
  `).join('');

  const prevBtn = document.getElementById('tutPrevBtn');
  const nextBtn = document.getElementById('tutNextBtn');
  prevBtn.style.visibility = currentTutStep === 0 ? 'hidden' : 'visible';
  nextBtn.textContent = currentTutStep === TUTORIAL_STEPS.length - 1 ? 'Done!' : 'Next';
}

function goToTutStep(idx) {
  currentTutStep = idx;
  renderTutStep();
}

function changeTutStep(delta) {
  const next = currentTutStep + delta;
  if (next >= TUTORIAL_STEPS.length) {
    bootstrap.Modal.getInstance(document.getElementById('tutorialModal'))?.hide();
    localStorage.setItem('end3end_tutorial_seen', 'true');
    return;
  }
  if (next >= 0) {
    currentTutStep = next;
    renderTutStep();
  }
}

function openTutorialModal() {
  currentTutStep = 0;
  renderTutStep();
  new bootstrap.Modal(document.getElementById('tutorialModal')).show();
}

if (!localStorage.getItem('end3end_tutorial_seen')) {
  setTimeout(() => {
    openTutorialModal();
    localStorage.setItem('end3end_tutorial_seen', 'true');
  }, 1900);
}

function openItemHistoryChart(code, event) {
  if (event) event.stopPropagation();
  const item = allForecasts.find(f => String(f.code) === String(code));
  if (!item || !item.points) return;

  const badge = document.getElementById('histDeptBadge');
  badge.textContent = item.department || 'Other';
  badge.style.cssText = `${getDeptStyle(item.department)} font-size:11px;`;

  document.getElementById('histModalTitle').textContent = `#${item.code} — ${item.product}`;
  document.getElementById('histModalSub').textContent = `Total Stock vs. Time across ${item.snapshots} snapshots (~${item.dailyRate.toFixed(1)} sold/day)`;

  if (itemHistoryChartInstance) itemHistoryChartInstance.destroy();
  itemHistoryChartInstance = new Chart(document.getElementById('itemHistoryChart'), {
    type: 'line',
    data: {
      labels: item.points.map(p => p.date),
      datasets: [
        {
          label: 'Total Stock',
          data: item.points.map(p => Math.max(p.stock, 0) + p.truck),
          borderColor: '#2B3EB4',
          backgroundColor: 'rgba(43, 62, 180, 0.12)',
          borderWidth: 3,
          pointRadius: 4,
          pointBackgroundColor: '#2B3EB4',
          fill: true,
          tension: 0.25
        },
        {
          label: 'CubeInStore',
          data: item.points.map(p => p.stock),
          borderColor: '#0284c7',
          backgroundColor: '#0284c7',
          borderDash: new Array(4, 4),
          borderWidth: 2,
          pointRadius: 3,
          fill: false,
          tension: 0.25
        },
        {
          label: 'In Truck (+)',
          data: item.points.map(p => p.truck),
          borderColor: '#10b981',
          backgroundColor: '#10b981',
          borderDash: new Array(2, 4),
          borderWidth: 2,
          pointRadius: 3,
          fill: false,
          tension: 0.2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom' }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { precision: 0 },
          grid: { color: '#f1f5f9' }
        },
        x: {
          grid: { display: false }
        }
      }
    }
  });

  new bootstrap.Modal(document.getElementById('historyChartModal')).show();
}
// ==========================================
// MODERN CUSTOM DROPDOWN ENHANCER
// ==========================================
function enhanceSelect(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel) return;

  let wrap = sel.parentElement.querySelector(`.dec-select-wrap[data-for="${selectId}"]`);
  if (!wrap) {
    sel.classList.add('d-none');
    wrap = document.createElement('div');
    wrap.className = 'dec-select-wrap';
    wrap.dataset.for = selectId;
    wrap.innerHTML = `
      <button type="button" class="dec-select-btn" aria-haspopup="listbox">
        <span class="dec-select-label text-truncate"></span>
        <svg class="dec-select-chevron" xmlns="http://w3.org" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4">
          <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
      <div class="dec-select-menu no-scrollbar" role="listbox"></div>
    `;
    sel.insertAdjacentElement('afterend', wrap);

    const btn = wrap.querySelector('.dec-select-btn');
    btn.onclick = (e) => {
      e.stopPropagation();
      const wasOpen = wrap.classList.contains('open');
      document.querySelectorAll('.dec-select-wrap.open').forEach(w => w.classList.remove('open'));
      if (!wasOpen) wrap.classList.add('open');
    };
  }

  const syncOptions = () => {
    const options = Array.from(sel.options);
    const currentOpt = options.find(o => o.value === sel.value) || options[0];
    wrap.querySelector('.dec-select-label').textContent = currentOpt ? currentOpt.textContent : 'Select...';

    const menu = wrap.querySelector('.dec-select-menu');
    menu.innerHTML = options.map(opt => {
      const isSelected = opt.value === sel.value;
      return `
        <button type="button" class="dec-select-item ${isSelected ? 'active' : ''}" data-val="${esc(opt.value)}">
          <span class="text-truncate">${esc(opt.textContent)}</span>
          ${isSelected ? '<span class="dec-select-check">✓</span>' : ''}
        </button>
      `;
    }).join('');

    menu.querySelectorAll('.dec-select-item').forEach(itemBtn => {
      itemBtn.onclick = (e) => {
        e.stopPropagation();
        sel.value = itemBtn.dataset.val;
        wrap.classList.remove('open');
        syncOptions();
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      };
    });
  };

  syncOptions();

  // Auto-sync whenever options or value change dynamically
  if (!sel._decObserver) {
    sel._decObserver = new MutationObserver(syncOptions);
    sel._decObserver.observe(sel, { childList: true, subtree: true, attributes: true });
    sel.addEventListener('change', syncOptions);
  }
}

document.addEventListener('click', () => {
  document.querySelectorAll('.dec-select-wrap.open').forEach(w => w.classList.remove('open'));
});

['truckSelect', 'deptSelect', 'famFilter', 'salesDeptSelect', 'analyticsDeptSelect'].forEach(enhanceSelect);
