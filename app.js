// =========================================================
// RB.OS — Configuration Supabase
// À récupérer dans : Supabase -> Project Settings -> API
// =========================================================
const SUPABASE_URL = 'https://dwzcomdlphgsfqrcqlph.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_2kp8HNiHhqWJ5eMT0PeJtQ_bLkr1Ysu';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Baseline confirmée du 15/12/2026
const BASELINE_2026_12_15 = {
  measured_date: '2026-12-15',
  weight_kg: 103.3,
  bmi: 33.7,
  body_fat_pct: 34.7,
  water_pct: 46.5,
  protein_pct: 15.3,
  bmr_kcal: 1950,
  visceral_fat: 15,
  muscle_kg: 63.96,
};

const METRICS = [
  { key: 'weight_kg', label: 'Poids', unit: 'kg' },
  { key: 'bmi', label: 'IMC', unit: '' },
  { key: 'body_fat_pct', label: 'Graisse', unit: '%' },
  { key: 'water_pct', label: 'Eau', unit: '%' },
  { key: 'protein_pct', label: 'Protéines', unit: '%' },
  { key: 'bmr_kcal', label: 'Métabolisme', unit: 'kcal' },
  { key: 'visceral_fat', label: 'Viscérale', unit: '' },
  { key: 'muscle_kg', label: 'Muscle', unit: 'kg' },
];

// État local
let currentUser = null;
let rows = [];
let activeMetric = 'weight_kg';
let chartInstance = null;

// Sélecteurs DOM
const authScreen = document.getElementById('auth-screen');
const appScreen = document.getElementById('app-screen');
const loginForm = document.getElementById('login-form');
const authError = document.getElementById('auth-error');
const userEmailEl = document.getElementById('user-email');
const lastUpdatedEl = document.getElementById('last-updated');
const metricsGrid = document.getElementById('metrics-grid');
const chartTitle = document.getElementById('chart-title');
const chartCount = document.getElementById('chart-count');
const formStatus = document.getElementById('form-status');

// Champs formulaire
const fields = {
  date: document.getElementById('f-date'),
  weight_kg: document.getElementById('f-weight'),
  bmi: document.getElementById('f-bmi'),
  body_fat_pct: document.getElementById('f-fat'),
  water_pct: document.getElementById('f-water'),
  protein_pct: document.getElementById('f-protein'),
  bmr_kcal: document.getElementById('f-bmr'),
  visceral_fat: document.getElementById('f-visceral'),
  muscle_kg: document.getElementById('f-muscle'),
};

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function setStatus(msg, isError = false) {
  formStatus.textContent = msg;
  formStatus.className = `text-xs mt-3 ${isError ? 'text-red-400' : 'text-emerald-400'}`;
}

function fillForm(data) {
  fields.date.value = data.measured_date || todayISO();
  fields.weight_kg.value = data.weight_kg ?? '';
  fields.bmi.value = data.bmi ?? '';
  fields.body_fat_pct.value = data.body_fat_pct ?? '';
  fields.water_pct.value = data.water_pct ?? '';
  fields.protein_pct.value = data.protein_pct ?? '';
  fields.bmr_kcal.value = data.bmr_kcal ?? '';
  fields.visceral_fat.value = data.visceral_fat ?? '';
  fields.muscle_kg.value = data.muscle_kg ?? '';
}

function resetForm() {
  fillForm({ measured_date: todayISO() });
  setStatus('Formulaire remis à zéro.');
}

function renderCards() {
  const latest = rows.length ? rows[rows.length - 1] : null;
  metricsGrid.innerHTML = '';

  METRICS.forEach((m) => {
    const val = latest ? latest[m.key] : null;
    const isActive = m.key === activeMetric;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'text-left p-4 rounded-2xl border transition',
      isActive
        ? 'bg-blue-600/15 border-blue-500 ring-1 ring-blue-500'
        : 'bg-slate-900 border-slate-800 hover:border-slate-700',
    ].join(' ');

    btn.innerHTML = `
      <div class="text-xs text-slate-400 mb-1">${m.label}</div>
      <div class="text-2xl font-bold tracking-tight">
        ${val !== null && val !== undefined ? val : '—'}
        <span class="text-xs font-normal text-slate-400">${val !== null && val !== undefined ? m.unit : ''}</span>
      </div>
    `;

    btn.addEventListener('click', () => {
      activeMetric = m.key;
      renderCards();
      renderChart();
    });

    metricsGrid.appendChild(btn);
  });
}

function renderChart() {
  const meta = METRICS.find((m) => m.key === activeMetric);
  chartTitle.textContent = `Évolution : ${meta.label} ${meta.unit ? `(${meta.unit})` : ''}`;
  chartCount.textContent = `${rows.length} mesure${rows.length > 1 ? 's' : ''}`;

  const labels = rows.map((r) => r.measured_date);
  const data = rows.map((r) => r[activeMetric]);

  const ctx = document.getElementById('metrics-chart').getContext('2d');
  if (chartInstance) chartInstance.destroy();

  chartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: meta.label,
          data,
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.15)',
          tension: 0.3,
          fill: true,
          pointRadius: 5,
          pointHoverRadius: 7,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.1)' } },
        y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(148,163,184,0.1)' } },
      },
    },
  });
}

const historyBody = document.getElementById('history-body');
const historyCount = document.getElementById('history-count');

function renderHistory() {
  historyCount.textContent = `${rows.length} ligne${rows.length > 1 ? 's' : ''}`;
  historyBody.innerHTML = '';

  // Affichage du plus récent au plus ancien pour l'édition rapide
  [...rows].reverse().forEach((r) => {
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-800/40';
    tr.innerHTML = `
      <td class="py-2.5 pr-3 font-medium text-slate-200">${r.measured_date}</td>
      <td class="py-2.5 pr-3">${r.weight_kg ?? '—'} kg</td>
      <td class="py-2.5 pr-3">${r.muscle_kg ?? '—'} kg</td>
      <td class="py-2.5 pr-3">${r.body_fat_pct ?? '—'} %</td>
      <td class="py-2.5 pr-3">${r.bmi ?? '—'}</td>
      <td class="py-2.5 text-right space-x-2">
        <button type="button" data-edit="${r.measured_date}" class="px-2.5 py-1 rounded border border-slate-700 hover:bg-slate-800">
          Éditer
        </button>
        <button type="button" data-del="${r.measured_date}" class="px-2.5 py-1 rounded border border-red-500/40 text-red-300 hover:bg-red-500/10">
          Supprimer
        </button>
      </td>
    `;
    historyBody.appendChild(tr);
  });
}

  // Gestion des periodes speciales
const PERIODS_TABLE = 'special_periods';
let periods = [];

const periodForm = document.getElementById('period-form');
const periodsBody = document.getElementById('periods-body');
const periodsCount = document.getElementById('periods-count');
const periodStatus = document.getElementById('period-status');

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
  periodStatus.className = `text-xs ${isError ? 'text-red-400' : 'text-emerald-400'}`;
}

function resetPeriodForm() {
  pFields.id.value = '';
  pFields.title.value = '';
  pFields.start_date.value = '';
  pFields.end_date.value = '';
  pFields.category.value = 'travel';
  pFields.notes.value = '';
}

function renderPeriods() {
  periodsCount.textContent = `${periods.length} période${periods.length > 1 ? 's' : ''}`;
  periodsBody.innerHTML = '';

  periods.forEach((p) => {
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-800/40';
    tr.innerHTML = `
      <td class="py-2.5 pr-3 whitespace-nowrap text-slate-200">${p.start_date} → ${p.end_date}</td>
      <td class="py-2.5 pr-3 font-medium text-slate-100">${p.title}</td>
      <td class="py-2.5 pr-3 text-slate-400">${p.category || '—'}</td>
      <td class="py-2.5 pr-3 text-slate-400">${p.notes || '—'}</td>
      <td class="py-2.5 text-right whitespace-nowrap space-x-2">
        <button type="button" data-p-edit="${p.id}" class="px-2.5 py-1 rounded border border-slate-700 hover:bg-slate-800">Éditer</button>
        <button type="button" data-p-del="${p.id}" class="px-2.5 py-1 rounded border border-red-500/40 text-red-300 hover:bg-red-500/10">Supprimer</button>
      </td>
    `;
    periodsBody.appendChild(tr);
  });
}

async function loadPeriods() {
  if (!currentUser) return;
  const { data, error } = await sb
    .from(PERIODS_TABLE)
    .select('id, title, start_date, end_date, category, notes')
    .order('start_date', { ascending: false });

  if (error) {
    setPeriodStatus(`Erreur chargement : ${error.message}`, true);
    return;
  }
  periods = data || [];
  renderPeriods();
}

document.getElementById('p-cancel').addEventListener('click', () => {
  resetPeriodForm();
  setPeriodStatus('Formulaire période réinitialisé.');
});

periodForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  if (pFields.end_date.value < pFields.start_date.value) {
    setPeriodStatus('La date de fin doit être >= à la date de début.', true);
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

  const existingId = pFields.id.value;
  const query = existingId
    ? sb.from(PERIODS_TABLE).update(payload).eq('id', existingId).eq('user_id', currentUser.id)
    : sb.from(PERIODS_TABLE).insert(payload);

  const { error } = await query;
  if (error) {
    setPeriodStatus(`Erreur sauvegarde : ${error.message}`, true);
    return;
  }

  resetPeriodForm();
  setPeriodStatus(existingId ? 'Période mise à jour.' : 'Période ajoutée.');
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
    setPeriodStatus(`Édition de "${p.title}".`);
    periodForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const delId = e.target.closest('[data-p-del]')?.dataset.pDel;
  if (delId && currentUser) {
    if (!confirm('Supprimer cette période ?')) return;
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

historyBody.addEventListener('click', async (e) => {
  const editDate = e.target.closest('[data-edit]')?.dataset.edit;
  if (editDate) {
    const found = rows.find((r) => r.measured_date === editDate);
    if (found) {
      fillForm(found);
      setStatus(`Pesée du ${editDate} chargée dans le formulaire (Enregistrer fera un upsert).`);
      document.getElementById('metric-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return;
  }

  const delDate = e.target.closest('[data-del]')?.dataset.del;
  if (delDate && currentUser) {
    if (!confirm(`Supprimer la pesée du ${delDate} ?`)) return;
    setStatus(`Suppression du ${delDate}…`);
    const { error } = await sb
      .from('body_metrics')
      .delete()
      .eq('user_id', currentUser.id)
      .eq('measured_date', delDate);

    if (error) {
      setStatus(`Erreur suppression : ${error.message}`, true);
      return;
    }
    setStatus(`Pesée du ${delDate} supprimée.`);
    await loadMetrics();
  }
});

async function loadMetrics() {
  lastUpdatedEl.textContent = 'Chargement depuis Supabase…';
  const { data, error } = await sb
    .from('body_metrics')
    .select('measured_date, weight_kg, bmi, body_fat_pct, water_pct, protein_pct, bmr_kcal, visceral_fat, muscle_kg')
    .order('measured_date', { ascending: true });

  if (error) {
    lastUpdatedEl.textContent = `Erreur : ${error.message}`;
    return;
  }

  rows = data || [];
  if (rows.length > 0) {
    const last = rows[rows.length - 1];
    lastUpdatedEl.textContent = `Dernière pesée enregistrée : ${last.measured_date}`;
    fillForm(last);
  } else {
    lastUpdatedEl.textContent = 'Aucune pesée en base.';
    fillForm({ measured_date: todayISO() });
  }

  renderCards();
  renderChart();
  renderHistory();
}

function showApp(user) {
  currentUser = user;
  userEmailEl.textContent = user.email || '';
  authScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');
  loadMetrics();
  loadPeriods();
}

function showAuth() {
  currentUser = null;
  appScreen.classList.add('hidden');
  authScreen.classList.remove('hidden');
}

// =========================================================
// Événements
// =========================================================
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.classList.add('hidden');

  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    authError.textContent = error.message;
    authError.classList.remove('hidden');
    return;
  }
  showApp(data.user);
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await sb.auth.signOut();
  showAuth();
});

document.getElementById('btn-refresh').addEventListener('click', loadMetrics);
document.getElementById('btn-reset-form').addEventListener('click', resetForm);
document.getElementById('btn-load-baseline').addEventListener('click', () => {
  fillForm(BASELINE_2026_12_15);
  setStatus('Baseline du 15/12/2026 chargée dans le formulaire.');
});

document.getElementById('metric-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const payload = {
    user_id: currentUser.id,
    measured_date: fields.date.value,
    weight_kg: Number(fields.weight_kg.value),
    bmi: fields.bmi.value ? Number(fields.bmi.value) : null,
    body_fat_pct: fields.body_fat_pct.value ? Number(fields.body_fat_pct.value) : null,
    water_pct: fields.water_pct.value ? Number(fields.water_pct.value) : null,
    protein_pct: fields.protein_pct.value ? Number(fields.protein_pct.value) : null,
    bmr_kcal: fields.bmr_kcal.value ? Number(fields.bmr_kcal.value) : null,
    visceral_fat: fields.visceral_fat.value ? Number(fields.visceral_fat.value) : null,
    muscle_kg: fields.muscle_kg.value ? Number(fields.muscle_kg.value) : null,
  };

  setStatus('Enregistrement en cours…');
  const { error } = await sb
    .from('body_metrics')
    .upsert(payload, { onConflict: 'user_id,measured_date' });

  if (error) {
    setStatus(`Erreur : ${error.message}`, true);
    return;
  }

  setStatus(`Pesée du ${payload.measured_date} enregistrée.`);
  await loadMetrics();
});

// Vérification de session au chargement
(async function init() {
  const { data } = await sb.auth.getSession();
  if (data.session && data.session.user) {
    showApp(data.session.user);
  } else {
    showAuth();
  }
})();
