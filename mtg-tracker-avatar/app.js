const STORAGE_KEY = 'mtg-owned-avatar-v1';
const COLOR_ORDER = ['W', 'U', 'B', 'R', 'G', 'Multicolor', 'Artifact', 'Colorless', 'Land'];
const COLOR_LABELS = {
  W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green',
  Multicolor: 'Multicolor', Artifact: 'Artifact', Colorless: 'Colorless', Land: 'Land',
};
const VALID_SETS = ['TLA', 'TLE'];

let DATA = null;
let currentSet = (location.hash || '#TLA').slice(1).toUpperCase();
if (!VALID_SETS.includes(currentSet)) currentSet = 'TLA';
let currentFilter = 'all';
let owned = loadOwned();

// Storage shape: { [uuid]: { n: bool, f: bool } }
// "n" = non-foil owned, "f" = foil owned. Filter and counters look at "n" only.

function loadOwned() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    // tolerate the legacy shape `{ uuid: true }` from the other tracker
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v === true) out[k] = { n: true, f: false };
      else if (v && typeof v === 'object') out[k] = { n: !!v.n, f: !!v.f };
    }
    return out;
  } catch { return {}; }
}

function saveOwned() {
  // strip empty entries to keep storage tidy
  const clean = {};
  for (const [k, v] of Object.entries(owned)) {
    if (v && (v.n || v.f)) clean[k] = { n: !!v.n, f: !!v.f };
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
}

function isOwnedNormal(uuid) {
  return !!(owned[uuid] && owned[uuid].n);
}

function fmtPrice(p) {
  if (p == null) return '—';
  return '$' + p.toFixed(2);
}

function render() {
  const set = DATA.sets[currentSet];
  const main = document.getElementById('content');

  const groups = new Map();
  for (const c of set.cards) {
    if (!groups.has(c.colorGroup)) groups.set(c.colorGroup, []);
    groups.get(c.colorGroup).push(c);
  }

  const sections = [];
  for (const key of COLOR_ORDER) {
    if (!groups.has(key)) continue;
    sections.push(renderSection(key, groups.get(key)));
  }

  main.innerHTML = sections.join('');
  updateCounter();
  applyFilter();
  attachRowHandlers();
}

function renderSection(colorKey, cards) {
  const ownedInGroup = cards.filter((c) => isOwnedNormal(c.uuid)).length;
  const rows = cards.map((c) => {
    const own = owned[c.uuid] || { n: false, f: false };
    const isOwnedN = !!own.n;
    const priceClass = (c.price != null && c.price >= 5) ? 'price high' : 'price';

    const normalDisabled = !c.hasNonFoil ? 'disabled' : '';
    const foilDisabled = !c.hasFoil ? 'disabled' : '';

    return `
      <tr data-uuid="${c.uuid}" class="${isOwnedN ? 'owned' : ''}">
        <td class="checks">
          <div class="check-pair">
            <label title="Non-foil${c.hasNonFoil ? '' : ' (not printed)'}">
              <span class="lbl">N</span>
              <input class="normal-cb" type="checkbox" data-finish="n" ${own.n ? 'checked' : ''} ${normalDisabled} aria-label="Non-foil owned: ${escapeAttr(c.name)}">
            </label>
            <label title="Foil${c.hasFoil ? '' : ' (not printed)'}">
              <span class="lbl">F</span>
              <input class="foil-cb" type="checkbox" data-finish="f" ${own.f ? 'checked' : ''} ${foilDisabled} aria-label="Foil owned: ${escapeAttr(c.name)}">
            </label>
          </div>
        </td>
        <td class="num">${c.number}</td>
        <td class="name"><span class="rarity-dot ${c.rarity}" title="${c.rarity}"></span>${escapeHtml(c.name)}</td>
        <td class="${priceClass}">${fmtPrice(c.price)}</td>
      </tr>`;
  }).join('');

  return `
    <section class="color-section" data-group="${colorKey}">
      <h2><span><span class="swatch ${colorKey}"></span>${COLOR_LABELS[colorKey] || colorKey}</span><span class="grp-count">${ownedInGroup} / ${cards.length}</span></h2>
      <table><tbody>${rows}</tbody></table>
    </section>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}
function escapeAttr(s) {
  return String(s).replace(/["&<>]/g, (c) => ({ '"': '&quot;', '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}

function attachRowHandlers() {
  document.querySelectorAll('tbody input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', (e) => {
      const tr = e.target.closest('tr');
      const uuid = tr.dataset.uuid;
      const finish = e.target.dataset.finish; // 'n' or 'f'
      if (!owned[uuid]) owned[uuid] = { n: false, f: false };
      owned[uuid][finish] = e.target.checked;
      saveOwned();

      // The "owned" row state and filtering are based on non-foil (n) only.
      tr.classList.toggle('owned', !!owned[uuid].n);
      updateCounter();
      updateGroupCount(tr.closest('.color-section'));
      if (currentFilter !== 'all') applyFilter();
    });
  });
}

function updateGroupCount(section) {
  if (!section) return;
  const total = section.querySelectorAll('tbody tr').length;
  const ownedN = section.querySelectorAll('tbody tr.owned').length;
  const counter = section.querySelector('h2 .grp-count');
  if (counter) counter.textContent = `${ownedN} / ${total}`;
}

function updateCounter() {
  const set = DATA.sets[currentSet];
  const ownedN = set.cards.filter((c) => isOwnedNormal(c.uuid)).length;
  document.getElementById('counter').textContent = `${ownedN} / ${set.cards.length}`;
}

function applyFilter() {
  document.querySelectorAll('tbody tr').forEach((tr) => {
    const isOwnedN = tr.classList.contains('owned'); // non-foil only
    const show =
      currentFilter === 'all' ||
      (currentFilter === 'owned' && isOwnedN) ||
      (currentFilter === 'missing' && !isOwnedN);
    tr.classList.toggle('hidden', !show);
  });
  document.querySelectorAll('.color-section').forEach((sec) => {
    const visible = sec.querySelectorAll('tbody tr:not(.hidden)').length;
    sec.style.display = visible === 0 ? 'none' : '';
  });
}

function bindUI() {
  document.querySelectorAll('#setTabs .tab').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('#setTabs .tab').forEach((x) => x.classList.toggle('active', x === b));
      currentSet = b.dataset.set;
      location.hash = currentSet;
      render();
    });
  });
  document.querySelectorAll('#filterButtons .filter').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('#filterButtons .filter').forEach((x) => x.classList.toggle('active', x === b));
      currentFilter = b.dataset.filter;
      applyFilter();
    });
  });
  document.getElementById('exportBtn').addEventListener('click', exportBackup);
  document.getElementById('importBtn').addEventListener('click', () => document.getElementById('importFile').click());
  document.getElementById('importFile').addEventListener('change', importBackup);
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(owned, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `avatar-tracker-backup-${date}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const obj = JSON.parse(text);
    if (typeof obj !== 'object' || obj == null) throw new Error('not an object');
    let count = 0;
    for (const [k, v] of Object.entries(obj)) {
      if (v === true) { owned[k] = { n: true, f: false }; count++; }
      else if (v && typeof v === 'object') {
        owned[k] = { n: !!v.n, f: !!v.f };
        count++;
      }
    }
    saveOwned();
    render();
    alert(`Imported ${count} entries.`);
  } catch (err) {
    alert(`Import failed: ${err.message}`);
  }
  e.target.value = '';
}

async function init() {
  const res = await fetch('data.json');
  DATA = await res.json();
  document.getElementById('generatedAt').textContent = `Updated ${DATA.generatedAt}`;
  document.querySelectorAll('#setTabs .tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.set === currentSet);
  });
  bindUI();
  render();
}

init().catch((err) => {
  document.getElementById('content').innerHTML = `<p class="loading">Failed to load: ${err.message}</p>`;
});
