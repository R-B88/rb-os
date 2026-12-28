// =====================================================
// FORGE — Hybrid Athlete OS v4 (nettoyé : sans Escargot ni Objectifs)
// =====================================================
const SUPABASE_URL = 'https://dwzcomdlphgsfqrcqlph.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_2kp8HNiHhqWJ5eMT0PeJtQ_bLkr1Ysu';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const THEME_KEY = 'rb_os_theme_pref';
const TARGETS_KEY = 'rb_os_targets_v3';
const HADITH_LOOP_KEY = 'rb_os_hadiths_10_v2';

const DEFAULT_TARGETS = { kcal: 2000, protein: 175, carbs: 175, fat: 67, water: 2.5, renfoWeekly: 2, courseWeekly: 3, monthlyKm: 60 };

const BODY_METRICS = [
  { key: 'weight', label: 'Poids', unit: 'kg' },
  { key: 'bmr', label: 'Métabolisme de base', unit: 'kcal' },
  { key: 'fat', label: 'Graisse corporelle', unit: '%' },
  { key: 'muscle', label: 'Masse musculaire', unit: 'kg' },
  { key: 'visceral', label: 'Graisse viscérale', unit: '' },
  { key: 'bmi', label: 'IMC', unit: '' },
  { key: 'water', label: 'Eau corporelle', unit: '%' },
  { key: 'protein', label: 'Protéines', unit: '%' },
];

const NAV_ITEMS = [
  { id: 'home', label: 'Accueil', icon: 'home' },
  { id: 'agenda', label: 'Historique', icon: 'calendar' },
  { id: 'daily', label: 'Quotidien', icon: 'check-circle-2' },
  { id: 'sport', label: 'Sport', icon: 'activity' },
  { id: 'body', label: 'Poids & Compo', icon: 'trending-down' },
  { id: 'settings', label: 'Paramètres', icon: 'settings' },
];
// Mobile : Mission est ajoutée en tête par mission.js
const MOBILE_NAV = [
  { id: 'daily', label: 'Jour' },
  { id: 'agenda', label: 'Histo' },
  { id: 'sport', label: 'Sport' },
  { id: 'body', label: 'Poids' },
];

let currentThemePref = localStorage.getItem(THEME_KEY) || 'system';
let currentUser = null;
let currentView = 'home';
let selectedMetric = 'weight';
let selectedDailyDate = todayISO();
let calendarMonth = new Date(); calendarMonth.setDate(1);
let targets = loadTargets();
let dailyLogs = {};
let workouts = [];
let specialPeriods = [];
let bodyComp = [];
let weightGoals = [];
let dailyHadiths = [];
let hadithIndex = 0;

// ---------- Helpers ----------
function todayISO() { return fIso(new Date()); }
function fIso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function fAdd(ds, n) { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return fIso(d); }
const fmtMin = (m) => (!m ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`);
function formatShortDateFR(ds) { if (!ds) return '—'; const [y, m, d] = ds.split('-'); return `${d}/${m}/${y}`; }
function loadTargets() { try { return { ...DEFAULT_TARGETS, ...(JSON.parse(localStorage.getItem(TARGETS_KEY)) || {}) }; } catch { return { ...DEFAULT_TARGETS }; } }
function saveTargets() { localStorage.setItem(TARGETS_KEY, JSON.stringify(targets)); }
function showToast(message) {
  const c = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = 'surface px-4 py-2.5 rounded-xl text-xs font-medium text-theme-primary flex items-center gap-2 fade-in pointer-events-auto';
  t.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500"></span>${message}`;
  c.appendChild(t); setTimeout(() => t.remove(), 2600);
}
function refresh() { renderView(); lucide.createIcons(); }

// Score du jour — utilisé par mission.js (XP)
function getDayScore(ds) {
  const log = dailyLogs[ds];
  const hasSport = workouts.some((w) => w.date === ds);
  if (!log && !hasSport) return { score: 0, logged: false, kcalOk: false, prayersOk: false, hasSport: false };
  const kT = log?.targetsSnapshot?.kcal || targets.kcal;
  const kcalOk = Boolean(log && log.kcal > 0 && log.kcal <= kT + 100);
  const prayersOk = Boolean(log && log.prayers === 5);
  return { score: (kcalOk ? 40 : 0) + (prayersOk ? 30 : 0) + (hasSport ? 30 : 0), logged: true, kcalOk, prayersOk, hasSport };
}

// ---------- Thème ----------
function applyTheme(pref) {
  currentThemePref = pref; localStorage.setItem(THEME_KEY, pref);
  const isDark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', isDark);
  document.querySelectorAll('[data-theme-choice]').forEach((b) => {
    const a = b.dataset.themeChoice === pref;
    b.classList.toggle('bg-emerald-500/15', a); b.classList.toggle('text-emerald-500', a);
    b.classList.toggle('font-medium', a); b.classList.toggle('text-theme-secondary', !a);
  });
  if (window.activeChart) refresh();
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (currentThemePref === 'system') applyTheme('system'); });
document.querySelectorAll('[data-theme-choice]').forEach((b) => b.addEventListener('click', () => applyTheme(b.dataset.themeChoice)));
document.getElementById('mobile-theme-cycle').addEventListener('click', () => {
  const o = ['system', 'light', 'dark']; const n = o[(o.indexOf(currentThemePref) + 1) % 3];
  applyTheme(n); showToast(`Thème : ${n === 'system' ? 'Système' : n === 'light' ? 'Clair' : 'Sombre'}`);
});

// ---------- Auth ----------
function openLockModal() {
  const m = document.getElementById('lock-modal'); m.classList.remove('hidden'); m.classList.add('flex');
  document.getElementById('auth-user-label').textContent = currentUser ? `Connecté : ${currentUser.email}` : 'Déconnecté';
  document.getElementById('auth-modal-status').textContent = '';
}
function closeLockModal() { const m = document.getElementById('lock-modal'); m.classList.add('hidden'); m.classList.remove('flex'); }
async function handleSupabaseLogin(e) {
  e.preventDefault();
  const st = document.getElementById('auth-modal-status'); st.textContent = 'Connexion…';
  const { error } = await sb.auth.signInWithPassword({ email: document.getElementById('auth-email').value.trim(), password: document.getElementById('auth-password').value });
  if (error) { st.textContent = `Erreur : ${error.message}`; return; }
  closeLockModal(); showToast('Session Supabase active');
}
async function handleSupabaseLogout() { await sb.auth.signOut(); closeLockModal(); showToast('Déconnecté'); }

// ---------- Données ----------
function parseNotesMeta(notes) {
  if (!notes) return {};
  try { const p = JSON.parse(notes); return p && typeof p === 'object' ? p : { text: notes }; } catch { return { text: notes }; }
}
async function loadDailyHadithLoop(force = false) {
  const today = todayISO();
  if (!force) {
    try {
      const c = JSON.parse(localStorage.getItem(HADITH_LOOP_KEY) || 'null');
      if (c && c.date === today && Array.isArray(c.items) && c.items.length) { dailyHadiths = c.items; hadithIndex = 0; return; }
    } catch {}
  }
  const { data, error } = await sb.rpc('get_random_hadiths', { p_limit: 10 });
  if (!error && Array.isArray(data) && data.length) {
    dailyHadiths = data.slice(0, 10); hadithIndex = 0;
    localStorage.setItem(HADITH_LOOP_KEY, JSON.stringify({ date: today, items: dailyHadiths }));
  }
}
async function syncFromSupabase() {
  if (!currentUser) { dailyLogs = {}; workouts = []; specialPeriods = []; bodyComp = []; weightGoals = []; dailyHadiths = []; refresh(); return; }
  const [mRes, lRes, pRes, gRes] = await Promise.all([
    sb.from('body_metrics').select('measured_on, weight_kg, bmi, body_fat_pct, visceral_fat, bmr_kcal, water_pct, protein_pct, muscle_kg').order('measured_on', { ascending: true }),
    sb.from('daily_logs').select('log_date, calories_kcal, sport_type, energy, notes').order('log_date', { ascending: false }),
    sb.from('special_periods').select('id, title, start_date, end_date, category, notes').order('start_date', { ascending: false }),
    sb.from('weight_goals').select('label, target_kg, is_final').order('target_kg', { ascending: false }),
  ]);
  if (!mRes.error) {
    bodyComp = (mRes.data || []).map((r) => ({
      date: r.measured_on, weight: Number(r.weight_kg ?? 0), bmr: Number(r.bmr_kcal ?? 0), fat: Number(r.body_fat_pct ?? 0),
      muscle: Number(r.muscle_kg ?? 0), visceral: Number(r.visceral_fat ?? 0), bmi: Number(r.bmi ?? 0),
      water: Number(r.water_pct ?? 0), protein: Number(r.protein_pct ?? 0),
    }));
  }
  if (!lRes.error) {
    const map = {}; const ws = [];
    (lRes.data || []).forEach((row) => {
      const m = parseNotesMeta(row.notes);
      map[row.log_date] = {
        kcal: Number(row.calories_kcal ?? 0), protein: Number(m.protein ?? 0), carbs: Number(m.carbs ?? 0), fat: Number(m.fat ?? 0),
        water: Number(m.water ?? 0), prayers: Number(m.prayers ?? 0) === 5 ? 5 : 0, reading: Number(m.reading ?? 0),
        adhkar: Boolean(m.adhkar), gratitude: m.gratitude || '', targetsSnapshot: m.targetsSnapshot || { ...targets },
        workoutComment: m.workoutComment || '', workoutDuration: Number(m.workoutDuration || 0), workoutKm: Number(m.workoutKm || 0),
      };
      if (row.sport_type && row.sport_type !== 'none') {
        ws.push({
          id: row.log_date, date: row.log_date,
          type: row.sport_type === 'run' ? 'Course' : row.sport_type === 'strength' ? 'Renfo' : 'Mobilité',
          feeling: Number(row.energy ?? 3), comment: m.workoutComment || '',
          duration: Number(m.workoutDuration || 0), km: Number(m.workoutKm || 0),
        });
      }
    });
    dailyLogs = map; workouts = ws;
  }
  if (!pRes.error) specialPeriods = pRes.data || [];
  if (!gRes.error) weightGoals = (gRes.data || []).map((g) => ({ label: g.label, targetKg: Number(g.target_kg), isFinal: Boolean(g.is_final) }));
  await loadDailyHadithLoop(false);
  refresh();
}
function cycleHadith(delta) { if (!dailyHadiths.length) return; hadithIndex = (hadithIndex + delta + dailyHadiths.length) % dailyHadiths.length; refresh(); }
async function redrawHadithLoop() { await loadDailyHadithLoop(true); showToast('Nouveau tirage de 10 hadiths'); refresh(); }
function exportBackupJSON() {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), targets, weightGoals, bodyComp, dailyLogs, workouts, specialPeriods }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = `forge-backup-${todayISO()}.json`; a.click(); URL.revokeObjectURL(url);
  showToast('Backup JSON téléchargé');
}

// ---------- Navigation ----------
function renderNav() {
  document.getElementById('desktop-nav').innerHTML = NAV_ITEMS.map((i) => `
    <button type="button" onclick="navigate('${i.id}')" class="nav-btn w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm ${currentView === i.id ? 'active' : ''}">
      <i data-lucide="${i.icon}" class="w-4 h-4"></i><span>${i.label}</span></button>`).join('');
  document.getElementById('mobile-nav').innerHTML = MOBILE_NAV.map((n) => {
    const item = NAV_ITEMS.find((x) => x.id === n.id); const a = currentView === n.id;
    return `<button type="button" onclick="navigate('${n.id}')" class="flex flex-col items-center gap-1 px-2 py-1 rounded-xl transition ${a ? 'text-emerald-500 font-medium' : 'text-theme-muted'}">
      <i data-lucide="${item.icon}" class="w-5 h-5"></i><span class="text-[10px]">${n.label}</span></button>`;
  }).join('');
  const pill = document.getElementById('auth-pill');
  if (pill) {
    pill.textContent = currentUser ? 'Connecté' : 'Login';
    pill.className = currentUser ? 'text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500 font-medium' : 'text-[10px] px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-400 font-medium';
  }
}
function navigate(view) { currentView = view; renderNav(); refresh(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function openDailyForDate(ds) { selectedDailyDate = ds; closeDayDrawer(); navigate('daily'); }
function getWeeklyCounts() {
  const cutoff = fAdd(todayISO(), -6); const w = workouts.filter((x) => x.date >= cutoff);
  return { renfo: w.filter((x) => x.type === 'Renfo').length, course: w.filter((x) => x.type === 'Course').length, other: w.filter((x) => x.type === 'Mobilité').length };
}

function renderView() {
  const c = document.getElementById('app-content');
  if (window.activeChart) { window.activeChart.destroy(); window.activeChart = null; }
  if (!currentUser) {
    c.innerHTML = `<div class="surface rounded-3xl p-8 max-w-md mx-auto mt-10 text-center space-y-4 fade-in">
      <h1 class="text-xl font-semibold text-theme-primary">Connexion requise</h1>
      <p class="text-sm text-theme-secondary">Connecte-toi à ton compte Supabase pour charger tes données FORGE.</p>
      <button type="button" onclick="openLockModal()" class="px-5 py-2.5 rounded-xl btn-primary text-sm font-medium">Ouvrir la connexion</button></div>`;
    return;
  }
  const views = { home: renderHome, agenda: renderAgenda, daily: renderDaily, sport: renderSport, body: renderBody, settings: renderSettings };
  (views[currentView] || renderHome)(c);
}

const SPORT_TYPES = {
  Course: { icon: 'footprints', color: 'text-emerald-500', bg: 'bg-emerald-500/15' },
  Renfo: { icon: 'dumbbell', color: 'text-violet-500', bg: 'bg-violet-500/15' },
  'Mobilité': { icon: 'bike', color: 'text-sky-500', bg: 'bg-sky-500/15' },
};
const hasPlan = () => typeof sessionPlan === 'function';
const getCheckin = (ds) => (typeof checkins !== 'undefined' ? checkins[ds] : null);

// ---------- ACCUEIL ----------
function renderHome(container) {
  const today = todayISO();
  const tl = dailyLogs[today] || { kcal: 0, protein: 0, targetsSnapshot: targets };
  const kT = tl.targetsSnapshot?.kcal || targets.kcal;
  const kcalPct = Math.min(100, Math.round((tl.kcal / (kT || 1)) * 100));
  const protPct = Math.min(100, Math.round(((tl.protein || 0) / (targets.protein || 1)) * 100));
  const weekly = getWeeklyCounts();
  const lb = bodyComp[bodyComp.length - 1];
  const h = dailyHadiths[hadithIndex % (dailyHadiths.length || 1)];
  const counter = dailyHadiths.length ? `${hadithIndex + 1}/${dailyHadiths.length}` : '0/10';
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <div class="pt-1 flex flex-wrap items-end justify-between gap-3">
      <div><div class="text-xs font-medium uppercase tracking-widest text-theme-muted">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-theme-primary mt-2">Bonjour, <span class="text-gradient">Rabii</span></h1></div>
      <button type="button" onclick="syncFromSupabase()" class="px-3.5 py-2 rounded-full surface text-xs font-medium text-theme-secondary flex items-center gap-1.5"><i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Synchroniser</button>
    </div>
    <div class="surface rounded-3xl p-6 sm:p-8">
      <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
        <span class="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500"><i data-lucide="sparkles" class="w-3 h-3"></i><span dir="rtl" class="font-arabic text-xs leading-none">حديث اليوم</span><span>· ${counter}</span></span>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="cycleHadith(-1)" class="px-2.5 py-1 rounded-lg surface-subtle text-xs text-theme-secondary" aria-label="Hadith précédent">‹</button>
          <button type="button" onclick="cycleHadith(1)" class="px-2.5 py-1 rounded-lg surface-subtle text-xs text-theme-secondary" aria-label="Hadith suivant">›</button>
          <button type="button" onclick="redrawHadithLoop()" class="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-500 text-xs font-medium">Nouveau tirage</button>
        </div>
      </div>
      <p dir="rtl" class="font-arabic text-right text-2xl sm:text-[1.75rem] text-theme-primary leading-loose">${h ? `« ${h.arabic} »` : 'Aucun hadith chargé.'}</p>
      <div class="mt-5 pt-4 border-t border-theme flex flex-wrap items-center justify-between gap-2 text-xs">
        <span class="text-theme-secondary font-medium">${h?.topic || 'Tirage quotidien'}</span><span dir="rtl" class="font-arabic text-sm text-theme-muted">${h?.source || ''}</span>
      </div>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <button type="button" onclick="openDailyForDate('${today}')" class="surface rounded-2xl p-5 text-left">
        <div class="flex items-center justify-between text-xs text-theme-secondary"><span>Nutrition du jour</span><i data-lucide="utensils" class="w-4 h-4 text-theme-muted"></i></div>
        <div class="flex items-baseline gap-1.5 mt-3"><span class="text-3xl font-bold text-theme-primary">${tl.kcal}</span><span class="text-xs text-theme-muted">/ ${kT} kcal</span></div>
        <div class="mt-3 space-y-2 text-[11px] text-theme-secondary">
          <div><div class="flex justify-between"><span>Calories</span><span>${kcalPct}%</span></div><div class="h-1.5 rounded-full bg-black/5 dark:bg-white/10 mt-1 overflow-hidden"><div class="h-full btn-primary" style="width:${kcalPct}%"></div></div></div>
          <div><div class="flex justify-between"><span>Protéines ${tl.protein || 0} / ${targets.protein} g</span><span>${protPct}%</span></div><div class="h-1.5 rounded-full bg-black/5 dark:bg-white/10 mt-1 overflow-hidden"><div class="h-full bg-violet-500" style="width:${protPct}%"></div></div></div>
        </div>
      </button>
      <button type="button" onclick="navigate('sport')" class="surface rounded-2xl p-5 text-left">
        <div class="flex items-center justify-between text-xs text-theme-secondary"><span>Sport · 7 derniers jours</span><i data-lucide="activity" class="w-4 h-4 text-theme-muted"></i></div>
        <div class="mt-3 space-y-2.5 text-sm">
          <div class="flex justify-between"><span class="text-theme-secondary">Course</span><span class="font-semibold text-theme-primary">${weekly.course} / ${targets.courseWeekly}</span></div>
          <div class="flex justify-between"><span class="text-theme-secondary">Musculation</span><span class="font-semibold text-theme-primary">${weekly.renfo} / ${targets.renfoWeekly}</span></div>
          <div class="flex justify-between"><span class="text-theme-secondary">Cardio / mobilité</span><span class="font-semibold text-theme-primary">${weekly.other}</span></div>
        </div>
      </button>
      <button type="button" onclick="navigate('body')" class="surface rounded-2xl p-5 text-left">
        <div class="flex items-center justify-between text-xs text-theme-secondary"><span>Dernière pesée</span><i data-lucide="scale" class="w-4 h-4 text-theme-muted"></i></div>
        <div class="flex items-baseline gap-1.5 mt-3"><span class="text-3xl font-bold text-theme-primary">${lb ? lb.weight.toFixed(1) : '—'}</span><span class="text-sm text-theme-muted">kg</span></div>
        <div class="text-xs text-theme-secondary mt-2">${lb ? `${formatShortDateFR(lb.date)} · graisse ${lb.fat}% · muscle ${lb.muscle} kg` : 'Aucune pesée'}</div>
        <div class="text-xs text-emerald-500 font-medium mt-3">Objectif : 89 kg au 30/06</div>
      </button>
    </div>
    <div class="flex flex-wrap items-center gap-3">
      <button type="button" onclick="openDailyForDate('${today}')" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-full btn-primary text-sm font-semibold"><i data-lucide="plus" class="w-4 h-4"></i> Saisir ma journée</button>
      <button type="button" onclick="navigate('agenda')" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-full surface text-theme-primary text-sm font-medium"><i data-lucide="calendar" class="w-4 h-4 text-theme-muted"></i> Historique</button>
    </div>
  </div>`;
}

// ---------- HISTORIQUE ----------
function changeMonth(d) { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + d, 1); refresh(); }
function resetToTodayMonth() { calendarMonth = new Date(); calendarMonth.setDate(1); refresh(); }
function closeDayDrawer() {
  document.getElementById('day-drawer-backdrop').classList.add('hidden');
  document.getElementById('day-drawer').classList.add('translate-x-full');
}
function dayFlags(ds) {
  const log = dailyLogs[ds]; const kT = log?.targetsSnapshot?.kcal || targets.kcal;
  return {
    log, kcalOk: Boolean(log && log.kcal > 0 && log.kcal <= kT + 100), kcalOver: Boolean(log && log.kcal > kT + 100),
    sport: workouts.filter((w) => w.date === ds), weigh: bodyComp.find((b) => b.date === ds), ci: getCheckin(ds),
    plan: hasPlan() && typeof MISSION !== 'undefined' && ds >= MISSION.start ? dayStatus(ds) : null,
  };
}
function renderAgenda(container) {
  const y = calendarMonth.getFullYear(), mo = calendarMonth.getMonth();
  const monthName = calendarMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const startW = (new Date(y, mo, 1).getDay() + 6) % 7, dim = new Date(y, mo + 1, 0).getDate(), today = todayISO();
  let logged = 0, kOk = 0, sessions = 0, km = 0, planDays = 0, planDone = 0, cells = '';
  for (let i = 0; i < startW; i++) cells += '<div></div>';
  for (let d = 1; d <= dim; d++) {
    const ds = `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const f = dayFlags(ds), future = ds > today;
    if (f.log) logged++; if (f.kcalOk) kOk++;
    sessions += f.sport.length; km += f.sport.reduce((s, w) => s + (w.km || 0), 0);
    let ring = '';
    if (f.plan && !f.plan.rest && ds < today) { planDays++; if (f.plan.complete) { planDone++; ring = 'border-emerald-500/70'; } else ring = 'border-rose-400/60'; }
    const dot = (cls) => `<span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${cls}"></span>`;
    cells += `<button type="button" onclick="openDayDrawer('${ds}')" aria-label="Voir le ${d}" class="aspect-square sm:aspect-auto sm:h-24 rounded-xl sm:rounded-2xl p-1.5 sm:p-2.5 flex flex-col justify-between text-left transition surface-subtle border ${ring} ${future ? 'opacity-50' : ''} ${ds === today ? 'ring-2 ring-emerald-500' : ''}">
      <span class="text-[11px] sm:text-sm font-semibold ${ds === today ? 'text-emerald-500' : 'text-theme-primary'}">${d}</span>
      <div class="flex items-center gap-0.5 sm:gap-1 flex-wrap">
        ${f.log ? dot(f.kcalOk ? 'bg-emerald-500' : f.kcalOver ? 'bg-rose-500' : 'bg-amber-400') : ''}${f.sport.length ? dot('bg-violet-500') : ''}${f.weigh ? dot('bg-sky-500') : ''}${f.ci ? dot('bg-zinc-400') : ''}
      </div></button>`;
  }
  const adh = planDays ? Math.round((planDone / planDays) * 100) : null;
  const kpi = (l, v) => `<div class="surface rounded-2xl p-4"><div class="text-xs text-theme-muted">${l}</div><div class="text-2xl font-bold text-theme-primary mt-1">${v}</div></div>`;
  const leg = (c, l) => `<span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full ${c}"></span>${l}</span>`;
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Historique</h1><p class="text-sm text-theme-secondary mt-0.5">Touche un jour pour voir tout ce qui a été loggé.</p></div>
      <div class="flex items-center gap-2">
        <button type="button" onclick="changeMonth(-1)" class="p-2.5 rounded-full surface-subtle text-theme-secondary" aria-label="Mois précédent"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
        <button type="button" onclick="resetToTodayMonth()" class="px-3.5 py-2 rounded-full surface-subtle text-xs font-medium text-theme-primary">Aujourd'hui</button>
        <button type="button" onclick="changeMonth(1)" class="p-2.5 rounded-full surface-subtle text-theme-secondary" aria-label="Mois suivant"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
      </div>
    </div>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
      ${kpi('Jours loggés', logged)}${kpi('Calories OK', `${kOk}<span class="text-sm text-theme-muted font-medium"> / ${logged}</span>`)}
      ${kpi(`Séances${km ? ` · ${km.toFixed(1)} km` : ''}`, sessions)}${kpi('Plan respecté', adh != null ? adh + '%' : '—')}
    </div>
    <div class="surface rounded-3xl p-3 sm:p-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 px-1">
        <h2 class="text-base font-semibold capitalize text-theme-primary">${monthName}</h2>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-theme-secondary">${leg('bg-emerald-500', 'Kcal OK')}${leg('bg-rose-500', 'Kcal dépassées')}${leg('bg-violet-500', 'Sport')}${leg('bg-sky-500', 'Pesée')}${leg('bg-zinc-400', 'Check-in')}</div>
      </div>
      <div class="grid grid-cols-7 gap-1 sm:gap-2 mb-1.5 text-center text-[10px] sm:text-[11px] font-medium text-theme-muted uppercase"><div>L</div><div>M</div><div>M</div><div>J</div><div>V</div><div>S</div><div>D</div></div>
      <div class="grid grid-cols-7 gap-1 sm:gap-2">${cells}</div>
      <p class="text-[11px] text-theme-muted mt-3 px-1">Bordure verte : séances prévues faites · rouge : séance prévue manquée.</p>
    </div>
  </div>`;
}
function drawerRow(l, v) { return `<div class="flex justify-between gap-3 py-1.5"><span class="text-theme-secondary">${l}</span><span class="font-medium text-theme-primary text-right">${v}</span></div>`; }
function drawerBlock(t, c, inner) { return `<section class="space-y-2"><div class="text-[11px] font-semibold uppercase tracking-wider ${c}">${t}</div><div class="surface-subtle rounded-2xl p-4 text-sm divide-y divide-black/5 dark:divide-white/5">${inner}</div></section>`; }
function openDayDrawer(ds) {
  document.getElementById('drawer-date-title').textContent = new Date(ds + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const f = dayFlags(ds); const today = todayISO();
  const periods = specialPeriods.filter((p) => p.start_date <= ds && p.end_date >= ds);
  let html = `<button type="button" onclick="openDailyForDate('${ds}')" class="w-full py-3 rounded-full btn-primary text-sm font-semibold">Éditer cette journée</button>`;
  let empty = true;
  if (periods.length) html += drawerBlock('Période', 'text-amber-500', periods.map((p) => drawerRow(p.title, `${formatShortDateFR(p.start_date)} → ${formatShortDateFR(p.end_date)}`)).join(''));
  if (f.plan && !f.plan.rest) html += drawerBlock('Plan du jour', 'text-emerald-500', f.plan.items.map((i) => drawerRow(i.label, i.done ? '<span class="text-emerald-500">✓ Fait</span>' : ds < today ? '<span class="text-rose-400">Manqué</span>' : 'À faire')).join(''));
  if (f.sport.length) {
    empty = false;
    html += drawerBlock('Sport', 'text-violet-500', f.sport.map((w) => `<div class="py-2">
      <div class="flex justify-between"><span class="font-semibold text-theme-primary">${w.type}</span><span class="text-xs text-theme-muted">Ressenti ${w.feeling}/5</span></div>
      <div class="text-xs text-theme-secondary mt-0.5">${[w.duration ? fmtMin(w.duration) : '', w.km ? w.km + ' km' : '', w.type === 'Course' && w.duration && w.km ? paceStr(w.duration, w.km) + '/km' : ''].filter(Boolean).join(' · ') || '—'}</div>
      ${w.comment ? `<div class="text-xs italic text-theme-secondary mt-1">${w.comment}</div>` : ''}</div>`).join(''));
  }
  if (f.log) {
    empty = false; const s = f.log.targetsSnapshot || targets;
    html += drawerBlock('Nutrition', 'text-emerald-500', drawerRow('Calories', `${f.log.kcal} / ${s.kcal} kcal ${f.kcalOk ? '✓' : ''}`) + drawerRow('Protéines', `${f.log.protein} / ${s.protein} g`) + drawerRow('Glucides', `${f.log.carbs} g`) + drawerRow('Lipides', `${f.log.fat} g`) + drawerRow('Eau', `${f.log.water} L`));
    html += drawerBlock('Spirituel', 'text-amber-500', drawerRow('Prières', f.log.prayers === 5 ? '5 / 5 ✓' : '—') + drawerRow('Lecture', `${f.log.reading || 0} min`) + drawerRow('Adhkar', f.log.adhkar ? 'Fait' : '—') + (f.log.gratitude ? `<div class="pt-2 text-xs italic text-theme-secondary">« ${f.log.gratitude} »</div>` : ''));
  }
  if (f.weigh) { empty = false; html += drawerBlock('Pesée', 'text-sky-500', BODY_METRICS.map((m) => drawerRow(m.label, `${f.weigh[m.key] || '—'} ${m.unit}`)).join('')); }
  if (f.ci) {
    empty = false;
    const sl = (m) => (typeof fmtSleep === 'function' ? fmtSleep(m) : fmtMin(m));
    html += drawerBlock('Check-in', 'text-theme-muted', drawerRow('FC repos', f.ci.rhr ? `${f.ci.rhr} bpm` : '—') + drawerRow('Sommeil', f.ci.sleep_min ? sl(f.ci.sleep_min) : '—') + drawerRow('Score Circular', f.ci.sleep_score != null ? `${f.ci.sleep_score}/100` : '—') + drawerRow('Gêne ITB', `${f.ci.itb_pain ?? 0}/10`) + (f.ci.notes ? `<div class="pt-2 text-xs italic text-theme-secondary">${f.ci.notes}</div>` : ''));
  }
  if (empty) html += '<div class="surface-subtle rounded-2xl p-5 text-sm text-theme-muted text-center">Rien de loggé ce jour.</div>';
  document.getElementById('drawer-content').innerHTML = html;
  document.getElementById('day-drawer-backdrop').classList.remove('hidden');
  document.getElementById('day-drawer').classList.remove('translate-x-full');
  lucide.createIcons();
}

// ---------- QUOTIDIEN ----------
function renderDaily(container) {
  const ds = selectedDailyDate || todayISO();
  const log = dailyLogs[ds] || { kcal: 0, protein: 0, carbs: 0, fat: 0, water: 0, prayers: 0, reading: 0, adhkar: false, gratitude: '', targetsSnapshot: { ...targets } };
  const snap = log.targetsSnapshot || targets; const pd = log.prayers === 5;
  const inp = 'w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm';
  const fld = (id, l, v, step = '1', cls = '') => `<div class="${cls}"><label for="${id}" class="block text-xs text-theme-secondary mb-1.5">${l}</label><input type="number" inputmode="decimal" step="${step}" id="${id}" value="${v}" class="${inp}"/></div>`;
  container.innerHTML = `
  <div class="space-y-6 fade-in">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Quotidien</h1><p class="text-sm text-theme-secondary mt-0.5">Édite aujourd'hui ou n'importe quelle date passée.</p></div>
      <label class="flex items-center gap-2 text-xs text-theme-secondary"><span>Date :</span><input type="date" value="${ds}" onchange="selectedDailyDate=this.value; refresh();" class="px-3 py-1.5 rounded-xl surface-subtle text-sm text-theme-primary"/></label>
    </div>
    <form onsubmit="saveDailyForm(event)" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div class="surface rounded-3xl p-6 space-y-5">
        <div class="flex items-center justify-between"><h2 class="font-semibold text-base text-theme-primary flex items-center gap-2"><i data-lucide="utensils" class="w-4 h-4 text-emerald-500"></i> Nutrition & Eau</h2><span class="text-[11px] text-theme-muted">Cible : ${snap.kcal} kcal</span></div>
        <div class="grid grid-cols-2 gap-4">${fld('d-kcal', 'Calories (kcal)', log.kcal, '1', 'col-span-2')}${fld('d-protein', 'Protéines (g)', log.protein)}${fld('d-carbs', 'Glucides (g)', log.carbs)}${fld('d-fat', 'Lipides (g)', log.fat)}${fld('d-water', 'Eau (L)', log.water, '0.1')}</div>
      </div>
      <div class="surface rounded-3xl p-6 space-y-5">
        <h2 class="font-semibold text-base text-theme-primary flex items-center gap-2"><i data-lucide="moon-star" class="w-4 h-4 text-amber-500"></i> Suivi spirituel</h2>
        <div class="space-y-2">
          <div class="flex justify-between text-xs"><span class="text-theme-secondary">Prières du jour</span><span id="prayer-label" class="font-semibold ${pd ? 'text-emerald-500' : 'text-theme-muted'}">${pd ? '5 / 5 accomplies' : 'Non renseigné'}</span></div>
          <div class="grid grid-cols-2 gap-2.5">
            <button type="button" onclick="setPrayersBinary(true)" id="btn-p-5" class="py-2.5 rounded-xl text-xs font-semibold"></button>
            <button type="button" onclick="setPrayersBinary(false)" id="btn-p-0" class="py-2.5 rounded-xl text-xs font-semibold"></button>
          </div>
          <input type="hidden" id="d-prayers" value="${pd ? 5 : 0}"/>
        </div>
        <div class="grid grid-cols-2 gap-4">${fld('d-reading', 'Lecture / Coran (min)', log.reading)}
          <div class="flex items-end"><label class="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl surface-subtle cursor-pointer"><span class="text-theme-primary text-xs font-medium">Adhkar</span><input type="checkbox" id="d-adhkar" ${log.adhkar ? 'checked' : ''} class="accent-emerald-500 w-4 h-4"/></label></div></div>
        <div><label for="d-gratitude" class="block text-xs text-theme-secondary mb-1.5">Gratitude / note</label><input type="text" id="d-gratitude" value="${(log.gratitude || '').replace(/"/g, '&quot;')}" class="${inp}"/></div>
      </div>
      <div class="lg:col-span-2 flex justify-end"><button type="submit" class="w-full sm:w-auto px-6 py-3 rounded-full btn-primary text-sm font-semibold">Enregistrer le ${formatShortDateFR(ds)}</button></div>
    </form>
  </div>`;
  setPrayersBinary(pd);
}
function setPrayersBinary(done) {
  document.getElementById('d-prayers').value = done ? 5 : 0;
  const l = document.getElementById('prayer-label');
  l.textContent = done ? '5 / 5 accomplies' : 'Non renseigné'; l.className = `font-semibold ${done ? 'text-emerald-500' : 'text-theme-muted'}`;
  const on = 'bg-emerald-500/15 text-emerald-500 ring-1 ring-emerald-500/50', off = 'surface-subtle text-theme-muted';
  const b5 = document.getElementById('btn-p-5'), b0 = document.getElementById('btn-p-0');
  b5.className = `py-2.5 rounded-xl text-xs font-semibold transition ${done ? on : off}`; b5.textContent = '5 / 5 accomplies';
  b0.className = `py-2.5 rounded-xl text-xs font-semibold transition ${!done ? 'bg-amber-500/15 text-amber-500 ring-1 ring-amber-500/40' : off}`; b0.textContent = 'Pas toutes';
}
async function saveDailyForm(e) {
  e.preventDefault(); if (!currentUser) return;
  const ds = selectedDailyDate || todayISO(); const prev = dailyLogs[ds] || {};
  const n = (id, f = parseInt) => f(document.getElementById(id).value, 10) || 0;
  const w = workouts.find((x) => x.date === ds);
  const meta = {
    protein: n('d-protein'), carbs: n('d-carbs'), fat: n('d-fat'), water: n('d-water', parseFloat),
    prayers: n('d-prayers') === 5 ? 5 : 0, reading: n('d-reading'), adhkar: document.getElementById('d-adhkar').checked,
    gratitude: document.getElementById('d-gratitude').value.trim(), targetsSnapshot: prev.targetsSnapshot || { ...targets },
    // conserve la séance déjà loggée ce jour-là
    workoutComment: prev.workoutComment || '', workoutDuration: prev.workoutDuration || 0, workoutKm: prev.workoutKm || 0,
  };
  const { error } = await sb.from('daily_logs').upsert({
    user_id: currentUser.id, log_date: ds, calories_kcal: n('d-kcal'),
    sport_type: w?.type === 'Course' ? 'run' : w?.type === 'Renfo' ? 'strength' : w ? 'other' : 'none',
    energy: w?.feeling || 4, notes: JSON.stringify(meta),
  }, { onConflict: 'user_id,log_date' });
  if (error) { showToast(`Erreur : ${error.message}`); return; }
  showToast(`Journée du ${formatShortDateFR(ds)} enregistrée`);
  await syncFromSupabase();
}

// ---------- SPORT ----------
function paceStr(min, km) { if (!min || !km) return ''; const s = Math.round((min * 60) / km); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function renderSport(container) {
  const today = todayISO();
  const monday = fAdd(today, -((new Date(today + 'T12:00:00').getDay() + 6) % 7));
  const weekW = workouts.filter((w) => w.date >= monday && w.date <= today);
  const planned = { Course: 0, Renfo: 0, 'Mobilité': 0 };
  if (hasPlan()) for (let i = 0; i < 7; i++) sessionPlan(fAdd(monday, i)).forEach((p) => { planned[p.type]++; });
  else { planned.Course = targets.courseWeekly; planned.Renfo = targets.renfoWeekly; }
  const weekKm = weekW.reduce((s, w) => s + (w.km || 0), 0), weekMin = weekW.reduce((s, w) => s + (w.duration || 0), 0);
  const ring = (type, label) => {
    const done = weekW.filter((w) => w.type === type).length, goal = planned[type] || 0;
    const pct = goal ? Math.min(100, Math.round((done / goal) * 100)) : done ? 100 : 0; const t = SPORT_TYPES[type];
    return `<div class="surface rounded-2xl p-4 flex items-center gap-3">
      <div class="relative w-14 h-14 shrink-0 rounded-full" style="background:conic-gradient(#ff5b23 ${pct * 3.6}deg, var(--bg-subtle) 0)">
        <div class="absolute inset-1.5 rounded-full flex items-center justify-center" style="background:var(--bg-app)"><i data-lucide="${t.icon}" class="w-5 h-5 ${t.color}"></i></div></div>
      <div class="min-w-0"><div class="text-xs text-theme-muted">${label}</div><div class="text-xl font-bold text-theme-primary">${done}<span class="text-sm text-theme-muted font-medium"> / ${goal}</span></div></div></div>`;
  };
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const s = fAdd(monday, -7 * i), e = fAdd(s, 6), ws = workouts.filter((w) => w.date >= s && w.date <= e);
    weeks.push({ label: s.slice(8, 10) + '/' + s.slice(5, 7), run: ws.filter((w) => w.type === 'Course').length, gym: ws.filter((w) => w.type === 'Renfo').length, other: ws.filter((w) => w.type === 'Mobilité').length });
  }
  const maxW = Math.max(3, ...weeks.map((w) => w.run + w.gym + w.other));
  const bars = weeks.map((w) => `<div class="flex-1 flex flex-col items-center gap-1 min-w-0">
    <div class="w-full max-w-[28px] h-28 flex flex-col-reverse rounded-lg overflow-hidden bg-black/5 dark:bg-white/5">
      <div class="bg-emerald-500" style="height:${(w.run / maxW) * 100}%"></div><div class="bg-violet-500" style="height:${(w.gym / maxW) * 100}%"></div><div class="bg-sky-500" style="height:${(w.other / maxW) * 100}%"></div>
    </div><span class="text-[9px] sm:text-[10px] text-theme-muted">${w.label}</span></div>`).join('');
  const recent = workouts.slice(0, 20).map((w) => {
    const t = SPORT_TYPES[w.type] || SPORT_TYPES['Mobilité'];
    const meta = [w.duration ? fmtMin(w.duration) : '', w.km ? `${w.km} km` : '', w.type === 'Course' && w.duration && w.km ? paceStr(w.duration, w.km) + '/km' : ''].filter(Boolean).join(' · ');
    return `<button type="button" onclick="openDayDrawer('${w.date}')" class="w-full surface-subtle rounded-2xl p-3.5 flex items-center gap-3 text-left">
      <div class="w-10 h-10 rounded-xl ${t.bg} flex items-center justify-center shrink-0"><i data-lucide="${t.icon}" class="w-5 h-5 ${t.color}"></i></div>
      <div class="flex-1 min-w-0"><div class="flex justify-between gap-2"><span class="text-sm font-semibold text-theme-primary">${w.type === 'Renfo' ? 'Musculation' : w.type === 'Mobilité' ? 'Cardio / mobilité' : 'Course'}</span><span class="text-xs text-theme-muted shrink-0">${formatShortDateFR(w.date)}</span></div>
      <div class="text-xs text-theme-secondary truncate">${meta || '—'}${w.comment ? ' · ' + w.comment : ''}</div></div>
      <span class="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-semibold shrink-0">${w.feeling}/5</span></button>`;
  }).join('') || '<p class="text-xs text-theme-muted">Aucune séance.</p>';
  const inp = 'w-full mt-1 px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary';
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Sport</h1><p class="text-sm text-theme-secondary mt-0.5">Semaine en cours vs plan · ${weekKm ? weekKm.toFixed(1) + ' km · ' : ''}${weekMin ? fmtMin(weekMin) : '0 min'}</p></div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">${ring('Course', 'Course')}${ring('Renfo', 'Musculation')}${ring('Mobilité', 'Cardio / mobilité')}</div>
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
      <form onsubmit="addWorkout(event)" class="lg:col-span-5 surface rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 class="font-semibold text-theme-primary">Ajouter une séance</h2>
        <div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Type">
          ${Object.entries(SPORT_TYPES).map(([k, t], i) => `<label class="cursor-pointer"><input type="radio" name="w-type" value="${k}" ${i === 0 ? 'checked' : ''} class="peer sr-only"/><span class="flex flex-col items-center gap-1 py-2.5 rounded-xl surface-subtle text-xs text-theme-secondary peer-checked:ring-2 peer-checked:ring-emerald-500 peer-checked:text-theme-primary peer-focus-visible:ring-2"><i data-lucide="${t.icon}" class="w-4 h-4 ${t.color}"></i>${k === 'Mobilité' ? 'Cardio/Mob.' : k === 'Renfo' ? 'Muscu' : k}</span></label>`).join('')}
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="col-span-2"><label for="w-date" class="text-xs text-theme-secondary">Date</label><input type="date" id="w-date" value="${today}" class="${inp}"/></div>
          <div><label for="w-duration" class="text-xs text-theme-secondary">Durée (min)</label><input type="number" inputmode="numeric" min="0" max="600" id="w-duration" class="${inp}"/></div>
          <div><label for="w-km" class="text-xs text-theme-secondary">Distance (km)</label><input type="number" inputmode="decimal" step="0.01" min="0" max="100" id="w-km" class="${inp}"/></div>
        </div>
        <div><label for="w-feeling" class="text-xs text-theme-secondary">Ressenti <span id="w-feel-val" class="text-emerald-500 font-semibold">4/5</span></label><input type="range" min="1" max="5" value="4" id="w-feeling" oninput="document.getElementById('w-feel-val').textContent=this.value+'/5'" class="w-full accent-emerald-500 mt-2"/></div>
        <div><label for="w-comment" class="text-xs text-theme-secondary">Commentaire</label><textarea id="w-comment" rows="2" class="${inp}"></textarea></div>
        <button type="submit" class="w-full py-3 rounded-full btn-primary text-sm font-semibold">Valider la séance</button>
        <p class="text-[11px] text-theme-muted">Une séance par jour pour l'instant : une nouvelle saisie remplace celle du même jour.</p>
      </form>
      <div class="lg:col-span-7 space-y-5 sm:space-y-6">
        <div class="surface rounded-3xl p-5 sm:p-6">
          <div class="flex flex-wrap justify-between items-center gap-2 mb-4"><h2 class="font-semibold text-theme-primary">8 dernières semaines</h2>
            <div class="flex gap-3 text-[11px] text-theme-secondary"><span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emerald-500"></span>Course</span><span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-violet-500"></span>Muscu</span><span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-sky-500"></span>Cardio</span></div></div>
          <div class="flex items-end gap-1 sm:gap-2">${bars}</div>
        </div>
        <div class="surface rounded-3xl p-5 sm:p-6 space-y-2.5"><h2 class="font-semibold text-theme-primary mb-1">Séances récentes</h2>${recent}</div>
      </div>
    </div>
  </div>`;
}
async function addWorkout(e) {
  e.preventDefault(); if (!currentUser) return;
  const date = document.getElementById('w-date').value;
  if (!date) { showToast('Date requise'); return; }
  const type = document.querySelector('input[name="w-type"]:checked').value;
  const feeling = parseInt(document.getElementById('w-feeling').value, 10);
  const duration = Math.min(600, Math.max(0, parseInt(document.getElementById('w-duration').value, 10) || 0));
  const km = Math.min(100, Math.max(0, parseFloat(document.getElementById('w-km').value) || 0));
  const prev = dailyLogs[date] || {};
  const { error } = await sb.from('daily_logs').upsert({
    user_id: currentUser.id, log_date: date, calories_kcal: prev.kcal || null,
    sport_type: type === 'Course' ? 'run' : type === 'Renfo' ? 'strength' : 'other', energy: feeling,
    notes: JSON.stringify({
      protein: prev.protein || 0, carbs: prev.carbs || 0, fat: prev.fat || 0, water: prev.water || 0,
      prayers: prev.prayers || 0, reading: prev.reading || 0, adhkar: prev.adhkar || false, gratitude: prev.gratitude || '',
      targetsSnapshot: prev.targetsSnapshot || { ...targets },
      workoutComment: document.getElementById('w-comment').value.trim(), workoutDuration: duration, workoutKm: km,
    }),
  }, { onConflict: 'user_id,log_date' });
  if (error) { showToast(`Erreur : ${error.message}`); return; }
  showToast('Séance enregistrée'); await syncFromSupabase();
}

// ---------- POIDS & COMPOSITION ----------
const FORGE_METRIC_COLORS = { weight: '#ff5b23', bmr: '#8b5cf6', fat: '#f59e0b', muscle: '#06b6d4', visceral: '#ef4444', bmi: '#a78bfa', water: '#0ea5e9', protein: '#14b8a6' };
function selectBodyMetric(k) { selectedMetric = k; refresh(); }
async function addWeighIn(e) {
  e.preventDefault(); if (!currentUser) return;
  const num = (id) => (document.getElementById(id).value === '' ? null : Number(document.getElementById(id).value));
  const { error } = await sb.from('body_metrics').upsert({
    user_id: currentUser.id, measured_on: document.getElementById('b-date').value, weight_kg: num('b-weight'), bmr_kcal: num('b-bmr'),
    body_fat_pct: num('b-fat'), muscle_kg: num('b-muscle'), visceral_fat: num('b-visceral'), bmi: num('b-bmi'), water_pct: num('b-water'), protein_pct: num('b-protein'),
  }, { onConflict: 'user_id,measured_on' });
  if (error) { showToast(`Erreur : ${error.message}`); return; }
  showToast('Pesée enregistrée'); await syncFromSupabase();
}
function renderBody(container) {
  const latest = bodyComp[bodyComp.length - 1], prev = bodyComp[bodyComp.length - 2];
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0];
  const vals = bodyComp.map((x) => x[meta.key]).filter((v) => v > 0);
  const inp = 'w-full mt-1 px-3 py-2.5 rounded-xl surface-subtle text-theme-primary';
  const field = (id, l, v, step = '0.1') => `<div><label for="${id}" class="text-[11px] text-theme-secondary">${l}</label><input type="number" inputmode="decimal" step="${step}" id="${id}" value="${v || ''}" class="${inp}"/></div>`;
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Poids & composition</h1><p class="text-sm text-theme-secondary mt-0.5">Historique, aujourd'hui et 2 mois de projection</p></div>
      <button type="button" onclick="document.getElementById('weighin-form-wrap').classList.toggle('hidden')" class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full btn-primary text-sm font-semibold"><i data-lucide="plus" class="w-4 h-4"></i> Nouvelle pesée</button>
    </div>
    <div id="weighin-form-wrap" class="hidden surface rounded-3xl p-5 sm:p-6">
      <form onsubmit="addWeighIn(event)" class="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div class="col-span-2 sm:col-span-1"><label for="b-date" class="text-[11px] text-theme-secondary">Date</label><input type="date" id="b-date" value="${todayISO()}" required class="${inp}"/></div>
        ${field('b-weight', 'Poids (kg)', latest?.weight)}${field('b-fat', 'Graisse (%)', latest?.fat)}${field('b-muscle', 'Muscle (kg)', latest?.muscle)}${field('b-visceral', 'Viscéral', latest?.visceral, '1')}
        ${field('b-bmr', 'BMR (kcal)', latest?.bmr, '1')}${field('b-bmi', 'IMC', latest?.bmi)}${field('b-water', 'Eau (%)', latest?.water)}${field('b-protein', 'Protéines (%)', latest?.protein)}
        <div class="col-span-2 sm:col-span-1 flex items-end"><button type="submit" class="w-full py-2.5 rounded-full btn-primary text-sm font-semibold">Enregistrer</button></div>
      </form>
    </div>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
      ${BODY_METRICS.map((m) => {
        const v = latest ? latest[m.key] : null; const pv = prev ? prev[m.key] : null;
        const diff = v && pv ? v - pv : null; const dec = m.key === 'bmr' || m.key === 'visceral' ? 0 : 1;
        return `<button type="button" onclick="selectBodyMetric('${m.key}')" class="surface metric-card rounded-2xl p-4 text-left ${m.key === selectedMetric ? 'active' : ''}">
          <div class="text-[11px] font-medium text-theme-secondary truncate">${m.label}</div>
          <div class="text-xl font-bold text-theme-primary mt-1">${v || '—'} <span class="text-xs font-normal text-theme-muted">${m.unit}</span></div>
          <div class="text-[11px] mt-1 text-theme-muted">${diff != null ? `${diff > 0 ? '+' : ''}${diff.toFixed(dec)} vs pesée préc.` : '&nbsp;'}</div></button>`;
      }).join('')}
    </div>
    <div class="surface rounded-3xl p-5 sm:p-6">
      <div class="flex flex-wrap items-end justify-between gap-2 mb-4">
        <div><div class="text-[11px] uppercase tracking-wider text-theme-muted font-medium">Courbe</div><h2 class="text-lg font-semibold text-theme-primary">${meta.label}${meta.unit ? ` (${meta.unit})` : ''}</h2></div>
        <div class="flex gap-4 text-xs text-theme-secondary"><span>Min <strong class="text-theme-primary">${vals.length ? Math.min(...vals) : '—'}</strong></span><span>Max <strong class="text-theme-primary">${vals.length ? Math.max(...vals) : '—'}</strong></span><span>Pesées <strong class="text-theme-primary">${vals.length}</strong></span></div>
      </div>
      <div class="relative h-64 sm:h-80 w-full"><canvas id="bodyChart"></canvas></div>
      ${selectedMetric === 'weight' ? '<p class="text-[11px] text-theme-muted mt-3">Trait plein : pesées · tirets : trajectoire du plan vers 89 kg · ligne verticale : aujourd’hui.</p>' : ''}
    </div>
  </div>`;
  renderBodyChart();
}
function renderBodyChart() {
  const ctx = document.getElementById('bodyChart'); if (!ctx) return;
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0];
  const color = FORGE_METRIC_COLORS[meta.key] || '#ff5b23';
  const today = todayISO(), first = bodyComp.length ? bodyComp[0].date : today;
  const start = first < fAdd(today, -30) ? first : fAdd(today, -30), end = fAdd(today, 60);
  const planStart = typeof MISSION !== 'undefined' ? MISSION.start : today;
  const byDate = Object.fromEntries(bodyComp.map((b) => [b.date, b]));
  const labels = [], data = [], plan = [];
  for (let ds = start; ds <= end; ds = fAdd(ds, 1)) {
    labels.push(ds); const v = byDate[ds]?.[meta.key]; data.push(v > 0 ? v : null);
    plan.push(meta.key === 'weight' && typeof plannedWeight === 'function' && ds >= planStart ? +plannedWeight(ds).toFixed(2) : null);
  }
  const todayIdx = labels.indexOf(today);
  const muted = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#8a8f9c';
  const grid = document.documentElement.classList.contains('dark') ? 'rgba(255,255,255,0.06)' : 'rgba(17,19,28,0.06)';
  const todayLine = { id: 'todayLine', afterDatasetsDraw(chart) {
    if (todayIdx < 0) return; const x = chart.scales.x.getPixelForValue(todayIdx); const { top, bottom } = chart.chartArea; const c = chart.ctx;
    c.save(); c.strokeStyle = color; c.globalAlpha = 0.5; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke();
    c.globalAlpha = 1; c.setLineDash([]); c.fillStyle = color; c.font = '600 10px Inter, sans-serif';
    c.fillText("Aujourd'hui", Math.min(x + 4, chart.chartArea.right - 60), top + 10); c.restore();
  } };
  const datasets = [{ label: meta.label, data, borderColor: color, backgroundColor: color + '22', borderWidth: 2.5, pointRadius: 4, pointBackgroundColor: color, spanGaps: true, tension: 0.3, fill: true }];
  if (plan.some((v) => v != null)) datasets.push({ label: 'Plan', data: plan, borderColor: muted, borderDash: [6, 6], borderWidth: 1.5, pointRadius: 0, fill: false });
  const all = [...data, ...plan].filter((v) => v != null);
  const lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1;
  const pad = meta.key === 'weight' ? 1.5 : Math.max(1, (hi - lo) * 0.2);
  window.activeChart = new Chart(ctx, {
    type: 'line', data: { labels, datasets }, plugins: [todayLine],
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: datasets.length > 1, labels: { color: muted, boxWidth: 12, usePointStyle: true } },
        tooltip: { filter: (i) => i.raw != null, callbacks: { title: (it) => formatShortDateFR(it[0].label) } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: muted, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, callback(v) { const l = this.getLabelForValue(v); return l.slice(8, 10) + '/' + l.slice(5, 7); } } },
        y: { grid: { color: grid }, ticks: { color: muted }, suggestedMin: all.length ? lo - pad : undefined, suggestedMax: all.length ? hi + pad : undefined },
      },
    },
  });
}

// ---------- PARAMÈTRES ----------
function renderSettings(container) {
  const f = (id, l, v, step = '1') => `<div><label for="${id}" class="text-xs text-theme-secondary">${l}</label><input type="number" step="${step}" id="${id}" value="${v}" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/></div>`;
  container.innerHTML = `
  <div class="space-y-6 fade-in">
    <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Paramètres</h1><p class="text-sm text-theme-secondary mt-0.5">Cibles quotidiennes, hebdomadaires & sauvegarde</p></div>
    <form onsubmit="saveSettingsForm(event)" class="surface rounded-3xl p-6 space-y-5">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
        ${f('s-kcal', 'Calories', targets.kcal)}${f('s-protein', 'Protéines (g)', targets.protein)}${f('s-carbs', 'Glucides (g)', targets.carbs)}${f('s-fat', 'Lipides (g)', targets.fat)}
        ${f('s-water', 'Eau (L)', targets.water, '0.1')}${f('s-renfo', 'Muscu / sem.', targets.renfoWeekly)}${f('s-course', 'Course / sem.', targets.courseWeekly)}${f('s-km', 'Km / mois', targets.monthlyKm)}
      </div>
      <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-theme">
        <button type="button" onclick="exportBackupJSON()" class="px-4 py-2 rounded-xl surface-subtle text-xs font-medium text-theme-primary flex items-center gap-2"><i data-lucide="download" class="w-3.5 h-3.5"></i> Exporter backup JSON</button>
        <button type="submit" class="px-6 py-2.5 rounded-full btn-primary text-sm font-medium">Sauvegarder</button>
      </div>
    </form>
  </div>`;
}
function saveSettingsForm(e) {
  e.preventDefault();
  const i = (id, d) => parseInt(document.getElementById(id).value, 10) || d;
  targets = { kcal: i('s-kcal', 2000), protein: i('s-protein', 175), carbs: i('s-carbs', 175), fat: i('s-fat', 67),
    water: parseFloat(document.getElementById('s-water').value) || 2.5, renfoWeekly: i('s-renfo', 2), courseWeekly: i('s-course', 3), monthlyKm: i('s-km', 60) };
  saveTargets(); showToast('Cibles enregistrées');
}

// ---------- BOOT ----------
window.addEventListener('DOMContentLoaded', async () => {
  applyTheme(currentThemePref); renderNav(); lucide.createIcons();
  sb.auth.onAuthStateChange(async (_e, session) => { currentUser = session?.user || null; renderNav(); await syncFromSupabase(); });
  const { data: { session } } = await sb.auth.getSession();
  currentUser = session?.user || null; renderNav(); await syncFromSupabase();
});
