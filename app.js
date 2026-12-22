// =====================================================
// V5.1 RB.OS — Dynamic Supabase Client + Daily 10-Hadith Loop + Weight Goals
// =====================================================
const SUPABASE_URL = 'https://dwzcomdlphgsfqrcqlph.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_2kp8HNiHhqWJ5eMT0PeJtQ_bLkr1Ysu';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const THEME_KEY = 'rb_os_theme_pref';
const TARGETS_KEY = 'rb_os_targets_v2';
const HADITH_LOOP_KEY = 'rb_os_hadiths_10_v2';

const DEFAULT_TARGETS = {
  kcal: 2000,
  protein: 165,
  carbs: 210,
  fat: 55,
  water: 2.0,
  renfoWeekly: 3,
  courseWeekly: 3,
  monthlyKm: 60,
};

const BODY_METRICS = [
  { key: 'weight',   label: 'Poids',               unit: 'kg',   color: '#10b981' },
  { key: 'bmr',      label: 'Métabolisme de base', unit: 'kcal', color: '#6366f1' },
  { key: 'fat',      label: 'Graisse corporelle',  unit: '%',    color: '#f59e0b' },
  { key: 'muscle',   label: 'Masse musculaire',    unit: 'kg',   color: '#06b6d4' },
  { key: 'visceral', label: 'Graisse viscérale',   unit: '',     color: '#ef4444' },
  { key: 'bmi',      label: 'IMC',                 unit: '',     color: '#8b5cf6' },
  { key: 'water',    label: 'Eau corporelle',      unit: '%',    color: '#0ea5e9' },
  { key: 'protein',  label: 'Protéines',           unit: '%',    color: '#14b8a6' },
];

const NAV_ITEMS = [
  { id: 'home', label: 'Accueil', icon: 'home' },
  { id: 'agenda', label: 'Agenda', icon: 'calendar' },
  { id: 'daily', label: 'Quotidien', icon: 'check-circle-2' },
  { id: 'sport', label: 'Sport', icon: 'activity' },
  { id: 'body', label: 'Poids & Compo', icon: 'trending-down' },
  { id: 'goals', label: 'Objectifs', icon: 'target' },
  { id: 'settings', label: 'Paramètres', icon: 'settings' },
];

let currentThemePref = localStorage.getItem(THEME_KEY) || 'system';
let currentUser = null;
let currentView = 'home';
let selectedMetric = 'weight';
let calendarMonth = new Date();
calendarMonth.setDate(1);

let targets = loadTargets();
let dailyLogs = {};
let workouts = [];
let specialPeriods = [];
let bodyComp = [];
let weightGoals = [];
let dailyHadiths = [];
let hadithIndex = 0;

function todayISO() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function formatShortDateFR(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

function loadTargets() {
  try {
    return { ...DEFAULT_TARGETS, ...(JSON.parse(localStorage.getItem(TARGETS_KEY)) || {}) };
  } catch {
    return { ...DEFAULT_TARGETS };
  }
}

function saveTargets() {
  localStorage.setItem(TARGETS_KEY, JSON.stringify(targets));
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = 'surface px-4 py-2.5 rounded-xl text-xs font-medium text-theme-primary flex items-center gap-2 fade-in pointer-events-auto';
  toast.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500"></span>${message}`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 2600);
}

function getNextWeightGoal(currentWeight) {
  if (!weightGoals.length || currentWeight == null) return null;
  const sorted = [...weightGoals].sort((a, b) => b.targetKg - a.targetKg);
  const next = sorted.find((g) => g.targetKg < currentWeight);
  return next || sorted[sorted.length - 1];
}

// =====================================================
// THEME ENGINE
// =====================================================
function applyTheme(pref) {
  currentThemePref = pref;
  localStorage.setItem(THEME_KEY, pref);
  const isDark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', isDark);

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    const active = btn.dataset.themeChoice === pref;
    btn.classList.toggle('bg-emerald-500/15', active);
    btn.classList.toggle('text-emerald-500', active);
    btn.classList.toggle('font-medium', active);
    btn.classList.toggle('text-theme-secondary', !active);
  });

  if (window.activeChart && currentView === 'body') {
    window.activeChart.destroy();
    renderBodyChart();
  }
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (currentThemePref === 'system') applyTheme('system');
});

document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.themeChoice));
});

document.getElementById('mobile-theme-cycle').addEventListener('click', () => {
  const order = ['system', 'light', 'dark'];
  const next = order[(order.indexOf(currentThemePref) + 1) % order.length];
  applyTheme(next);
  showToast(`Thème : ${next === 'system' ? 'Système' : next === 'light' ? 'Clair' : 'Sombre'}`);
});

// =====================================================
// AUTH & SYNC
// =====================================================
function openLockModal() {
  const modal = document.getElementById('lock-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.getElementById('auth-user-label').textContent = currentUser ? `Connecté : ${currentUser.email}` : 'Déconnecté';
  document.getElementById('auth-modal-status').textContent = '';
}

function closeLockModal() {
  const modal = document.getElementById('lock-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function handleSupabaseLogin(e) {
  e.preventDefault();
  const statusEl = document.getElementById('auth-modal-status');
  statusEl.textContent = 'Connexion…';
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;

  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    statusEl.textContent = `Erreur : ${error.message}`;
    return;
  }
  closeLockModal();
  showToast('Session Supabase active');
}

async function handleSupabaseLogout() {
  await sb.auth.signOut();
  closeLockModal();
  showToast('Déconnecté');
}

function parseNotesMeta(notes) {
  if (!notes) return {};
  try {
    const parsed = JSON.parse(notes);
    return parsed && typeof parsed === 'object' ? parsed : { text: notes };
  } catch {
    return { text: notes };
  }
}

async function loadDailyHadithLoop(force = false) {
  const today = todayISO();
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(HADITH_LOOP_KEY) || 'null');
      if (cached && cached.date === today && Array.isArray(cached.items) && cached.items.length) {
        dailyHadiths = cached.items;
        hadithIndex = 0;
        return;
      }
    } catch {}
  }

  const { data, error } = await sb.rpc('get_random_hadiths', { p_limit: 10 });
  if (!error && Array.isArray(data) && data.length) {
    dailyHadiths = data.slice(0, 10);
    hadithIndex = 0;
    localStorage.setItem(HADITH_LOOP_KEY, JSON.stringify({ date: today, items: dailyHadiths }));
  }
}

async function syncFromSupabase() {
  if (!currentUser) {
    dailyLogs = {};
    workouts = [];
    specialPeriods = [];
    bodyComp = [];
    weightGoals = [];
    dailyHadiths = [];
    renderView();
    lucide.createIcons();
    return;
  }

  const [mRes, lRes, pRes, gRes] = await Promise.all([
    sb.from('body_metrics')
      .select('measured_on, weight_kg, bmi, body_fat_pct, visceral_fat, bmr_kcal, water_pct, protein_pct, muscle_kg')
      .order('measured_on', { ascending: true }),
    sb.from('daily_logs')
      .select('log_date, calories_kcal, sport_type, energy, notes')
      .order('log_date', { ascending: false }),
    sb.from('special_periods')
      .select('id, title, start_date, end_date, category, notes')
      .order('start_date', { ascending: false }),
    sb.from('weight_goals')
      .select('label, target_kg, is_final')
      .order('target_kg', { ascending: false }),
  ]);

  if (!mRes.error) {
    bodyComp = (mRes.data || []).map((r) => ({
      date: r.measured_on,
      weight: Number(r.weight_kg ?? 0),
      bmr: Number(r.bmr_kcal ?? 0),
      fat: Number(r.body_fat_pct ?? 0),
      muscle: Number(r.muscle_kg ?? 0),
      visceral: Number(r.visceral_fat ?? 0),
      bmi: Number(r.bmi ?? 0),
      water: Number(r.water_pct ?? 0),
      protein: Number(r.protein_pct ?? 0),
    }));
  }

  if (!lRes.error) {
    const map = {};
    const parsedWorkouts = [];
    (lRes.data || []).forEach((row) => {
      const meta = parseNotesMeta(row.notes);
      map[row.log_date] = {
        kcal: Number(row.calories_kcal ?? 0),
        protein: Number(meta.protein ?? 0),
        carbs: Number(meta.carbs ?? 0),
        fat: Number(meta.fat ?? 0),
        water: Number(meta.water ?? 0),
        prayers: Number(meta.prayers ?? 0),
        reading: Number(meta.reading ?? 0),
        adhkar: Boolean(meta.adhkar),
        gratitude: meta.gratitude || meta.text || '',
        targetsSnapshot: meta.targetsSnapshot || { ...targets },
      };

      if (row.sport_type && row.sport_type !== 'none') {
        const typeLabel = row.sport_type === 'run' ? 'Course' : row.sport_type === 'strength' ? 'Renfo' : 'Mobilité';
        parsedWorkouts.push({
          id: row.log_date,
          date: row.log_date,
          type: typeLabel,
          feeling: Number(row.energy ?? 3),
          comment: meta.workoutComment || meta.text || '',
        });
      }
    });
    dailyLogs = map;
    workouts = parsedWorkouts;
  }

  if (!pRes.error) {
    specialPeriods = pRes.data || [];
  }

  if (!gRes.error) {
    weightGoals = (gRes.data || []).map((g) => ({
      label: g.label,
      targetKg: Number(g.target_kg),
      isFinal: Boolean(g.is_final),
    }));
  }

  await loadDailyHadithLoop(false);
  renderView();
  lucide.createIcons();
}

function cycleHadith(delta) {
  if (!dailyHadiths.length) return;
  hadithIndex = (hadithIndex + delta + dailyHadiths.length) % dailyHadiths.length;
  renderView();
  lucide.createIcons();
}

async function redrawHadithLoop() {
  await loadDailyHadithLoop(true);
  showToast('Nouveau tirage de 10 hadiths');
  renderView();
  lucide.createIcons();
}

// =====================================================
// NAVIGATION
// =====================================================
function renderNav() {
  const desktopNav = document.getElementById('desktop-nav');
  desktopNav.innerHTML = NAV_ITEMS.map((item) => `
    <button onclick="navigate('${item.id}')" class="nav-btn w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm ${currentView === item.id ? 'active' : ''}">
      <i data-lucide="${item.icon}" class="w-4 h-4"></i>
      <span>${item.label}</span>
    </button>
  `).join('');

  const mobileIds = ['home', 'agenda', 'daily', 'sport', 'body'];
  const mobileNav = document.getElementById('mobile-nav');
  mobileNav.innerHTML = mobileIds.map((id) => {
    const item = NAV_ITEMS.find((n) => n.id === id);
    const active = currentView === item.id;
    return `
      <button onclick="navigate('${item.id}')" class="flex flex-col items-center gap-1 px-3 py-1 rounded-xl transition ${active ? 'text-emerald-500 font-medium' : 'text-theme-muted'}">
        <i data-lucide="${item.icon}" class="w-5 h-5"></i>
        <span class="text-[10px]">${id === 'body' ? 'Poids' : item.label}</span>
      </button>
    `;
  }).join('');

  const pill = document.getElementById('auth-pill');
  if (pill) {
    pill.textContent = currentUser ? 'Connecté' : 'Login';
    pill.className = currentUser
      ? 'text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500 font-medium'
      : 'text-[10px] px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-400 font-medium';
  }
}

function navigate(view) {
  currentView = view;
  renderNav();
  renderView();
  lucide.createIcons();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function getWeeklyCounts() {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  const weekWorkouts = workouts.filter((w) => w.date >= cutoff);
  return {
    renfo: weekWorkouts.filter((w) => w.type === 'Renfo').length,
    course: weekWorkouts.filter((w) => w.type === 'Course').length,
  };
}

// =====================================================
// VIEWS
// =====================================================
function renderView() {
  const container = document.getElementById('app-content');
  if (window.activeChart) {
    window.activeChart.destroy();
    window.activeChart = null;
  }

  if (!currentUser) {
    container.innerHTML = `
      <div class="surface rounded-3xl p-8 max-w-md mx-auto mt-10 text-center space-y-4 fade-in">
        <h1 class="text-xl font-semibold text-theme-primary">Connexion requise</h1>
        <p class="text-sm text-theme-secondary">Connecte-toi à ton compte Supabase pour charger tes données RB.OS et la boucle des 10 hadiths.</p>
        <button onclick="openLockModal()" class="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">
          Ouvrir la connexion
        </button>
      </div>
    `;
    return;
  }

  if (currentView === 'home') renderHome(container);
  else if (currentView === 'agenda') renderAgenda(container);
  else if (currentView === 'daily') renderDaily(container);
  else if (currentView === 'sport') renderSport(container);
  else if (currentView === 'body') renderBody(container);
  else if (currentView === 'goals') renderGoals(container);
  else if (currentView === 'settings') renderSettings(container);
}

function renderHome(container) {
  const today = todayISO();
  const todayLog = dailyLogs[today] || { kcal: 0, water: 0, targetsSnapshot: targets };
  const kcalTarget = todayLog.targetsSnapshot?.kcal || targets.kcal;
  const kcalPct = Math.min(100, Math.round((todayLog.kcal / (kcalTarget || 1)) * 100));
  const weekly = getWeeklyCounts();
  const latestBody = bodyComp[bodyComp.length - 1];
  const firstBody = bodyComp[0];
  const deltaStart = latestBody && firstBody ? (latestBody.weight - firstBody.weight).toFixed(1) : '0.0';

  const nextGoal = latestBody ? getNextWeightGoal(latestBody.weight) : null;
  const deltaToNext = latestBody && nextGoal
    ? (latestBody.weight - nextGoal.targetKg).toFixed(1)
    : null;
  const finalGoal = weightGoals.find((g) => g.isFinal) || { targetKg: 89 };

  const hadith = dailyHadiths[hadithIndex % (dailyHadiths.length || 1)];
  const counterLabel = dailyHadiths.length ? `${hadithIndex + 1}/${dailyHadiths.length}` : '0/10';

  container.innerHTML = `
    <div class="space-y-8 fade-in">
      <div class="pt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div class="text-xs font-medium uppercase tracking-widest text-theme-muted">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
          <h1 class="text-3xl sm:text-4xl font-semibold tracking-tight text-theme-primary mt-2">Bonjour, Rabii</h1>
        </div>
        <button onclick="syncFromSupabase()" class="px-3.5 py-2 rounded-xl surface text-xs font-medium text-theme-secondary hover:text-theme-primary transition flex items-center gap-1.5">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Synchroniser
        </button>
      </div>

      <!-- Daily 10-Hadith Loop Card -->
      <div class="surface rounded-3xl p-6 sm:p-8 relative overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
          <span class="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500">
            <i data-lucide="sparkles" class="w-3 h-3"></i>
            <span dir="rtl" class="font-arabic text-xs leading-none">حديث اليوم</span>
            <span>• ${formatShortDateFR(today)} • ${counterLabel}</span>
          </span>
          <div class="flex items-center gap-1.5">
            <button onclick="cycleHadith(-1)" class="px-2.5 py-1 rounded-lg surface-subtle text-xs text-theme-secondary hover:text-theme-primary">Préc.</button>
            <button onclick="cycleHadith(1)" class="px-2.5 py-1 rounded-lg surface-subtle text-xs text-theme-secondary hover:text-theme-primary">Suivant</button>
            <button onclick="redrawHadithLoop()" class="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-500 text-xs font-medium">Nouveau tirage</button>
          </div>
        </div>

        <div dir="rtl" class="text-right py-1">
          <p class="font-arabic text-2xl sm:text-[1.75rem] font-normal text-theme-primary leading-loose">
            ${hadith ? `« ${hadith.arabic} »` : 'Aucun hadith chargé.'}
          </p>
        </div>

        <div class="mt-5 pt-4 border-t border-theme flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="text-theme-secondary font-medium">${hadith?.topic || 'Tirage quotidien (10 max)'}</span>
          <span dir="rtl" class="font-arabic text-sm text-theme-muted">${hadith?.source || ''}</span>
        </div>
      </div>

      <!-- 3 Core KPI Cards -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div onclick="navigate('daily')" class="surface rounded-2xl p-6 cursor-pointer hover:border-emerald-500/40 transition flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-theme-secondary">Nutrition du jour</span>
            <i data-lucide="utensils" class="w-4 h-4 text-theme-muted"></i>
          </div>
          <div class="mt-4">
            <div class="flex items-baseline gap-1.5">
              <span class="text-3xl font-semibold tracking-tight text-theme-primary">${todayLog.kcal}</span>
              <span class="text-xs text-theme-muted">/ ${kcalTarget} kcal</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-black/5 dark:bg-white/10 mt-3 overflow-hidden">
              <div class="h-full rounded-full bg-emerald-500 transition-all" style="width:${kcalPct}%"></div>
            </div>
          </div>
          <div class="mt-4 pt-3 border-t border-theme flex items-center justify-between text-xs text-theme-secondary">
            <span class="flex items-center gap-1.5"><i data-lucide="droplets" class="w-3.5 h-3.5 text-sky-500"></i> ${Number(todayLog.water || 0).toFixed(1)} L / ${Number(targets.water).toFixed(1)} L</span>
            <span class="text-emerald-500 font-medium">${kcalPct}%</span>
          </div>
        </div>

        <div onclick="navigate('sport')" class="surface rounded-2xl p-6 cursor-pointer hover:border-emerald-500/40 transition flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-theme-secondary">Sport (7 jours)</span>
            <i data-lucide="activity" class="w-4 h-4 text-theme-muted"></i>
          </div>
          <div class="mt-4 space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-sm text-theme-secondary">Renforcement</span>
              <span class="text-sm font-semibold text-theme-primary">${weekly.renfo} / ${targets.renfoWeekly}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-sm text-theme-secondary">Course à pied</span>
              <span class="text-sm font-semibold text-theme-primary">${weekly.course} / ${targets.courseWeekly}</span>
            </div>
          </div>
          <div class="mt-4 pt-3 border-t border-theme text-xs text-theme-muted flex items-center justify-between">
            <span>Budget hebdo flexible</span>
            <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
          </div>
        </div>

        <div onclick="navigate('body')" class="surface rounded-2xl p-6 cursor-pointer hover:border-emerald-500/40 transition flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-theme-secondary">Poids actuel</span>
            <i data-lucide="scale" class="w-4 h-4 text-theme-muted"></i>
          </div>
          <div class="mt-4">
            <div class="flex items-baseline gap-2 flex-wrap">
              <span class="text-3xl font-semibold tracking-tight text-theme-primary">${latestBody ? latestBody.weight.toFixed(1) : '—'}</span>
              <span class="text-sm text-theme-muted">kg</span>
              ${deltaToNext !== null ? `<span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500">${Number(deltaToNext) > 0 ? `-${deltaToNext}` : 'Atteint'} kg → ${nextGoal.targetKg}</span>` : ''}
            </div>
            <div class="text-xs text-emerald-500 font-medium mt-2">${deltaStart} kg depuis le 1er relevé</div>
          </div>
          <div class="mt-4 pt-3 border-t border-theme text-xs text-theme-secondary flex items-center justify-between">
            <span>Cap : ${finalGoal.targetKg.toFixed(1)} kg</span>
            <span class="text-theme-muted">Voir les 8 métriques →</span>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-3 pt-2">
        <button onclick="navigate('daily')" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">
          <i data-lucide="plus" class="w-4 h-4"></i> Check-in du soir
        </button>
        <button onclick="navigate('agenda')" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl surface text-theme-primary text-sm font-medium hover:border-emerald-500/40 transition">
          <i data-lucide="calendar" class="w-4 h-4 text-theme-muted"></i> Ouvrir l'agenda
        </button>
      </div>
    </div>
  `;
}

function renderAgenda(container) {
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const monthName = calendarMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const firstDay = new Date(year, month, 1);
  const startWeekday = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = todayISO();

  let cellsHtml = '';
  for (let i = 0; i < startWeekday; i++) cellsHtml += `<div class="h-20 sm:h-24 rounded-xl bg-transparent"></div>`;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const log = dailyLogs[dateStr];
    const hasSport = workouts.some((w) => w.date === dateStr);
    const hasSpiritual = log && (log.prayers > 0 || log.reading > 0 || log.adhkar);
    const isToday = dateStr === today;

    cellsHtml += `
      <button onclick="openDayDrawer('${dateStr}')" class="h-20 sm:h-24 rounded-2xl p-2 sm:p-3 flex flex-col justify-between text-left transition surface-subtle hover:border-emerald-500/50 ${isToday ? 'ring-2 ring-emerald-500' : ''}">
        <span class="text-xs sm:text-sm font-medium ${isToday ? 'text-emerald-500 font-semibold' : 'text-theme-primary'}">${d}</span>
        <div class="flex items-center gap-1.5 flex-wrap">
          ${log ? '<span class="w-2 h-2 rounded-full bg-emerald-500"></span>' : ''}
          ${hasSport ? '<span class="w-2 h-2 rounded-full bg-sky-500"></span>' : ''}
          ${hasSpiritual ? '<span class="w-2 h-2 rounded-full bg-amber-500"></span>' : ''}
        </div>
      </button>
    `;
  }

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Agenda</h1>
          <p class="text-sm text-theme-secondary mt-0.5">Clique sur un jour pour consulter l'historique Supabase.</p>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="changeMonth(-1)" class="p-2 rounded-xl surface-subtle text-theme-secondary hover:text-theme-primary"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
          <button onclick="resetToTodayMonth()" class="px-3 py-2 rounded-xl surface-subtle text-xs font-medium text-theme-primary">Aujourd'hui</button>
          <button onclick="changeMonth(1)" class="p-2 rounded-xl surface-subtle text-theme-secondary hover:text-theme-primary"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
        </div>
      </div>

      <div class="surface rounded-3xl p-4 sm:p-6">
        <div class="flex items-center justify-between mb-5">
          <h2 class="text-base font-semibold capitalize text-theme-primary">${monthName}</h2>
          <div class="flex items-center gap-4 text-[11px] text-theme-secondary">
            <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-500"></span> Nutrition</span>
            <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-sky-500"></span> Sport</span>
            <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-amber-500"></span> Spirituel</span>
          </div>
        </div>
        <div class="grid grid-cols-7 gap-2 mb-2 text-center text-[11px] font-medium text-theme-muted uppercase tracking-wider">
          <div>Lun</div><div>Mar</div><div>Mer</div><div>Jeu</div><div>Ven</div><div>Sam</div><div>Dim</div>
        </div>
        <div class="grid grid-cols-7 gap-2">${cellsHtml}</div>
      </div>
    </div>
  `;
}

function changeMonth(delta) {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + delta, 1);
  renderView();
  lucide.createIcons();
}

function resetToTodayMonth() {
  calendarMonth = new Date();
  calendarMonth.setDate(1);
  renderView();
  lucide.createIcons();
}

function openDayDrawer(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  document.getElementById('drawer-date-title').textContent = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const log = dailyLogs[dateStr];
  const dayWorkouts = workouts.filter((w) => w.date === dateStr);
  const periodsOnDay = specialPeriods.filter((p) => p.start_date <= dateStr && p.end_date >= dateStr);
  const content = document.getElementById('drawer-content');

  let html = '';
  if (periodsOnDay.length) {
    html += `<div class="space-y-2"><div class="text-xs font-semibold uppercase tracking-wider text-amber-500">Période spéciale</div>`;
    periodsOnDay.forEach((p) => {
      html += `<div class="surface-subtle rounded-2xl p-3 text-xs"><div class="font-semibold text-theme-primary">${p.title}</div><div class="text-theme-muted mt-0.5">${p.start_date} → ${p.end_date}</div></div>`;
    });
    html += `</div>`;
  }

  if (log) {
    const snap = log.targetsSnapshot || targets;
    html += `
      <div class="space-y-3">
        <div class="text-xs font-semibold uppercase tracking-wider text-emerald-500">Nutrition & Eau</div>
        <div class="grid grid-cols-2 gap-3">
          <div class="surface-subtle rounded-2xl p-3.5"><div class="text-[11px] text-theme-muted">Calories</div><div class="text-lg font-semibold text-theme-primary">${log.kcal} <span class="text-xs text-theme-muted font-normal">/ ${snap.kcal}</span></div></div>
          <div class="surface-subtle rounded-2xl p-3.5"><div class="text-[11px] text-theme-muted">Eau</div><div class="text-lg font-semibold text-sky-500">${log.water} L <span class="text-xs text-theme-muted font-normal">/ ${snap.water} L</span></div></div>
        </div>
      </div>
      <div class="space-y-3 pt-2 border-t border-theme">
        <div class="text-xs font-semibold uppercase tracking-wider text-amber-500">Spirituel & Muhasaba</div>
        <div class="surface-subtle rounded-2xl p-4 space-y-2 text-sm">
          <div class="flex justify-between"><span class="text-theme-secondary">Prières</span><span class="font-medium text-theme-primary">${log.prayers || 0} / 5</span></div>
          <div class="flex justify-between"><span class="text-theme-secondary">Lecture / Coran</span><span class="font-medium text-theme-primary">${log.reading || 0} min</span></div>
          <div class="flex justify-between"><span class="text-theme-secondary">Adhkar</span><span class="font-medium text-theme-primary">${log.adhkar ? 'Fait' : '—'}</span></div>
          ${log.gratitude ? `<div class="pt-2 border-t border-theme text-xs italic text-theme-secondary">“${log.gratitude}”</div>` : ''}
        </div>
      </div>
    `;
  } else {
    html += `<div class="surface-subtle rounded-2xl p-4 text-sm text-theme-muted text-center">Aucun log enregistré ce jour.</div>`;
  }

  html += `<div class="space-y-3 pt-2 border-t border-theme"><div class="text-xs font-semibold uppercase tracking-wider text-sky-500">Séances de sport</div>`;
  if (dayWorkouts.length) {
    dayWorkouts.forEach((w) => {
      html += `<div class="surface-subtle rounded-2xl p-4 space-y-1"><div class="flex items-center justify-between"><span class="font-medium text-sm text-theme-primary">${w.type}</span><span class="text-xs text-amber-500 font-medium">Ressenti : ${w.feeling}/5</span></div><p class="text-xs text-theme-secondary">${w.comment || 'Aucun commentaire'}</p></div>`;
    });
  } else {
    html += `<div class="text-xs text-theme-muted">Repos ou aucune séance enregistrée.</div>`;
  }
  html += `</div>`;

  content.innerHTML = html;
  document.getElementById('day-drawer-backdrop').classList.remove('hidden');
  document.getElementById('day-drawer').classList.remove('translate-x-full');
}

function closeDayDrawer() {
  document.getElementById('day-drawer-backdrop').classList.add('hidden');
  document.getElementById('day-drawer').classList.add('translate-x-full');
}

function renderDaily(container) {
  const today = todayISO();
  const log = dailyLogs[today] || { kcal: 0, protein: 0, carbs: 0, fat: 0, water: 0, prayers: 0, reading: 0, adhkar: false, gratitude: '', targetsSnapshot: { ...targets } };
  const snap = log.targetsSnapshot || targets;

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Quotidien</h1>
        <p class="text-sm text-theme-secondary mt-0.5">Check-in (${formatShortDateFR(today)}) • Synchronisé avec daily_logs</p>
      </div>
      <form onsubmit="saveDailyForm(event)" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="surface rounded-3xl p-6 space-y-5">
          <div class="flex items-center justify-between">
            <h2 class="font-semibold text-base text-theme-primary flex items-center gap-2"><i data-lucide="utensils" class="w-4 h-4 text-emerald-500"></i> Nutrition & Eau</h2>
            <span class="text-[11px] text-theme-muted">Cible : ${snap.kcal} kcal</span>
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div class="col-span-2"><label class="block text-xs text-theme-secondary mb-1.5">Calories (kcal)</label><input type="number" id="d-kcal" value="${log.kcal}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
            <div><label class="block text-xs text-theme-secondary mb-1.5">Protéines (g)</label><input type="number" id="d-protein" value="${log.protein}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
            <div><label class="block text-xs text-theme-secondary mb-1.5">Glucides (g)</label><input type="number" id="d-carbs" value="${log.carbs}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
            <div><label class="block text-xs text-theme-secondary mb-1.5">Lipides (g)</label><input type="number" id="d-fat" value="${log.fat}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
            <div><label class="block text-xs text-theme-secondary mb-1.5">Eau (L)</label><input type="number" step="0.1" id="d-water" value="${log.water}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
          </div>
        </div>

        <div class="surface rounded-3xl p-6 space-y-5">
          <h2 class="font-semibold text-base text-theme-primary flex items-center gap-2"><i data-lucide="moon-star" class="w-4 h-4 text-amber-500"></i> Suivi Spirituel (Muhasaba)</h2>
          <div>
            <div class="flex justify-between text-xs mb-2"><span class="text-theme-secondary">Prières accomplies</span><span class="font-semibold text-amber-500" id="prayer-label">${log.prayers} / 5</span></div>
            <div class="flex gap-2" id="prayer-toggles">
              ${[1, 2, 3, 4, 5].map((i) => `<button type="button" onclick="setPrayers(${i})" data-p="${i}" class="flex-1 py-2.5 rounded-xl text-xs font-semibold transition ${i <= log.prayers ? 'bg-amber-500/15 text-amber-500 ring-1 ring-amber-500/40' : 'surface-subtle text-theme-muted'}">${i}</button>`).join('')}
            </div>
            <input type="hidden" id="d-prayers" value="${log.prayers}" />
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div><label class="block text-xs text-theme-secondary mb-1.5">Lecture / Coran (min)</label><input type="number" id="d-reading" value="${log.reading}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
            <div class="flex items-end"><label class="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl surface-subtle cursor-pointer text-sm"><span class="text-theme-primary text-xs font-medium">Adhkar</span><input type="checkbox" id="d-adhkar" ${log.adhkar ? 'checked' : ''} class="accent-emerald-500 w-4 h-4" /></label></div>
          </div>
          <div><label class="block text-xs text-theme-secondary mb-1.5">Gratitude / Note</label><input type="text" id="d-gratitude" value="${log.gratitude || ''}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
        </div>

        <div class="lg:col-span-2 flex justify-end">
          <button type="submit" class="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">Enregistrer dans Supabase</button>
        </div>
      </form>
    </div>
  `;
}

function setPrayers(n) {
  document.getElementById('d-prayers').value = n;
  document.getElementById('prayer-label').textContent = `${n} / 5`;
  document.querySelectorAll('#prayer-toggles button').forEach((btn) => {
    const val = parseInt(btn.dataset.p, 10);
    btn.className = `flex-1 py-2.5 rounded-xl text-xs font-semibold transition ${val <= n ? 'bg-amber-500/15 text-amber-500 ring-1 ring-amber-500/40' : 'surface-subtle text-theme-muted'}`;
  });
}

async function saveDailyForm(e) {
  e.preventDefault();
  if (!currentUser) return;
  const today = todayISO();
  const prev = dailyLogs[today] || {};
  const meta = {
    protein: parseInt(document.getElementById('d-protein').value, 10) || 0,
    carbs: parseInt(document.getElementById('d-carbs').value, 10) || 0,
    fat: parseInt(document.getElementById('d-fat').value, 10) || 0,
    water: parseFloat(document.getElementById('d-water').value) || 0,
    prayers: parseInt(document.getElementById('d-prayers').value, 10) || 0,
    reading: parseInt(document.getElementById('d-reading').value, 10) || 0,
    adhkar: document.getElementById('d-adhkar').checked,
    gratitude: document.getElementById('d-gratitude').value.trim(),
    targetsSnapshot: prev.targetsSnapshot || { ...targets },
  };

  const { error } = await sb.from('daily_logs').upsert({
    user_id: currentUser.id,
    log_date: today,
    calories_kcal: parseInt(document.getElementById('d-kcal').value, 10) || 0,
    sport_type: workouts.find((w) => w.date === today)?.type === 'Course' ? 'run' : workouts.find((w) => w.date === today)?.type === 'Renfo' ? 'strength' : 'none',
    energy: 4,
    notes: JSON.stringify(meta),
  }, { onConflict: 'user_id,log_date' });

  if (error) {
    showToast(`Erreur : ${error.message}`);
    return;
  }
  showToast('Check-in enregistré dans Supabase');
  await syncFromSupabase();
}

function renderSport(container) {
  const weekly = getWeeklyCounts();
  const today = todayISO();
  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Sport & Hebdo</h1>
        <p class="text-sm text-theme-secondary mt-0.5">Séances synchronisées avec daily_logs</p>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div class="surface rounded-2xl p-5 flex items-center justify-between">
          <div><div class="text-xs text-theme-muted uppercase tracking-wider font-medium">Renforcement</div><div class="text-2xl font-semibold text-theme-primary mt-1">${weekly.renfo} <span class="text-sm text-theme-muted font-normal">/ ${targets.renfoWeekly}</span></div></div>
          <div class="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center"><i data-lucide="dumbbell" class="w-5 h-5"></i></div>
        </div>
        <div class="surface rounded-2xl p-5 flex items-center justify-between">
          <div><div class="text-xs text-theme-muted uppercase tracking-wider font-medium">Course à pied</div><div class="text-2xl font-semibold text-theme-primary mt-1">${weekly.course} <span class="text-sm text-theme-muted font-normal">/ ${targets.courseWeekly}</span></div></div>
          <div class="w-11 h-11 rounded-2xl bg-sky-500/10 text-sky-500 flex items-center justify-center"><i data-lucide="footprints" class="w-5 h-5"></i></div>
        </div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onsubmit="addWorkout(event)" class="lg:col-span-5 surface rounded-3xl p-6 space-y-4">
          <h2 class="font-semibold text-base text-theme-primary">Ajouter une séance</h2>
          <div><label class="block text-xs text-theme-secondary mb-1">Type</label><select id="w-type" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm"><option value="Course">Course</option><option value="Renfo">Renfo</option><option value="Mobilité">Mobilité</option></select></div>
          <div><label class="block text-xs text-theme-secondary mb-1">Date</label><input type="date" id="w-date" value="${today}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
          <div><label class="block text-xs text-theme-secondary mb-1">Ressenti (1 à 5)</label><input type="range" min="1" max="5" value="4" id="w-feeling" oninput="document.getElementById('w-feel-val').textContent=this.value+'/5'" class="w-full accent-emerald-500" /><div class="text-right text-xs text-emerald-500 font-medium" id="w-feel-val">4/5</div></div>
          <div><label class="block text-xs text-theme-secondary mb-1">Commentaire</label><textarea id="w-comment" rows="2" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm"></textarea></div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">Valider la séance</button>
        </form>
        <div class="lg:col-span-7 surface rounded-3xl p-6 space-y-4">
          <h2 class="font-semibold text-base text-theme-primary">Séances récentes</h2>
          <div class="space-y-3">
            ${workouts.map((w) => `<div class="surface-subtle rounded-2xl p-4 flex items-start justify-between gap-3"><div><div class="flex items-center gap-2"><span class="text-sm font-semibold text-theme-primary">${w.type}</span><span class="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-medium">${w.feeling}/5</span></div><p class="text-xs text-theme-secondary mt-1">${w.comment || '—'}</p></div><span class="text-xs text-theme-muted shrink-0">${w.date}</span></div>`).join('') || '<p class="text-xs text-theme-muted">Aucune séance.</p>'}
          </div>
        </div>
      </div>
    </div>
  `;
}

async function addWorkout(e) {
  e.preventDefault();
  if (!currentUser) return;
  const date = document.getElementById('w-date').value;
  const type = document.getElementById('w-type').value;
  const feeling = parseInt(document.getElementById('w-feeling').value, 10);
  const comment = document.getElementById('w-comment').value.trim();
  const prev = dailyLogs[date] || {};
  const sportType = type === 'Course' ? 'run' : type === 'Renfo' ? 'strength' : 'other';

  const { error } = await sb.from('daily_logs').upsert({
    user_id: currentUser.id,
    log_date: date,
    calories_kcal: prev.kcal || null,
    sport_type: sportType,
    energy: feeling,
    notes: JSON.stringify({ ...(prev.targetsSnapshot ? { targetsSnapshot: prev.targetsSnapshot } : {}), workoutComment: comment, gratitude: prev.gratitude || '' }),
  }, { onConflict: 'user_id,log_date' });

  if (error) {
    showToast(`Erreur : ${error.message}`);
    return;
  }
  showToast('Séance enregistrée');
  await syncFromSupabase();
}

function renderBody(container) {
  const latest = bodyComp[bodyComp.length - 1];
  const first = bodyComp[0];
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0];
  const values = bodyComp.map((x) => x[meta.key]);
  const minVal = values.length ? Math.min(...values) : '—';
  const maxVal = values.length ? Math.max(...values) : '—';

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div><h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Poids & Composition</h1><p class="text-sm text-theme-secondary mt-0.5">Synchronisé avec body_metrics</p></div>
        <button onclick="document.getElementById('weighin-form-wrap').classList.toggle('hidden')" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition"><i data-lucide="plus" class="w-4 h-4"></i> Nouvelle pesée</button>
      </div>

      <div id="weighin-form-wrap" class="hidden surface rounded-3xl p-6">
        <form onsubmit="addWeighIn(event)" class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div><label class="text-[11px] text-theme-secondary">Date</label><input type="date" id="b-date" value="${todayISO()}" required class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">Poids (kg)</label><input type="number" step="0.1" id="b-weight" value="${latest?.weight ?? ''}" required class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">BMR</label><input type="number" id="b-bmr" value="${latest?.bmr ?? ''}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">Graisse (%)</label><input type="number" step="0.1" id="b-fat" value="${latest?.fat ?? ''}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">Muscle (kg)</label><input type="number" step="0.1" id="b-muscle" value="${latest?.muscle ?? ''}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">Viscéral</label><input type="number" id="b-visceral" value="${latest?.visceral ?? ''}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">IMC</label><input type="number" step="0.1" id="b-bmi" value="${latest?.bmi ?? ''}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div class="grid grid-cols-2 gap-2">
            <div><label class="text-[11px] text-theme-secondary">Eau %</label><input type="number" step="0.1" id="b-water" value="${latest?.water ?? ''}" class="w-full mt-1 px-2.5 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
            <div><label class="text-[11px] text-theme-secondary">Prot %</label><input type="number" step="0.1" id="b-protein" value="${latest?.protein ?? ''}" class="w-full mt-1 px-2.5 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          </div>
          <div class="col-span-2 sm:col-span-4 flex justify-end pt-2"><button type="submit" class="px-5 py-2 rounded-xl bg-emerald-500 text-white text-sm font-medium">Enregistrer</button></div>
        </form>
      </div>

      <div class="surface rounded-3xl p-6">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div><div class="text-xs uppercase tracking-wider text-theme-muted font-medium">Courbe sélectionnée</div><h2 class="text-lg font-semibold text-theme-primary mt-0.5">${meta.label} ${meta.unit ? `(${meta.unit})` : ''}</h2></div>
          <div class="flex items-center gap-4 text-xs text-theme-secondary"><span>Min : <strong class="text-theme-primary">${minVal}</strong></span><span>Max : <strong class="text-theme-primary">${maxVal}</strong></span></div>
        </div>
        <div class="relative h-64 w-full"><canvas id="bodyChart"></canvas></div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        ${BODY_METRICS.map((m) => {
          const val = latest ? latest[m.key] : '—';
          const diff = latest && first ? (val - first[m.key]).toFixed(m.key === 'bmr' || m.key === 'visceral' ? 0 : 1) : '0.0';
          return `<button onclick="selectBodyMetric('${m.key}')" class="surface metric-card rounded-2xl p-4 text-left ${m.key === selectedMetric ? 'active' : ''}"><div class="text-[11px] font-medium text-theme-secondary truncate">${m.label}</div><div class="text-xl font-semibold text-theme-primary mt-1.5">${val} <span class="text-xs font-normal text-theme-muted">${m.unit}</span></div><div class="text-[11px] mt-1 font-medium" style="color:${m.color}">${Number(diff) > 0 ? '+' : ''}${diff} ${m.unit}</div></button>`;
        }).join('')}
      </div>
    </div>
  `;
  renderBodyChart();
}

function selectBodyMetric(key) {
  selectedMetric = key;
  renderView();
  lucide.createIcons();
}

function renderBodyChart() {
  const ctx = document.getElementById('bodyChart');
  if (!ctx || !bodyComp.length) return;
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0];
  const isDark = document.documentElement.classList.contains('dark');
  const labels = bodyComp.map((x) => x.date.slice(5));

  const datasets = [
    {
      label: meta.label,
      data: bodyComp.map((x) => x[meta.key]),
      borderColor: meta.color,
      backgroundColor: meta.color + '20',
      borderWidth: 2.5,
      pointRadius: 4,
      fill: true,
      tension: 0.35,
    },
  ];

  // Lignes d'objectifs (pleine = final, pointillés = paliers) uniquement sur "Poids"
  if (selectedMetric === 'weight' && weightGoals.length) {
    weightGoals.forEach((g) => {
      datasets.push({
        label: `${g.label} (${g.targetKg} kg)`,
        data: labels.map(() => g.targetKg),
        borderColor: g.isFinal ? '#10b981' : '#f59e0b',
        borderWidth: g.isFinal ? 2 : 1.5,
        borderDash: g.isFinal ? [] : [6, 6],
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false,
      });
    });
  }

  window.activeChart = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: selectedMetric === 'weight' && weightGoals.length > 0,
          labels: { color: isDark ? '#a1a1aa' : '#64748b', boxWidth: 16, font: { size: 11 } },
        },
      },
      scales: {
        x: { grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' }, ticks: { color: isDark ? '#71717a' : '#64748b' } },
        y: {
          grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' },
          ticks: { color: isDark ? '#71717a' : '#64748b' },
          suggestedMin: selectedMetric === 'weight' && weightGoals.length
            ? Math.min(...weightGoals.map((g) => g.targetKg)) - 1
            : undefined,
        },
      },
    },
  });
}

async function addWeighIn(e) {
  e.preventDefault();
  if (!currentUser) return;
  const num = (id) => (document.getElementById(id).value === '' ? null : Number(document.getElementById(id).value));
  const { error } = await sb.from('body_metrics').upsert({
    user_id: currentUser.id,
    measured_on: document.getElementById('b-date').value,
    weight_kg: num('b-weight'),
    bmr_kcal: num('b-bmr'),
    body_fat_pct: num('b-fat'),
    muscle_kg: num('b-muscle'),
    visceral_fat: num('b-visceral'),
    bmi: num('b-bmi'),
    water_pct: num('b-water'),
    protein_pct: num('b-protein'),
  }, { onConflict: 'user_id,measured_on' });

  if (error) {
    showToast(`Erreur : ${error.message}`);
    return;
  }
  showToast('Pesée enregistrée');
  await syncFromSupabase();
}

function renderGoals(container) {
  const finalGoal = weightGoals.find((g) => g.isFinal)?.targetKg ?? 89.0;
  const latest = bodyComp[bodyComp.length - 1]?.weight ?? 100.9;
  const start = bodyComp[0]?.weight ?? 102.1;
  const pct = Math.min(100, Math.max(0, Math.round(((start - latest) / Math.max(0.1, start - finalGoal)) * 100)));

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div><h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Objectifs & Cap</h1><p class="text-sm text-theme-secondary mt-0.5">Vision 2027 & périodes spéciales Supabase</p></div>
      <div class="surface rounded-3xl p-6 space-y-4">
        <div class="flex justify-between text-xs text-theme-secondary"><span>Actuel : <strong class="text-theme-primary">${Number(latest).toFixed(1)} kg</strong></span><span class="text-emerald-500 font-semibold">${pct}% vers ${finalGoal} kg</span></div>
        <div class="w-full h-2.5 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden"><div class="h-full rounded-full bg-emerald-500" style="width:${pct}%"></div></div>
      </div>
      <div class="surface rounded-3xl p-6 space-y-3">
        <h2 class="text-sm font-semibold text-theme-primary">Périodes spéciales (${specialPeriods.length})</h2>
        ${specialPeriods.map((p) => `<div class="surface-subtle rounded-2xl p-3.5 flex items-center justify-between text-xs"><span class="font-medium text-theme-primary">${p.title}</span><span class="font-mono text-theme-muted">${p.start_date} → ${p.end_date}</span></div>`).join('') || '<p class="text-xs text-theme-muted">Aucune période.</p>'}
      </div>
    </div>
  `;
}

function renderSettings(container) {
  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div><h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Paramètres</h1><p class="text-sm text-theme-secondary mt-0.5">Cibles quotidiennes et hebdomadaires</p></div>
      <form onsubmit="saveSettingsForm(event)" class="surface rounded-3xl p-6 space-y-5">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div><label class="text-xs text-theme-secondary">Calories</label><input type="number" id="s-kcal" value="${targets.kcal}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-xs text-theme-secondary">Protéines (g)</label><input type="number" id="s-protein" value="${targets.protein}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-xs text-theme-secondary">Glucides (g)</label><input type="number" id="s-carbs" value="${targets.carbs}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-xs text-theme-secondary">Lipides (g)</label><input type="number" id="s-fat" value="${targets.fat}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-xs text-theme-secondary">Eau (L)</label><input type="number" step="0.1" id="s-water" value="${targets.water}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-xs text-theme-secondary">Renfo / sem.</label><input type="number" id="s-renfo" value="${targets.renfoWeekly}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-xs text-theme-secondary">Course / sem.</label><input type="number" id="s-course" value="${targets.courseWeekly}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-xs text-theme-secondary">Km / mois</label><input type="number" id="s-km" value="${targets.monthlyKm}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
        </div>
        <div class="flex justify-end"><button type="submit" class="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">Sauvegarder</button></div>
      </form>
    </div>
  `;
}

function saveSettingsForm(e) {
  e.preventDefault();
  targets = {
    kcal: parseInt(document.getElementById('s-kcal').value, 10) || 2000,
    protein: parseInt(document.getElementById('s-protein').value, 10) || 165,
    carbs: parseInt(document.getElementById('s-carbs').value, 10) || 210,
    fat: parseInt(document.getElementById('s-fat').value, 10) || 55,
    water: parseFloat(document.getElementById('s-water').value) || 2.0,
    renfoWeekly: parseInt(document.getElementById('s-renfo').value, 10) || 3,
    courseWeekly: parseInt(document.getElementById('s-course').value, 10) || 3,
    monthlyKm: parseInt(document.getElementById('s-km').value, 10) || 60,
  };
  saveTargets();
  showToast('Cibles enregistrées');
}

// =====================================================
// BOOT
// =====================================================
window.addEventListener('DOMContentLoaded', async () => {
  applyTheme(currentThemePref);
  renderNav();
  lucide.createIcons();

  sb.auth.onAuthStateChange(async (_event, session) => {
    currentUser = session?.user || null;
    renderNav();
    await syncFromSupabase();
  });

  const { data: { session } } = await sb.auth.getSession();
  currentUser = session?.user || null;
  renderNav();
  await syncFromSupabase();
});
