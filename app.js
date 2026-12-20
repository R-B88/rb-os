// =========================================================
// RB.OS V4 20122026 — Cloud Dashboard (Supabase + Device Backdrop)
// =========================================================

const SUPABASE_URL = 'https://dwzcomdlphgsfqrcqlph.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_2kp8HNiHhqWJ5eMT0PeJtQ_bLkr1Ysu';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const DEVICE_MODE_KEY = 'rb_os_device_mode_v1';
const HADITH_CACHE_KEY = 'rb_os_daily_hadiths_v1';

let currentUser = null;

// ---------------------------------------------------------
// Helpers
// ---------------------------------------------------------
function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function refreshIcons() {
  if (window.lucide?.createIcons) {
    window.lucide.createIcons();
  }
}

// ---------------------------------------------------------
// Fond adaptatif selon le device
// ---------------------------------------------------------
const deviceModeSelect = document.getElementById('device-mode');
const deviceBadge = document.getElementById('device-badge');

function detectDeviceType() {
  const w = window.innerWidth;
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  if (w < 768 || (isTouch && w < 820)) return 'mobile';
  if (w < 1180 || (isTouch && w <= 1366)) return 'tablet';
  return 'desktop';
}

function applyDeviceBackdrop() {
  const savedMode = localStorage.getItem(DEVICE_MODE_KEY) || 'auto';
  deviceModeSelect.value = savedMode;

  const detected = detectDeviceType();
  const active = savedMode === 'auto' ? detected : savedMode;

  document.body.setAttribute('data-device', active);

  const labels = {
    desktop: 'PC / Desktop',
    tablet: 'Tablette',
    mobile: 'Mobile',
  };
  const modeSuffix = savedMode === 'auto' ? 'auto' : 'forcé';
  deviceBadge.textContent = `Profil visuel : ${labels[active]} (${modeSuffix} • ${window.innerWidth}px)`;
}

deviceModeSelect.addEventListener('change', () => {
  localStorage.setItem(DEVICE_MODE_KEY, deviceModeSelect.value);
  applyDeviceBackdrop();
});

window.addEventListener('resize', () => {
  if ((localStorage.getItem(DEVICE_MODE_KEY) || 'auto') === 'auto') {
    applyDeviceBackdrop();
  }
});

// ---------------------------------------------------------
// Auth
// ---------------------------------------------------------
const authSection = document.getElementById('auth-section');
const appSection = document.getElementById('app-section');
const authControls = document.getElementById('auth-controls');
const userEmailEl = document.getElementById('user-email');
const authStatus = document.getElementById('auth-status');

function setAuthStatus(msg, isError = false) {
  authStatus.textContent = msg;
  authStatus.className = `text-xs min-h-[1rem] ${isError ? 'text-red-400' : 'text-emerald-400'}`;
}

async function showApp(user) {
  currentUser = user;
  authSection.classList.add('hidden');
  appSection.classList.remove('hidden');
  authControls.classList.remove('hidden');
  authControls.classList.add('flex');
  userEmailEl.textContent = user.email || 'Session active';

  await Promise.all([
    loadHadiths(),
    loadMetrics(),
    loadPeriods(),
    loadDailyLogs(),
  ]);
  refreshIcons();
}

function showAuth() {
  currentUser = null;
  appSection.classList.add('hidden');
  authControls.classList.add('hidden');
  authControls.classList.remove('flex');
  authSection.classList.remove('hidden');
  refreshIcons();
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  setAuthStatus('Connexion en cours…');

  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    setAuthStatus(`Erreur : ${error.message}`, true);
  } else {
    setAuthStatus('');
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await sb.auth.signOut();
});

document.getElementById('refresh-all-btn').addEventListener('click', async () => {
  if (!currentUser) return;
  await Promise.all([loadMetrics(), loadPeriods(), loadDailyLogs()]);
});

// ---------------------------------------------------------
// 1. Hadiths (10 aléatoires/jour via RPC + cache local)
// ---------------------------------------------------------
let hadiths = [];
let hadithIndex = 0;

const hadithText = document.getElementById('hadith-text');
const hadithMeta = document.getElementById('hadith-meta');

function renderHadith() {
  if (!hadiths.length) {
    hadithText.textContent = 'Aucun hadith en base.';
    hadithMeta.textContent = '';
    return;
  }
  const h = hadiths[hadithIndex % hadiths.length];
  hadithText.textContent = h.arabic;
  const parts = [`${hadithIndex + 1}/${hadiths.length}`];
  if (h.topic) parts.push(h.topic);
  if (h.source) parts.push(h.source);
  hadithMeta.textContent = parts.join(' • ');
}

async function loadHadiths(forceRedraw = false) {
  if (!currentUser) return;
  const today = todayISO();

  if (!forceRedraw) {
    try {
      const cached = JSON.parse(localStorage.getItem(HADITH_CACHE_KEY) || 'null');
      if (cached && cached.date === today && Array.isArray(cached.items) && cached.items.length) {
        hadiths = cached.items;
        hadithIndex = 0;
        renderHadith();
        return;
      }
    } catch (_) {}
  }

  hadithMeta.textContent = 'Tirage de 10 hadiths…';
  const { data, error } = await sb.rpc('get_random_hadiths', { p_limit: 10 });
  if (error) {
    hadithMeta.textContent = `Erreur : ${error.message}`;
    return;
  }

  hadiths = data || [];
  hadithIndex = 0;
  if (hadiths.length) {
    localStorage.setItem(HADITH_CACHE_KEY, JSON.stringify({ date: today, items: hadiths }));
  }
  renderHadith();
}

document.getElementById('hadith-prev').addEventListener('click', () => {
  if (!hadiths.length) return;
  hadithIndex = (hadithIndex - 1 + hadiths.length) % hadiths.length;
  renderHadith();
});

document.getElementById('hadith-next').addEventListener('click', () => {
  if (!hadiths.length) return;
  hadithIndex = (hadithIndex + 1) % hadiths.length;
  renderHadith();
});

document.getElementById('hadith-redraw').addEventListener('click', () => {
  loadHadiths(true);
});

// ---------------------------------------------------------
// 2. Poids & Composition (body_metrics)
// ---------------------------------------------------------
const METRICS_TABLE = 'body_metrics';
let metrics = [];
let selectedMetricKey = 'weight_kg';
let metricsChart = null;

const METRIC_DEFS = [
  { key: 'weight_kg', label: 'Poids', unit: 'kg', color: '#3b82f6' },
  { key: 'bmi', label: 'IMC', unit: '', color: '#06b6d4' },
  { key: 'body_fat_pct', label: 'Graisse', unit: '%', color: '#f59e0b' },
  { key: 'visceral_fat', label: 'Viscérale', unit: '', color: '#ef4444' },
  { key: 'bmr_kcal', label: 'Métabolisme', unit: 'kcal', color: '#10b981' },
  { key: 'water_pct', label: 'Eau', unit: '%', color: '#38bdf8' },
  { key: 'protein_pct', label: 'Protéines', unit: '%', color: '#a855f7' },
  { key: 'muscle_kg', label: 'Muscle', unit: 'kg', color: '#22c55e' },
];

const metricForm = document.getElementById('metric-form');
const metricsBody = document.getElementById('metrics-body');
const metricsCount = document.getElementById('metrics-count');
const metricStatus = document.getElementById('metric-status');
const kpiGrid = document.getElementById('kpi-grid');

const mFields = {
  measured_on: document.getElementById('m-date'),
  weight_kg: document.getElementById('m-weight'),
  bmi: document.getElementById('m-bmi'),
  body_fat_pct: document.getElementById('m-fat'),
  visceral_fat: document.getElementById('m-visceral'),
  bmr_kcal: document.getElementById('m-bmr'),
  water_pct: document.getElementById('m-water'),
  protein_pct: document.getElementById('m-protein'),
  muscle_kg: document.getElementById('m-muscle'),
};

function setMetricStatus(msg, isError = false) {
  metricStatus.textContent = msg;
  metricStatus.className = `text-xs min-h-[1rem] ${isError ? 'text-red-400' : 'text-emerald-400'}`;
}

function resetMetricForm() {
  mFields.measured_on.value = todayISO();
  Object.entries(mFields).forEach(([k, el]) => {
    if (k !== 'measured_on') el.value = '';
  });
}

function renderKpis() {
  const latest = metrics[0] || {};
  const previous = metrics[1] || {};
  kpiGrid.innerHTML = '';

  METRIC_DEFS.forEach((def) => {
    const val = latest[def.key];
    const prev = previous[def.key];
    const delta =
      val !== null && val !== undefined && prev !== null && prev !== undefined
        ? Number((Number(val) - Number(prev)).toFixed(1))
        : null;

    const deltaHtml =
      delta === null
        ? '<span class="text-slate-500">—</span>'
        : delta > 0
          ? `<span class="text-amber-400">+${delta}</span>`
          : delta < 0
            ? `<span class="text-emerald-400">${delta}</span>`
            : '<span class="text-slate-400">0</span>';

    const active = selectedMetricKey === def.key;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `text-left rounded-xl p-3.5 border transition ${
      active
        ? 'bg-slate-800/90 border-blue-500/70 ring-1 ring-blue-500/30'
        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
    }`;
    btn.innerHTML = `
      <div class="text-[11px] text-slate-400">${def.label}</div>
      <div class="text-lg font-semibold text-white mt-0.5">
        ${val ?? '—'} <span class="text-xs font-normal text-slate-400">${val !== null && val !== undefined ? def.unit : ''}</span>
      </div>
      <div class="text-[11px] mt-1">Δ ${deltaHtml}</div>
    `;
    btn.addEventListener('click', () => {
      selectedMetricKey = def.key;
      renderKpis();
      renderMetricsChart();
    });
    kpiGrid.appendChild(btn);
  });
}

function renderMetricsChart() {
  const def = METRIC_DEFS.find((d) => d.key === selectedMetricKey) || METRIC_DEFS[0];
  const ordered = [...metrics].reverse();
  const labels = ordered.map((m) => m.measured_on);
  const values = ordered.map((m) => m[def.key]);

  const ctx = document.getElementById('metrics-chart').getContext('2d');
  if (metricsChart) metricsChart.destroy();

  metricsChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: `${def.label} (${def.unit})`,
          data: values,
          borderColor: def.color,
          backgroundColor: `${def.color}26`,
          tension: 0.25,
          fill: true,
          pointRadius: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: '#cbd5e1' } } },
      scales: {
        x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.1)' } },
        y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.1)' } },
      },
    },
  });
}

function renderMetricsTable() {
  metricsCount.textContent = `${metrics.length} mesure${metrics.length > 1 ? 's' : ''}`;
  metricsBody.innerHTML = '';

  metrics.forEach((m) => {
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-800/40';
    tr.innerHTML = `
      <td class="py-2.5 pr-3 whitespace-nowrap font-medium text-slate-200">${escapeHtml(m.measured_on)}</td>
      <td class="py-2.5 pr-3">${m.weight_kg ?? '—'}</td>
      <td class="py-2.5 pr-3">${m.bmi ?? '—'}</td>
      <td class="py-2.5 pr-3">${m.body_fat_pct ?? '—'}</td>
      <td class="py-2.5 pr-3">${m.visceral_fat ?? '—'}</td>
      <td class="py-2.5 pr-3">${m.bmr_kcal ?? '—'}</td>
      <td class="py-2.5 pr-3">${m.water_pct ?? '—'}</td>
      <td class="py-2.5 pr-3">${m.protein_pct ?? '—'}</td>
      <td class="py-2.5 pr-3">${m.muscle_kg ?? '—'}</td>
      <td class="py-2.5 text-right whitespace-nowrap space-x-2">
        <button type="button" data-m-edit="${escapeHtml(m.measured_on)}" class="px-2.5 py-1 rounded border border-slate-700 hover:bg-slate-800">Éditer</button>
        <button type="button" data-m-del="${escapeHtml(m.measured_on)}" class="px-2.5 py-1 rounded border border-red-500/40 text-red-300 hover:bg-red-500/10">Supprimer</button>
      </td>
    `;
    metricsBody.appendChild(tr);
  });
}

async function loadMetrics() {
  if (!currentUser) return;
  if (!mFields.measured_on.value) mFields.measured_on.value = todayISO();

  const { data, error } = await sb
    .from(METRICS_TABLE)
    .select('measured_on, weight_kg, bmi, body_fat_pct, visceral_fat, bmr_kcal, water_pct, protein_pct, muscle_kg')
    .order('measured_on', { ascending: false });

  if (error) {
    setMetricStatus(`Erreur chargement : ${error.message}`, true);
    return;
  }
  metrics = data || [];
  renderKpis();
  renderMetricsChart();
  renderMetricsTable();
}

document.getElementById('m-reset').addEventListener('click', () => {
  resetMetricForm();
  setMetricStatus('Formulaire réinitialisé.');
});

metricForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const numOrNull = (el) => (el.value === '' ? null : Number(el.value));
  const payload = {
    user_id: currentUser.id,
    measured_on: mFields.measured_on.value,
    weight_kg: numOrNull(mFields.weight_kg),
    bmi: numOrNull(mFields.bmi),
    body_fat_pct: numOrNull(mFields.body_fat_pct),
    visceral_fat: numOrNull(mFields.visceral_fat),
    bmr_kcal: numOrNull(mFields.bmr_kcal),
    water_pct: numOrNull(mFields.water_pct),
    protein_pct: numOrNull(mFields.protein_pct),
    muscle_kg: numOrNull(mFields.muscle_kg),
  };

  setMetricStatus('Enregistrement…');
  const { error } = await sb
    .from(METRICS_TABLE)
    .upsert(payload, { onConflict: 'user_id,measured_on' });

  if (error) {
    setMetricStatus(`Erreur sauvegarde : ${error.message}`, true);
    return;
  }
  setMetricStatus(`Mesure du ${payload.measured_on} enregistrée.`);
  await loadMetrics();
});

metricsBody.addEventListener('click', async (e) => {
  const editDate = e.target.closest('[data-m-edit]')?.dataset.mEdit;
  if (editDate) {
    const m = metrics.find((row) => row.measured_on === editDate);
    if (!m) return;
    Object.entries(mFields).forEach(([k, el]) => {
      el.value = m[k] ?? '';
    });
    setMetricStatus(`Édition de la mesure du ${editDate}.`);
    metricForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const delDate = e.target.closest('[data-m-del]')?.dataset.mDel;
  if (delDate && currentUser) {
    if (!confirm(`Supprimer la mesure du ${delDate} ?`)) return;
    const { error } = await sb
      .from(METRICS_TABLE)
      .delete()
      .eq('user_id', currentUser.id)
      .eq('measured_on', delDate);
    if (error) {
      setMetricStatus(`Erreur suppression : ${error.message}`, true);
      return;
    }
    setMetricStatus(`Mesure du ${delDate} supprimée.`);
    await loadMetrics();
  }
});

// ---------------------------------------------------------
// 3. Périodes spéciales (special_periods)
// ---------------------------------------------------------
const PERIODS_TABLE = 'special_periods';
let periods = [];

const CATEGORY_LABELS = {
  travel: 'Voyage',
  recovery: 'Récupération',
  cut: 'Sèche / Cut',
  other: 'Autre',
};

const periodForm = document.getElementById('period-form');
const periodsBody = document.getElementById('periods-body');
const periodsCount = document.getElementById('periods-count');
const periodStatus = document.getElementById('period-status');
const periodFilter = document.getElementById('period-filter');
const activePeriodBanner = document.getElementById('active-period-banner');

const pFields = {
  id: document.getElementById('p-id'),
  title: document.getElementById('p-title'),
  start_date: document.getElementById('p-start'),
  end_date: document.getElementById('p-end'),
  category: document.getElementById('p-category'),
  notes: document.getElementById('p-notes'),
};

function setPeriodStatus(msg, isError = false) {
  periodStatus.textContent = msg;
  periodStatus.className = `text-xs min-h-[1rem] ${isError ? 'text-red-400' : 'text-emerald-400'}`;
}

function resetPeriodForm() {
  pFields.id.value = '';
  pFields.title.value = '';
  pFields.start_date.value = todayISO();
  pFields.end_date.value = todayISO();
  pFields.category.value = 'other';
  pFields.notes.value = '';
}

function renderActivePeriodBanner() {
  const today = todayISO();
  const active = periods.find((p) => p.start_date <= today && p.end_date >= today);
  if (!active) {
    activePeriodBanner.classList.add('hidden');
    return;
  }
  activePeriodBanner.classList.remove('hidden');
  document.getElementById('active-period-text').textContent =
    `Période active aujourd'hui : ${active.title} (${CATEGORY_LABELS[active.category] || active.category})`;
  document.getElementById('active-period-dates').textContent = `${active.start_date} → ${active.end_date}`;
}

function renderPeriods() {
  const filter = periodFilter.value;
  const filtered = filter === 'all' ? periods : periods.filter((p) => p.category === filter);
  const today = todayISO();

  periodsCount.textContent = `${filtered.length} période${filtered.length > 1 ? 's' : ''}`;
  periodsBody.innerHTML = '';

  filtered.forEach((p) => {
    const isNow = p.start_date <= today && p.end_date >= today;
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-800/40';
    tr.innerHTML = `
      <td class="py-2.5 pr-3 font-medium text-slate-200">
        ${escapeHtml(p.title)}
        ${isNow ? '<span class="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">Actif</span>' : ''}
      </td>
      <td class="py-2.5 pr-3 whitespace-nowrap text-slate-300 font-mono">${escapeHtml(p.start_date)} → ${escapeHtml(p.end_date)}</td>
      <td class="py-2.5 pr-3 text-slate-300">${escapeHtml(CATEGORY_LABELS[p.category] || p.category)}</td>
      <td class="py-2.5 pr-3 text-slate-400">${escapeHtml(p.notes || '—')}</td>
      <td class="py-2.5 text-right whitespace-nowrap space-x-2">
        <button type="button" data-p-edit="${escapeHtml(p.id)}" class="px-2.5 py-1 rounded border border-slate-700 hover:bg-slate-800">Éditer</button>
        <button type="button" data-p-del="${escapeHtml(p.id)}" class="px-2.5 py-1 rounded border border-red-500/40 text-red-300 hover:bg-red-500/10">Supprimer</button>
      </td>
    `;
    periodsBody.appendChild(tr);
  });
}

async function loadPeriods() {
  if (!currentUser) return;
  if (!pFields.start_date.value) resetPeriodForm();

  const { data, error } = await sb
    .from(PERIODS_TABLE)
    .select('id, title, start_date, end_date, category, notes')
    .order('start_date', { ascending: false });

  if (error) {
    setPeriodStatus(`Erreur chargement : ${error.message}`, true);
    return;
  }
  periods = data || [];
  renderActivePeriodBanner();
  renderPeriods();
}

periodFilter.addEventListener('change', renderPeriods);

document.getElementById('p-reset').addEventListener('click', () => {
  resetPeriodForm();
  setPeriodStatus('Formulaire période réinitialisé.');
});

periodForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  if (pFields.end_date.value < pFields.start_date.value) {
    setPeriodStatus('La date de fin doit être supérieure ou égale à la date de début.', true);
    return;
  }

  const payload = {
    user_id: currentUser.id,
    title: pFields.title.value.trim(),
    start_date: pFields.start_date.value,
    end_date: pFields.end_date.value,
    category: pFields.category.value,
    notes: pFields.notes.value.trim() || null,
  };

  setPeriodStatus('Enregistrement…');
  let error;
  if (pFields.id.value) {
    ({ error } = await sb
      .from(PERIODS_TABLE)
      .update(payload)
      .eq('id', pFields.id.value)
      .eq('user_id', currentUser.id));
  } else {
    ({ error } = await sb.from(PERIODS_TABLE).insert(payload));
  }

  if (error) {
    setPeriodStatus(`Erreur sauvegarde : ${error.message}`, true);
    return;
  }

  resetPeriodForm();
  setPeriodStatus('Période enregistrée.');
  await loadPeriods();
});

periodsBody.addEventListener('click', async (e) => {
  const editId = e.target.closest('[data-p-edit]')?.dataset.pEdit;
  if (editId) {
    const p = periods.find((item) => String(item.id) === String(editId));
    if (!p) return;
    pFields.id.value = p.id;
    pFields.title.value = p.title;
    pFields.start_date.value = p.start_date;
    pFields.end_date.value = p.end_date;
    pFields.category.value = p.category || 'other';
    pFields.notes.value = p.notes || '';
    setPeriodStatus(`Édition de « ${p.title} ».`);
    periodForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const delId = e.target.closest('[data-p-del]')?.dataset.pDel;
  if (delId && currentUser) {
    if (!confirm('Supprimer cette période spéciale ?')) return;
    const { error } = await sb
      .from(PERIODS_TABLE)
      .delete()
      .eq('id', delId)
      .eq('user_id', currentUser.id);
    if (error) {
      setPeriodStatus(`Erreur suppression : ${error.message}`, true);
      return;
    }
    setPeriodStatus('Période supprimée.');
    await loadPeriods();
  }
});

// ---------------------------------------------------------
// 4. Logs quotidiens (daily_logs)
// ---------------------------------------------------------
const LOGS_TABLE = 'daily_logs';
let dailyLogs = [];

const SPORT_LABELS = {
  none: 'Repos',
  run: 'Course',
  strength: 'Renfo / Salle',
  other: 'Autre',
};

const logForm = document.getElementById('log-form');
const logsBody = document.getElementById('logs-body');
const logsCount = document.getElementById('logs-count');
const logsSummary = document.getElementById('logs-summary');
const logStatus = document.getElementById('log-status');

const lFields = {
  log_date: document.getElementById('l-date'),
  calories_kcal: document.getElementById('l-calories'),
  sport_type: document.getElementById('l-sport'),
  energy: document.getElementById('l-energy'),
  notes: document.getElementById('l-notes'),
};

function setLogStatus(msg, isError = false) {
  logStatus.textContent = msg;
  logStatus.className = `text-xs min-h-[1rem] ${isError ? 'text-red-400' : 'text-emerald-400'}`;
}

function resetLogForm() {
  lFields.log_date.value = todayISO();
  lFields.calories_kcal.value = '';
  lFields.sport_type.value = 'none';
  lFields.energy.value = '';
  lFields.notes.value = '';
}

function renderLogsSummary() {
  const recent = dailyLogs.slice(0, 7);
  const kcalVals = recent.map((l) => l.calories_kcal).filter((v) => v !== null && v !== undefined);
  const avgKcal = kcalVals.length
    ? Math.round(kcalVals.reduce((a, b) => a + Number(b), 0) / kcalVals.length)
    : null;
  const activeSessions = recent.filter((l) => l.sport_type && l.sport_type !== 'none').length;

  logsSummary.textContent =
    `7 derniers logs : moyenne ${avgKcal ? `${avgKcal} kcal` : '—'} • ${activeSessions} séance(s) active(s).`;
}

function renderLogs() {
  logsCount.textContent = `${dailyLogs.length} log${dailyLogs.length > 1 ? 's' : ''}`;
  logsBody.innerHTML = '';

  dailyLogs.forEach((l) => {
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-800/40';
    tr.innerHTML = `
      <td class="py-2.5 pr-3 whitespace-nowrap font-medium text-slate-200">${escapeHtml(l.log_date)}</td>
      <td class="py-2.5 pr-3">${l.calories_kcal ?? '—'} kcal</td>
      <td class="py-2.5 pr-3 text-slate-300">${escapeHtml(SPORT_LABELS[l.sport_type] || l.sport_type)}</td>
      <td class="py-2.5 pr-3">${l.energy ? `${l.energy}/5` : '—'}</td>
      <td class="py-2.5 pr-3 text-slate-400">${escapeHtml(l.notes || '—')}</td>
      <td class="py-2.5 text-right whitespace-nowrap space-x-2">
        <button type="button" data-l-edit="${escapeHtml(l.log_date)}" class="px-2.5 py-1 rounded border border-slate-700 hover:bg-slate-800">Éditer</button>
        <button type="button" data-l-del="${escapeHtml(l.log_date)}" class="px-2.5 py-1 rounded border border-red-500/40 text-red-300 hover:bg-red-500/10">Supprimer</button>
      </td>
    `;
    logsBody.appendChild(tr);
  });
}

async function loadDailyLogs() {
  if (!currentUser) return;
  if (!lFields.log_date.value) lFields.log_date.value = todayISO();

  const { data, error } = await sb
    .from(LOGS_TABLE)
    .select('log_date, calories_kcal, sport_type, energy, notes')
    .order('log_date', { ascending: false });

  if (error) {
    setLogStatus(`Erreur chargement : ${error.message}`, true);
    return;
  }
  dailyLogs = data || [];
  renderLogsSummary();
  renderLogs();
}

document.getElementById('l-reset').addEventListener('click', () => {
  resetLogForm();
  setLogStatus('Formulaire log réinitialisé.');
});

logForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const payload = {
    user_id: currentUser.id,
    log_date: lFields.log_date.value,
    calories_kcal: lFields.calories_kcal.value === '' ? null : Number(lFields.calories_kcal.value),
    sport_type: lFields.sport_type.value,
    energy: lFields.energy.value === '' ? null : Number(lFields.energy.value),
    notes: lFields.notes.value.trim() || null,
  };

  setLogStatus('Enregistrement…');
  const { error } = await sb
    .from(LOGS_TABLE)
    .upsert(payload, { onConflict: 'user_id,log_date' });

  if (error) {
    setLogStatus(`Erreur sauvegarde : ${error.message}`, true);
    return;
  }

  setLogStatus(`Log du ${payload.log_date} enregistré.`);
  await loadDailyLogs();
});

logsBody.addEventListener('click', async (e) => {
  const editDate = e.target.closest('[data-l-edit]')?.dataset.lEdit;
  if (editDate) {
    const l = dailyLogs.find((item) => item.log_date === editDate);
    if (!l) return;
    lFields.log_date.value = l.log_date;
    lFields.calories_kcal.value = l.calories_kcal ?? '';
    lFields.sport_type.value = l.sport_type || 'none';
    lFields.energy.value = l.energy ?? '';
    lFields.notes.value = l.notes || '';
    setLogStatus(`Édition du log du ${editDate}.`);
    logForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const delDate = e.target.closest('[data-l-del]')?.dataset.lDel;
  if (delDate && currentUser) {
    if (!confirm(`Supprimer le log du ${delDate} ?`)) return;
    const { error } = await sb
      .from(LOGS_TABLE)
      .delete()
      .eq('user_id', currentUser.id)
      .eq('log_date', delDate);
    if (error) {
      setLogStatus(`Erreur suppression : ${error.message}`, true);
      return;
    }
    setLogStatus(`Log du ${delDate} supprimé.`);
    await loadDailyLogs();
  }
});

// ---------------------------------------------------------
// Boot
// ---------------------------------------------------------
applyDeviceBackdrop();
refreshIcons();

sb.auth.onAuthStateChange(async (_event, session) => {
  if (session?.user) {
    await showApp(session.user);
  } else {
    showAuth();
  }
});

const { data: { session } } = await sb.auth.getSession();
if (session?.user) {
  await showApp(session.user);
} else {
  showAuth();
}
