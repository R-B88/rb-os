// =====================================================
// RB.OS V3 — Dynamic Supabase + Motivation + Snail Chart
// =====================================================
const SUPABASE_URL = 'https://dwzcomdlphgsfqrcqlph.supabase.co';m
const SUPABASE_ANON_KEY = 'sb_publishable_2kp8HNiHhqWJ5eMT0PeJtQ_bLkr1Ysu';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const THEME_KEY = 'rb_os_theme_pref';
const TARGETS_KEY = 'rb_os_targets_v3';
const HADITH_LOOP_KEY = 'rb_os_hadiths_10_v2';

const DEFAULT_TARGETS = {
  kcal: 2000,
  protein: 165,
  carbs: 210,
  fat: 55,
  water: 2.0,
  renfoWeekly: 2,
  courseWeekly: 3,
  monthlyKm: 60,
};

const BODY_METRICS = [
  { key: 'weight',   label: 'Poids',               unit: 'kg',   color: '#3b82f6' },
  { key: 'bmr',      label: 'Métabolisme de base', unit: 'kcal', color: '#6366f1' },
  { key: 'fat',      label: 'Graisse corporelle',  unit: '%',    color: '#f59e0b' },
  { key: 'muscle',   label: 'Masse musculaire',    unit: 'kg',   color: '#06b6d4' },
  { key: 'visceral', label: 'Graisse viscérale',   unit: '',     color: '#ef4444' },
  { key: 'bmi',      label: 'IMC',                 unit: '',     color: '#8b5cf6' },
  { key: 'water',    label: 'Eau corporelle',      unit: '%',    color: '#0ea5e9' },
  { key: 'protein',  label: 'Protéines',           unit: '%',    color: '#14b8a6' },
];

// Utilitaire : date + N mois au format YYYY-MM-DD
function addMonthsISO(dateStr, months) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setMonth(d.getMonth() + months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const NAV_ITEMS = [
  { id: 'home', label: 'Accueil', icon: 'home' },
  { id: 'snail', label: 'Escargot', icon: 'disc-3' },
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
let selectedDailyDate = todayISO();
let calendarMonth = new Date();
calendarMonth.setDate(1);

// Par défaut sur le mois en cours pour le tableau de bord en escargot
let snailRange = getCurrentMonthRange();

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

function getCurrentMonthRange() {
  const n = new Date();
  const y = n.getFullYear();
  const m = n.getMonth();
  const start = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m + 1, 0).getDate();
  const end = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
}

function formatShortDateFR(dateStr) {
  if (!dateStr) return '—';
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
// SCORE D'ACCOMPLISSEMENT (MOTIVATION & ESCARGOT)
// =====================================================
function getDayScore(dateStr) {
  const log = dailyLogs[dateStr];
  const hasSport = workouts.some((w) => w.date === dateStr);
  if (!log && !hasSport) return { score: 0, logged: false, kcalOk: false, prayersOk: false, hasSport: false };

  const kcalTarget = log?.targetsSnapshot?.kcal || targets.kcal;
  const kcalOk = Boolean(log && log.kcal > 0 && log.kcal <= kcalTarget + 100);
  const prayersOk = Boolean(log && log.prayers === 5);

  let pts = 0;
  if (kcalOk) pts += 40;
  if (prayersOk) pts += 30;
  if (hasSport) pts += 30;
  return { score: pts, logged: true, kcalOk, prayersOk, hasSport };
}

function getWeeklyMomentum() {
  const now = new Date();
  let kcalDays = 0;
  let prayerDays = 0;
  let loggedDays = 0;

  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const info = getDayScore(ds);
    if (info.logged) loggedDays++;
    if (info.kcalOk) kcalDays++;
    if (info.prayersOk) prayerDays++;
  }

  const weekly = getWeeklyCounts();
  const sportTarget = Math.max(1, (targets.renfoWeekly || 0) + (targets.courseWeekly || 0));
  const sportRatio = Math.min(1, (weekly.renfo + weekly.course) / sportTarget);
  const kcalRatio = kcalDays / 7;
  const prayerRatio = prayerDays / 7;

  const totalPct = Math.round((0.40 * sportRatio + 0.35 * kcalRatio + 0.25 * prayerRatio) * 100);
  const presencePct = Math.round((loggedDays / 7) * 100);

  let message = 'Relance douce sur la prochaine séance — un pas à la fois.';
  if (totalPct >= 80) message = 'Semaine solide : la constance paie.';
  else if (totalPct >= 50) message = 'Bonne traction, garde le rythme jusqu’à dimanche.';

  return { totalPct, presencePct, kcalDays, prayerDays, weekly, sportTarget, message };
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
        prayers: Number(meta.prayers ?? 0) === 5 ? 5 : 0,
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

  if (!pRes.error) specialPeriods = pRes.data || [];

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

function exportBackupJSON() {
  const payload = {
    exportedAt: new Date().toISOString(),
    targets,
    weightGoals,
    bodyComp,
    dailyLogs,
    workouts,
    specialPeriods,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rb-os-backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup JSON téléchargé');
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

  const mobileIds = ['home', 'snail', 'daily', 'sport', 'body'];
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

function openDailyForDate(dateStr) {
  selectedDailyDate = dateStr;
  closeDayDrawer();
  navigate('daily');
}

function getWeeklyCounts() {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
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
  else if (currentView === 'snail') renderSnail(container);
  else if (currentView === 'agenda') renderAgenda(container);
  else if (currentView === 'daily') renderDaily(container);
  else if (currentView === 'sport') renderSport(container);
  else if (currentView === 'body') renderBody(container);
  else if (currentView === 'goals') renderGoals(container);
  else if (currentView === 'settings') renderSettings(container);
}

// 1. ACCUEIL (Motivation + 10 Hadiths + 3 KPIs + Prochain Palier)
function renderHome(container) {
  const today = todayISO();
  const todayLog = dailyLogs[today] || { kcal: 0, water: 0, targetsSnapshot: targets };
  const kcalTarget = todayLog.targetsSnapshot?.kcal || targets.kcal;
  const kcalPct = Math.min(100, Math.round((todayLog.kcal / (kcalTarget || 1)) * 100));
  const momentum = getWeeklyMomentum();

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
    <div class="space-y-6 fade-in">
      <div class="pt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div class="text-xs font-medium uppercase tracking-widest text-theme-muted">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
          <h1 class="text-3xl sm:text-4xl font-semibold tracking-tight text-theme-primary mt-2">Bonjour, Rabii</h1>
        </div>
        <button onclick="syncFromSupabase()" class="px-3.5 py-2 rounded-xl surface text-xs font-medium text-theme-secondary hover:text-theme-primary transition flex items-center gap-1.5">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Synchroniser
        </button>
      </div>

      <!-- Carte Motivation : Accomplissement de la semaine (%) -->
      <div class="surface rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div class="space-y-2 flex-1">
          <div class="flex items-center gap-2 text-xs font-medium text-emerald-500">
            <i data-lucide="flame" class="w-4 h-4"></i>
            <span>Accomplissement de la semaine (7 derniers jours)</span>
          </div>
          <div class="flex items-baseline gap-3">
            <span class="text-4xl font-bold tracking-tight text-theme-primary">${momentum.totalPct}%</span>
            <span class="text-xs text-theme-secondary">Présence : ${momentum.presencePct}% • Kcal OK : ${momentum.kcalDays}/7 • Prières 5/5 : ${momentum.prayerDays}/7</span>
          </div>
          <div class="w-full h-2 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
            <div class="h-full rounded-full bg-emerald-500 transition-all" style="width:${momentum.totalPct}%"></div>
          </div>
          <p class="text-xs text-theme-secondary pt-0.5">${momentum.message}</p>
        </div>
        <button onclick="navigate('snail')" class="shrink-0 px-4 py-2.5 rounded-xl surface-subtle text-xs font-medium text-theme-primary hover:border-emerald-500/40 transition flex items-center gap-2">
          <i data-lucide="disc-3" class="w-4 h-4 text-emerald-500"></i> Vue escargot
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
        <div onclick="openDailyForDate('${today}')" class="surface rounded-2xl p-6 cursor-pointer hover:border-emerald-500/40 transition flex flex-col justify-between">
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
              <span class="text-sm font-semibold text-theme-primary">${momentum.weekly.renfo} / ${targets.renfoWeekly}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-sm text-theme-secondary">Course à pied</span>
              <span class="text-sm font-semibold text-theme-primary">${momentum.weekly.course} / ${targets.courseWeekly}</span>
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

      <div class="flex flex-wrap items-center gap-3 pt-1">
        <button onclick="openDailyForDate('${today}')" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">
          <i data-lucide="plus" class="w-4 h-4"></i> Check-in du soir
        </button>
        <button onclick="navigate('agenda')" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl surface text-theme-primary text-sm font-medium hover:border-emerald-500/40 transition">
          <i data-lucide="calendar" class="w-4 h-4 text-theme-muted"></i> Ouvrir l'agenda
        </button>
      </div>
    </div>
  `;
}

// 2. TABLEAU DE BORD EN ESCARGOT (Spirale SVG sur plage personnalisée)
function renderSnail(container) {
  const start = new Date(snailRange.start + 'T12:00:00');
  const end = new Date(snailRange.end + 'T12:00:00');
  const days = [];
  for (let d = new Date(start); d <= end && days.length < 90; d.setDate(d.getDate() + 1)) {
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.push({ date: ds, dayNum: d.getDate(), ...getDayScore(ds) });
  }

  const totalAvg = days.length ? Math.round(days.reduce((s, x) => s + x.score, 0) / days.length) : 0;
  const fullDays = days.filter((x) => x.score >= 70).length;

  // Construction de la spirale d'Archimède (escargot)
  const cx = 210, cy = 210;
  const nodesSvg = days.map((item, idx) => {
    const t = idx / Math.max(1, days.length - 1);
    const angle = idx * 0.58 - Math.PI / 2;
    const radius = 38 + t * 142;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    const fill = item.score >= 70 ? '#10b981' : item.score >= 40 ? '#f59e0b' : item.logged ? '#38bdf8' : 'rgba(148,163,184,0.28)';
    return `
      <g class="cursor-pointer" onclick="openDailyForDate('${item.date}')">
        <title>${formatShortDateFR(item.date)} — ${item.score}%</title>
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="10.5" fill="${fill}" />
        <text x="${x.toFixed(1)}" y="${(y + 3.5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="600" fill="${item.logged || item.score > 0 ? '#ffffff' : '#64748b'}">${item.dayNum}</text>
      </g>
    `;
  }).join('');

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Escargot d'accomplissement</h1>
          <p class="text-sm text-theme-secondary mt-0.5">Chaque bulle représente un jour • Clique dessus pour éditer l'entrée.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <input type="date" id="snail-start" value="${snailRange.start}" class="px-3 py-1.5 rounded-xl surface-subtle text-theme-primary" />
          <span class="text-theme-muted">→</span>
          <input type="date" id="snail-end" value="${snailRange.end}" class="px-3 py-1.5 rounded-xl surface-subtle text-theme-primary" />
          <button onclick="applySnailRange()" class="px-3.5 py-1.5 rounded-xl bg-emerald-500 text-white font-medium">Appliquer</button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
        <div class="lg:col-span-2 surface rounded-3xl p-4 sm:p-6 flex items-center justify-center">
          <svg viewBox="0 0 420 420" class="w-full max-w-[420px] h-auto">
            <circle cx="${cx}" cy="${cy}" r="18" fill="none" stroke="rgba(16,185,129,0.35)" stroke-dasharray="3 3" />
            <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#10b981">${totalAvg}%</text>
            ${nodesSvg}
          </svg>
        </div>

        <div class="space-y-4">
          <div class="surface rounded-2xl p-5 space-y-2">
            <div class="text-xs text-theme-muted uppercase tracking-wider font-medium">Score moyen période</div>
            <div class="text-4xl font-bold text-theme-primary">${totalAvg}%</div>
            <div class="text-xs text-emerald-500 font-medium">${fullDays} / ${days.length} jours solides (≥ 70%)</div>
          </div>
          <div class="surface rounded-2xl p-5 space-y-2.5 text-xs">
            <div class="font-semibold text-theme-primary">Légende</div>
            <div class="flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-emerald-500"></span><span>Accompli (≥ 70%)</span></div>
            <div class="flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-amber-500"></span><span>Partiel (40–69%)</span></div>
            <div class="flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-sky-400"></span><span>Logué (&lt; 40%)</span></div>
            <div class="flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-slate-400/40"></span><span>Non renseigné</span></div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function applySnailRange() {
  const s = document.getElementById('snail-start').value;
  const e = document.getElementById('snail-end').value;
  if (!s || !e || e < s) {
    showToast('Plage de dates invalide');
    return;
  }
  snailRange = { start: s, end: e };
  renderView();
  lucide.createIcons();
}

// 3. AGENDA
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
    const hasSpiritual = log && log.prayers === 5;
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
          <p class="text-sm text-theme-secondary mt-0.5">Clique sur un jour pour voir le détail ou modifier l'entrée.</p>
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
            <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-amber-500"></span> Prières 5/5</span>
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

  let html = `<button onclick="openDailyForDate('${dateStr}')" class="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-medium transition">Éditer / Renseigner cette date</button>`;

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
        <div class="text-xs font-semibold uppercase tracking-wider text-amber-500">Spirituel</div>
        <div class="surface-subtle rounded-2xl p-4 space-y-2 text-sm">
          <div class="flex justify-between"><span class="text-theme-secondary">Prières</span><span class="font-medium text-theme-primary">${log.prayers === 5 ? '5 / 5 ✅' : 'Non accomplies'}</span></div>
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

// 4. QUOTIDIEN (Rétroactif + Prières binaires 5/5 ou rien)
function renderDaily(container) {
  const dateStr = selectedDailyDate || todayISO();
  const log = dailyLogs[dateStr] || { kcal: 0, protein: 0, carbs: 0, fat: 0, water: 0, prayers: 0, reading: 0, adhkar: false, gratitude: '', targetsSnapshot: { ...targets } };
  const snap = log.targetsSnapshot || targets;
  const prayersDone = log.prayers === 5;

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Quotidien</h1>
          <p class="text-sm text-theme-secondary mt-0.5">Édite la date du jour ou n'importe quelle date passée.</p>
        </div>
        <label class="flex items-center gap-2 text-xs text-theme-secondary">
          <span>Date :</span>
          <input type="date" value="${dateStr}" onchange="selectedDailyDate=this.value; renderView(); lucide.createIcons();"
            class="px-3 py-1.5 rounded-xl surface-subtle text-sm text-theme-primary" />
        </label>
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
          <h2 class="font-semibold text-base text-theme-primary flex items-center gap-2"><i data-lucide="moon-star" class="w-4 h-4 text-amber-500"></i> Suivi Spirituel</h2>

          <!-- Prières binaires : 5/5 ou rien -->
          <div class="space-y-2">
            <div class="flex justify-between text-xs">
              <span class="text-theme-secondary">Prières du jour (binaire)</span>
              <span class="font-semibold ${prayersDone ? 'text-emerald-500' : 'text-theme-muted'}" id="prayer-label">${prayersDone ? '5 / 5 Accomplies' : '0 / 5 Non renseigné'}</span>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <button type="button" onclick="setPrayersBinary(true)" id="btn-p-5" class="py-2.5 rounded-xl text-xs font-semibold transition ${prayersDone ? 'bg-emerald-500/15 text-emerald-500 ring-1 ring-emerald-500/50' : 'surface-subtle text-theme-muted'}">5 / 5 Accomplies</button>
              <button type="button" onclick="setPrayersBinary(false)" id="btn-p-0" class="py-2.5 rounded-xl text-xs font-semibold transition ${!prayersDone ? 'bg-amber-500/15 text-amber-500 ring-1 ring-amber-500/40' : 'surface-subtle text-theme-muted'}">Rien (0 / 5)</button>
            </div>
            <input type="hidden" id="d-prayers" value="${prayersDone ? 5 : 0}" />
          </div>

          <div class="grid grid-cols-2 gap-4">
            <div><label class="block text-xs text-theme-secondary mb-1.5">Lecture / Coran (min)</label><input type="number" id="d-reading" value="${log.reading}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
            <div class="flex items-end"><label class="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl surface-subtle cursor-pointer text-sm"><span class="text-theme-primary text-xs font-medium">Adhkar</span><input type="checkbox" id="d-adhkar" ${log.adhkar ? 'checked' : ''} class="accent-emerald-500 w-4 h-4" /></label></div>
          </div>
          <div><label class="block text-xs text-theme-secondary mb-1.5">Gratitude / Note</label><input type="text" id="d-gratitude" value="${log.gratitude || ''}" class="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm" /></div>
        </div>

        <div class="lg:col-span-2 flex justify-end">
          <button type="submit" class="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">Enregistrer le ${formatShortDateFR(dateStr)}</button>
        </div>
      </form>
    </div>
  `;
}

function setPrayersBinary(done) {
  document.getElementById('d-prayers').value = done ? 5 : 0;
  document.getElementById('prayer-label').textContent = done ? '5 / 5 Accomplies' : '0 / 5 Non renseigné';
  document.getElementById('prayer-label').className = `font-semibold ${done ? 'text-emerald-500' : 'text-theme-muted'}`;
  document.getElementById('btn-p-5').className = `py-2.5 rounded-xl text-xs font-semibold transition ${done ? 'bg-emerald-500/15 text-emerald-500 ring-1 ring-emerald-500/50' : 'surface-subtle text-theme-muted'}`;
  document.getElementById('btn-p-0').className = `py-2.5 rounded-xl text-xs font-semibold transition ${!done ? 'bg-amber-500/15 text-amber-500 ring-1 ring-amber-500/40' : 'surface-subtle text-theme-muted'}`;
}

async function saveDailyForm(e) {
  e.preventDefault();
  if (!currentUser) return;
  const dateStr = selectedDailyDate || todayISO();
  const prev = dailyLogs[dateStr] || {};
  const meta = {
    protein: parseInt(document.getElementById('d-protein').value, 10) || 0,
    carbs: parseInt(document.getElementById('d-carbs').value, 10) || 0,
    fat: parseInt(document.getElementById('d-fat').value, 10) || 0,
    water: parseFloat(document.getElementById('d-water').value) || 0,
    prayers: parseInt(document.getElementById('d-prayers').value, 10) === 5 ? 5 : 0,
    reading: parseInt(document.getElementById('d-reading').value, 10) || 0,
    adhkar: document.getElementById('d-adhkar').checked,
    gratitude: document.getElementById('d-gratitude').value.trim(),
    targetsSnapshot: prev.targetsSnapshot || { ...targets },
  };

  const existingWorkout = workouts.find((w) => w.date === dateStr);
  const { error } = await sb.from('daily_logs').upsert({
    user_id: currentUser.id,
    log_date: dateStr,
    calories_kcal: parseInt(document.getElementById('d-kcal').value, 10) || 0,
    sport_type: existingWorkout?.type === 'Course' ? 'run' : existingWorkout?.type === 'Renfo' ? 'strength' : existingWorkout ? 'other' : 'none',
    energy: existingWorkout?.feeling || 4,
    notes: JSON.stringify(meta),
  }, { onConflict: 'user_id,log_date' });

  if (error) {
    showToast(`Erreur : ${error.message}`);
    return;
  }
  showToast(`Journée du ${formatShortDateFR(dateStr)} enregistrée`);
  await syncFromSupabase();
}

// 5. SPORT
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
    notes: JSON.stringify({
      protein: prev.protein || 0,
      carbs: prev.carbs || 0,
      fat: prev.fat || 0,
      water: prev.water || 0,
      prayers: prev.prayers || 0,
      reading: prev.reading || 0,
      adhkar: prev.adhkar || false,
      targetsSnapshot: prev.targetsSnapshot || { ...targets },
      workoutComment: comment,
      gratitude: prev.gratitude || '',
    }),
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

  // Calcul du prochain palier et du % d'accomplissement
  const nextGoal = latest ? getNextWeightGoal(latest.weight) : null;
  let milestonePct = 0;
  let deltaKg = null;
  let motivationLine = 'Enregistre une première pesée pour lancer le suivi vers ton cap.';

  if (latest && nextGoal) {
    const startWeight = first ? first.weight : latest.weight;
    const prevTargets = weightGoals
      .filter((g) => g.targetKg > nextGoal.targetKg)
      .sort((a, b) => a.targetKg - b.targetKg);
    const blockStart = prevTargets.length ? prevTargets[0].targetKg : startWeight;
    const totalSpan = Math.max(0.1, blockStart - nextGoal.targetKg);
    milestonePct = Math.min(100, Math.max(0, Math.round(((blockStart - latest.weight) / totalSpan) * 100)));
    deltaKg = (latest.weight - nextGoal.targetKg).toFixed(1);

    if (Number(deltaKg) <= 0) {
      motivationLine = `${nextGoal.label} (${nextGoal.targetKg} kg) verrouillé ! Cap sur la suite.`;
    } else if (milestonePct >= 75) {
      motivationLine = `Dernière ligne droite vers ${nextGoal.targetKg} kg : la régularité paie.`;
    } else if (milestonePct >= 40) {
      motivationLine = `Belle traction vers ${nextGoal.label} (${nextGoal.targetKg} kg). Chaque pesée compte.`;
    } else {
      motivationLine = `Focus sur la constance : encore ${deltaKg} kg pour atteindre ${nextGoal.label} (${nextGoal.targetKg} kg).`;
    }
  }

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Poids & Composition</h1>
          <p class="text-sm text-theme-secondary mt-0.5">Horizon dégagé : aujourd'hui + 3 mois</p>
        </div>
        <button onclick="document.getElementById('weighin-form-wrap').classList.toggle('hidden')" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">
          <i data-lucide="plus" class="w-4 h-4"></i> Nouvelle pesée
        </button>
      </div>

      <!-- Bandeau motivant : % d'accomplissement vers le prochain palier -->
      ${nextGoal ? `
        <div class="surface rounded-3xl p-5 sm:p-6 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs font-medium ${nextGoal.isFinal ? 'text-emerald-500' : 'text-amber-500'}">
              <i data-lucide="target" class="w-4 h-4"></i>
              <span>Prochain cap : ${nextGoal.label} (${nextGoal.targetKg} kg)</span>
            </div>
            <span class="text-2xl font-bold tracking-tight text-theme-primary">${milestonePct}%</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
            <div class="h-full rounded-full ${nextGoal.isFinal ? 'bg-emerald-500' : 'bg-amber-500'} transition-all" style="width:${milestonePct}%"></div>
          </div>
          <p class="text-xs text-theme-secondary">${motivationLine}</p>
        </div>
      ` : ''}

      <div id="weighin-form-wrap" class="hidden surface rounded-3xl p-6">
        <form onsubmit="addWeighIn(event)" class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div><label class="text-[11px] text-theme-secondary">Date</label><input type="date" id="b-date" value="${todayISO()}" required class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">Poids (kg)</label><input type="number" step="0.1" id="b-weight" value="${latest?.weight ?? ''}" required class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">BMR</label><input type="number" id="b-bmr" value="${latest?.bmr ?? ''}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
          <div><label class="text-[11px] text-theme-secondary">Graisse (%)</label><input type="number" step="0.01" id="b-fat" value="${latest?.fat ?? ''}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>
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
          <div>
            <div class="text-xs uppercase tracking-wider text-theme-muted font-medium">Courbe sélectionnée</div>
            <h2 class="text-lg font-semibold text-theme-primary mt-0.5">${meta.label} ${meta.unit ? `(${meta.unit})` : ''}</h2>
          </div>
          <div class="flex items-center gap-4 text-xs text-theme-secondary">
            <span>Min : <strong class="text-theme-primary">${minVal}</strong></span>
            <span>Max : <strong class="text-theme-primary">${maxVal}</strong></span>
          </div>
        </div>
        <div class="relative h-72 w-full"><canvas id="bodyChart"></canvas></div>
        ${selectedMetric === 'weight' && weightGoals.length ? `
          <div class="flex flex-wrap gap-2 mt-4 pt-3 border-t border-theme text-[11px]">
            ${weightGoals.map((g) => `
              <span class="px-2.5 py-1 rounded-full ${g.isFinal ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'} font-medium">
                ${g.label} : ${g.targetKg} kg
              </span>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        ${BODY_METRICS.map((m) => {
          const rawVal = latest ? latest[m.key] : null;
          const displayVal = rawVal === null
            ? '—'
            : m.key === 'fat'
              ? Number(rawVal).toFixed(2).replace('.', ',')
              : rawVal;
          const diff = latest && first ? (latest[m.key] - first[m.key]).toFixed(m.key === 'bmr' || m.key === 'visceral' ? 0 : m.key === 'fat' ? 2 : 1) : '0.0';
          return `
            <button onclick="selectBodyMetric('${m.key}')" class="surface metric-card rounded-2xl p-4 text-left ${m.key === selectedMetric ? 'active' : ''}">
              <div class="text-[11px] font-medium text-theme-secondary truncate">${m.label}</div>
              <div class="text-xl font-semibold text-theme-primary mt-1.5">${displayVal} <span class="text-xs font-normal text-theme-muted">${m.unit}</span></div>
              <div class="text-[11px] mt-1 font-medium" style="color:${m.color}">${Number(diff) > 0 ? '+' : ''}${String(diff).replace('.', ',')} ${m.unit}</div>
            </button>
          `;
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

// 3. Graphique avec horizon +3 mois, points bleus isolés et axes calibrés
function renderBodyChart() {
  const ctx = document.getElementById('bodyChart');
  if (!ctx) return;
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0];
  const isDark = document.documentElement.classList.contains('dark');
  const today = todayISO();
  const endDate = addMonthsISO(today, 3);

  // Construction de l'axe des dates : de la première pesée (ou aujourd'hui) jusqu'à aujourd'hui + 3 mois
  const startDate = bodyComp.length && bodyComp[0].date < today ? bodyComp[0].date : today;
  const labels = [];
  for (let d = new Date(startDate + 'T12:00:00'); d <= new Date(endDate + 'T12:00:00'); d.setDate(d.getDate() + 1)) {
    labels.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }

  // Mapping des mesures réelles (null sur les jours sans pesée)
  const dataByDate = {};
  bodyComp.forEach((x) => { dataByDate[x.date] = x[meta.key]; });
  const seriesData = labels.map((d) => (dataByDate[d] !== undefined ? dataByDate[d] : null));

  const datasets = [
    {
      label: meta.label,
      data: seriesData,
      borderColor: meta.color,
      backgroundColor: meta.color,
      showLine: false,     // Points seuls pour les mesures (distinct des lignes d'objectif)
      fill: false,
      pointRadius: 5.5,
      pointHoverRadius: 8,
      spanGaps: true,
    },
  ];

  // Paramétrage fin de l'axe Y selon la métrique
  const yScale = {
    grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' },
    ticks: { color: isDark ? '#71717a' : '#64748b' },
  };

  if (selectedMetric === 'weight' && weightGoals.length) {
    const goalVals = weightGoals.map((g) => g.targetKg);
    const actualVals = bodyComp.map((x) => x.weight);
    yScale.suggestedMin = Math.min(...goalVals, ...actualVals) - 1;
    yScale.suggestedMax = Math.max(...goalVals, ...actualVals) + 1;

    weightGoals.forEach((g) => {
      datasets.push({
        label: `${g.label} (${g.targetKg} kg)`,
        data: labels.map(() => g.targetKg),
        borderColor: g.isFinal ? '#10b981' : '#f59e0b',
        borderWidth: g.isFinal ? 2.2 : 1.6,
        borderDash: g.isFinal ? [] : [6, 6],
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false,
      });
    });
  } else if (selectedMetric === 'bmr') {
    yScale.min = 1800;
    yScale.max = 2500;
    yScale.ticks.stepSize = 50;
  } else if (selectedMetric === 'fat') {
    yScale.ticks.stepSize = 0.5;
    yScale.ticks.callback = (v) => Number(v).toFixed(2).replace('.', ',');
  } else if (selectedMetric === 'muscle') {
    yScale.ticks.stepSize = 0.5;
    yScale.ticks.callback = (v) => Number(v).toFixed(1).replace('.', ',');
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
        tooltip: {
          callbacks: {
            title: (items) => (items.length ? formatShortDateFR(items[0].label) : ''),
            label: (item) => {
              const val = item.raw;
              if (val === null || val === undefined) return '';
              if (selectedMetric === 'fat') return `${item.dataset.label} : ${Number(val).toFixed(2).replace('.', ',')} %`;
              return `${item.dataset.label} : ${val} ${meta.unit}`.trim();
            },
          },
        },
      },
      scales: {
        x: {
          grid: { color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' },
          ticks: {
            color: isDark ? '#71717a' : '#64748b',
            maxTicksLimit: 10,
            callback: function (val) {
              const raw = this.getLabelForValue(val);
              return raw ? `${raw.slice(8, 10)}/${raw.slice(5, 7)}` : '';
            },
          },
        },
        y: yScale,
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

// 7. OBJECTIFS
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
        <div class="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
          ${weightGoals.map((g) => `<div class="surface-subtle rounded-xl p-3"><div class="text-theme-muted">${g.label}</div><div class="font-semibold ${g.isFinal ? 'text-emerald-500' : 'text-amber-500'} mt-0.5">${g.targetKg} kg</div></div>`).join('')}
        </div>
      </div>
      <div class="surface rounded-3xl p-6 space-y-3">
        <h2 class="text-sm font-semibold text-theme-primary">Périodes spéciales (${specialPeriods.length})</h2>
        ${specialPeriods.map((p) => `<div class="surface-subtle rounded-2xl p-3.5 flex items-center justify-between text-xs"><span class="font-medium text-theme-primary">${p.title}</span><span class="font-mono text-theme-muted">${p.start_date} → ${p.end_date}</span></div>`).join('') || '<p class="text-xs text-theme-muted">Aucune période.</p>'}
      </div>
    </div>
  `;
}

// 8. PARAMÈTRES + EXPORT JSON
function renderSettings(container) {
  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div><h1 class="text-2xl font-semibold tracking-tight text-theme-primary">Paramètres</h1><p class="text-sm text-theme-secondary mt-0.5">Cibles quotidiennes, hebdomadaires & sauvegarde locale</p></div>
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
        <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-theme">
          <button type="button" onclick="exportBackupJSON()" class="px-4 py-2 rounded-xl surface-subtle text-xs font-medium text-theme-primary hover:border-emerald-500/40 transition flex items-center gap-2">
            <i data-lucide="download" class="w-3.5 h-3.5"></i> Exporter backup JSON
          </button>
          <button type="submit" class="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition">Sauvegarder</button>
        </div>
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
    renfoWeekly: parseInt(document.getElementById('s-renfo').value, 10) || 2,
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
