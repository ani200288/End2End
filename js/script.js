const SUPABASE_URL = 'https://' + 'zjpxcnzdbvuhuachbtfq' + '.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpqcHhjbnpkYnZ1aHVhY2hidGZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3MDcwMjgsImV4cCI6MjExMzI4MzAyOH0.Qw0P9_4VmRYAYtzHavtSU3OK2Nt19ivKgpWCOfPDc_U';

let currentItems = [];
let onlyZero = false;
let currentSort = { key: 'sort_stock', asc: true };

const headers = {
  'apikey': SUPABASE_ANON_KEY
};

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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
    const rows = await sbFetch('truck_items?select=truck_number,created_at&order=created_at.desc&limit=5000');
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
      document.getElementById('tb').innerHTML = '<tr><td colspan="9" class="text-center py-5 text-muted status-cell">No trucks found.</td></tr>';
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
  document.getElementById('tb').innerHTML = '<tr><td colspan="9" class="text-center py-5 text-muted status-cell">Loading truck items...</td></tr>';

  currentItems = await sbFetch(`truck_items?truck_number=eq.${encodeURIComponent(truck)}&order=sort_stock.asc&limit=5000`);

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
    tb.innerHTML = '<tr><td colspan="9" class="text-center py-5 text-muted status-cell">No items match your current filters.</td></tr>';
    return;
  }

  tb.innerHTML = filtered.map(r => {
    const rowClass = r.is_zero_stock ? 'row-zero' : '';
    const crumbs = [r.universe, r.sport, r.family, r.sub_family].filter(Boolean).map(esc).join(' › ');
    const imgCell = r.img
      ? `<img src="${esc(r.img)}" loading="lazy" class="prod-thumb" onclick="openImgModal('${esc(r.img)}', '${esc(r.code)}', '${esc(r.product)}', '${crumbs}')">`
      : '';
    const stockColor = r.is_zero_stock ? 'text-danger' : 'text-dark';
    const zeroBadge = r.is_zero_stock ? '<span class="badge bg-danger ms-1">0 STOCK</span>' : '';

    return `<tr class="${rowClass}">` +
      `<td>${imgCell}</td>` +
      `<td><span class="badge rounded-pill dept-badge">${esc(r.department)}</span></td>` +
      `<td><strong>${esc(r.code)}</strong></td>` +
      `<td><div class="fw-semibold">${esc(r.product)}</div><div class="small text-muted">${crumbs}</div></td>` +
      `<td>${esc(r.family)}</td>` +
      `<td>${esc(r.sub_family)}</td>` +
      `<td class="fw-bold">${esc(r.price)}</td>` +
      `<td><span class="m-label">Expected: </span>${r.expected ?? ''}</td>` +
      `<td><span class="m-label">Stock: </span><strong class="fs-6 ${stockColor}">${esc(r.stock)}</strong>${zeroBadge}</td>` +
    `</tr>`;
  }).join('');
}

loadTrucks();
