// =====================================================
// FORGE — Hybrid Athlete OS v12
// Quotidien = point de saisie unique · pesée hebdomadaire · page Spirituel
// =====================================================
const SUPABASE_URL = 'https://dwzcomdlphgsfqrcqlph.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_2kp8HNiHhqWJ5eMT0PeJtQ_bLkr1Ysu';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const THEME_KEY = 'rb_os_theme_pref';
const TARGETS_KEY = 'rb_os_targets_v3';
const HADITH_LOOP_KEY = 'rb_os_hadiths_10_v2';

// weighDay : 0 = dimanche … 1 = lundi … 6 = samedi
const DEFAULT_TARGETS = { kcal: 2000, protein: 175, carbs: 175, fat: 67, water: 2.5, renfoWeekly: 2, courseWeekly: 3, monthlyKm: 60, weighDay: 1, quranDaily: 5 };
const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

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
  { id: 'home', label: 'Spirituel', icon: 'moon-star' },
  { id: 'daily', label: 'Quotidien', icon: 'check-circle-2' },
  { id: 'agenda', label: 'Historique', icon: 'calendar' },
  { id: 'sport', label: 'Sport', icon: 'activity' },
  { id: 'body', label: 'Poids & Compo', icon: 'trending-down' },
  { id: 'settings', label: 'Paramètres', icon: 'settings' },
];
// Mobile : Mission est ajoutée en tête par mission.js
const MOBILE_NAV = [
  { id: 'daily', label: 'Jour' },
  { id: 'home', label: 'Foi' },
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
let weekIntentions = {}; // { lundi: texte } — une seule par semaine

// Règles nutrition (Ziyad) — valeurs par défaut à valider
const KCAL_RULES = { minRatio: 0.8, trainingBonus: 200, tolerance: 100 };

// Chargement : tant qu'une table n'a pas été lue, on n'écrit pas dessus (sinon on écraserait par du vide)
const NOT_LOADED = 'chargement en cours';
let loadErrors = { daily: NOT_LOADED, body: NOT_LOADED, periods: NOT_LOADED };

// Brouillons de Quotidien, par date : une re-création de la vue ne doit jamais effacer une saisie
let dailyDrafts = {};
let savingDaily = false;
function setDraft(ds, key, value) { (dailyDrafts[ds] = dailyDrafts[ds] || {})[key] = value; }
function clearDraft(ds, prefix = '') {
  if (!dailyDrafts[ds]) return;
  Object.keys(dailyDrafts[ds]).forEach((k) => { if (k.startsWith(prefix)) delete dailyDrafts[ds][k]; });
  if (!Object.keys(dailyDrafts[ds]).length) delete dailyDrafts[ds];
}
function openFolds(el) { for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; }
function bindDailyDraft(ds) {
  const form = document.getElementById('daily-form'); if (!form) return;
  form.addEventListener('invalid', (e) => openFolds(e.target), true); // un champ replié et invalide bloquerait l'envoi sans message
  Object.entries(dailyDrafts[ds] || {}).forEach(([k, v]) => {
    if (k === 'w-type') { const r = form.querySelector(`input[name="w-type"][value="${v}"]`); if (r) r.checked = true; return; }
    if (k === 'd-prayers') { setDailyPrayers(JSON.parse(v || '{}'), true); return; }
    const el = document.getElementById(k); if (!el) return;
    if (el.type === 'checkbox') el.checked = v; else el.value = v;
    openFolds(el);
    el.dispatchEvent(new Event('input'));
  });
  const capture = (e) => {
    const el = e.target;
    if (el.name === 'w-type') setDraft(ds, 'w-type', el.value);
    else if (/^[cdwq]-/.test(el.id)) setDraft(ds, el.id, el.type === 'checkbox' ? el.checked : el.value);
  };
  form.addEventListener('input', capture);
}
function loadBanner() {
  const errs = Object.values(loadErrors).filter(Boolean);
  if (typeof checkinsAvailable !== 'undefined' && !checkinsAvailable) errs.push(`sommeil : ${checkinsError}`);
  if (!errs.length) return '';
  return `<div class="surface rounded-2xl p-4 text-sm text-amber-500 flex flex-wrap items-center justify-between gap-3" role="alert"><span>Données non chargées (${esc(errs.join(' · '))}). L’enregistrement concerné est bloqué pour ne rien écraser.</span>
    <button type="button" onclick="syncFromSupabase()" class="px-4 py-2 rounded-full surface-subtle text-xs font-semibold text-theme-primary">Réessayer</button></div>`;
}

// ---------- Helpers ----------
function todayISO() { return fIso(new Date()); }
function fIso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function fAdd(ds, n) { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return fIso(d); }
function weekStart(ds) { return fAdd(ds, -((new Date(ds + 'T12:00:00').getDay() + 6) % 7)); }
const fmtMin = (m) => (!m ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`);
function formatShortDateFR(ds) { if (!ds) return '—'; const [y, m, d] = ds.split('-'); return `${d}/${m}/${y}`; }
const dayLabel = (ds) => new Date(ds + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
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
function weighInOfWeek(ds) { const ws = weekStart(ds); return bodyComp.filter((b) => weekStart(b.date) === ws && b.weight > 0).pop() || null; }

// Cible du jour : +200 kcal les jours de course ou de jambes (fait, ou prévu et non annulé)
function isFuelDay(ds) {
  if (workouts.some((w) => w.date === ds && w.type === 'Course')) return true;
  const plan = hasPlan() ? sessionPlan(ds) : [];
  return plan.some((p) => (!p.status || p.status === 'planned' || p.status === 'done') && !(p.status === 'planned' && ds < todayISO() && !workouts.some((w) => w.date === ds && w.type === p.type))
    && (p.type === 'Course' || (p.type === 'Renfo' && /jambe|bas du corps/i.test(p.title || p.label || ''))));
}
function kcalTarget(ds) { return (dailyLogs[ds]?.targetsSnapshot?.kcal || targets.kcal) + (isFuelDay(ds) ? KCAL_RULES.trainingBonus : 0); }
// 'none' | 'low' | 'ok' | 'over' | 'paused' — un apport trop bas n'est pas une réussite ; période spéciale : un écart n'est pas jugé
function kcalStatus(ds) {
  const log = dailyLogs[ds]; if (!log || !(log.kcal > 0)) return 'none';
  const base = log.targetsSnapshot?.kcal || targets.kcal;
  const status = log.kcal < base * KCAL_RULES.minRatio ? 'low' : log.kcal > kcalTarget(ds) + KCAL_RULES.tolerance ? 'over' : 'ok';
  return status !== 'ok' && isNeutralDay(ds) ? 'paused' : status;
}

// Résumé du jour — utilisé par mission.js (XP). Les prières n'y entrent pas : pas de score de la foi.
function getDayScore(ds) {
  const hasSport = workouts.some((w) => w.date === ds);
  return { logged: Boolean(dailyLogs[ds]) || hasSport, kcalOk: kcalStatus(ds) === 'ok', hasSport };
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
function logFromRow(row) {
  const m = parseNotesMeta(row.notes);
  return {
    kcal: Number(row.calories_kcal ?? 0), protein: Number(m.protein ?? 0), carbs: Number(m.carbs ?? 0), fat: Number(m.fat ?? 0),
    water: Number(m.water ?? 0), prayers: Number(m.prayers ?? 0) === 5 ? 5 : 0, reading: Number(m.reading ?? 0),
    adhkar: Boolean(m.adhkar), gratitude: m.gratitude || '', targetsSnapshot: m.targetsSnapshot || { ...targets },
    raw: { ...m, kcal: row.calories_kcal }, // valeurs brutes : null = non renseigné
  };
}
// L'intention de la semaine vit sur la ligne du lundi. Si cette ligne ne contient rien d'autre, ce n'est pas une journée saisie.
function applyLogRow(row) {
  const ds = row.log_date, m = parseNotesMeta(row.notes);
  if (m.week_intention) weekIntentions[ds] = m.week_intention; else delete weekIntentions[ds];
  const intentionOnly = m.week_intention && row.calories_kcal == null
    && Object.entries(m).every(([k, v]) => k === 'week_intention' || k === 'targetsSnapshot' || v === null || v === '' || v === false);
  if (intentionOnly) delete dailyLogs[ds]; else dailyLogs[ds] = logFromRow(row);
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
  if (!currentUser) { dailyLogs = {}; workouts = []; specialPeriods = []; bodyComp = []; weightGoals = []; dailyHadiths = []; dailyDrafts = {}; weekIntentions = {}; intentionDraft = null; periodForm = null; loadErrors = { daily: NOT_LOADED, body: NOT_LOADED, periods: NOT_LOADED }; refresh(); return; }
  const [mRes, lRes, pRes, gRes, wRes] = await Promise.all([
    sb.from('body_metrics').select('measured_on, weight_kg, bmi, body_fat_pct, visceral_fat, bmr_kcal, water_pct, protein_pct, muscle_kg').order('measured_on', { ascending: true }),
    sb.from('daily_logs').select('log_date, calories_kcal, notes').order('log_date', { ascending: false }),
    sb.from('special_periods').select('id, title, start_date, end_date, category, notes').order('start_date', { ascending: false }),
    sb.from('weight_goals').select('label, target_kg, is_final').order('target_kg', { ascending: false }),
    sb.from('workout_sessions').select('id, session_date, sport_type, feeling, comment, duration_min, distance_km, created_at').order('session_date', { ascending: false }).order('created_at', { ascending: false }),
  ]);
  loadErrors = { daily: lRes.error ? `journal : ${lRes.error.message}` : '', body: mRes.error ? `pesées : ${mRes.error.message}` : '', periods: pRes.error ? `périodes : ${pRes.error.message}` : '' };
  if (!mRes.error) {
    bodyComp = (mRes.data || []).map((r) => ({
      date: r.measured_on, weight: Number(r.weight_kg ?? 0), bmr: Number(r.bmr_kcal ?? 0), fat: Number(r.body_fat_pct ?? 0),
      muscle: Number(r.muscle_kg ?? 0), visceral: Number(r.visceral_fat ?? 0), bmi: Number(r.bmi ?? 0),
      water: Number(r.water_pct ?? 0), protein: Number(r.protein_pct ?? 0),
    }));
  }
  if (!lRes.error) {
    dailyLogs = {}; weekIntentions = {};
    (lRes.data || []).forEach(applyLogRow);
  }
  if (!wRes.error) {
    workouts = (wRes.data || []).map((r) => ({
      id: r.id, date: r.session_date,
      type: r.sport_type === 'run' ? 'Course' : r.sport_type === 'strength' ? 'Renfo' : 'Mobilité',
      feeling: Number(r.feeling ?? 3), comment: r.comment || '',
      duration: Number(r.duration_min || 0), km: Number(r.distance_km || 0),
    }));
  } else showToast(`workout_sessions : ${wRes.error.message}`);
  if (!pRes.error) specialPeriods = pRes.data || [];
  if (!gRes.error) weightGoals = (gRes.data || []).map((g) => ({ label: g.label, targetKg: Number(g.target_kg), isFinal: Boolean(g.is_final) }));
  await loadDailyHadithLoop(false);
  refresh();
}
function cycleHadith(delta) { if (!dailyHadiths.length) return; hadithIndex = (hadithIndex + delta + dailyHadiths.length) % dailyHadiths.length; refresh(); }
async function redrawHadithLoop() { await loadDailyHadithLoop(true); showToast('Nouveau tirage de 10 hadiths'); refresh(); }
function exportBackupJSON() {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), targets, weightGoals, bodyComp, dailyLogs, weekIntentions, workouts, specialPeriods }, null, 2)], { type: 'application/json' });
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
    return `<button type="button" onclick="navigate('${n.id}')" class="flex flex-col items-center gap-1 px-1.5 py-1 rounded-xl transition ${a ? 'text-emerald-500 font-medium' : 'text-theme-muted'}">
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
  const views = { home: renderSpirit, agenda: renderAgenda, daily: renderDaily, sport: renderSport, body: renderBody, settings: renderSettings };
  (views[currentView] || renderSpirit)(c);
}

const SPORT_TYPES = {
  Course: { icon: 'footprints', color: 'text-emerald-500', bg: 'bg-emerald-500/15' },
  Renfo: { icon: 'dumbbell', color: 'text-violet-500', bg: 'bg-violet-500/15' },
  'Mobilité': { icon: 'bike', color: 'text-sky-500', bg: 'bg-sky-500/15' },
};
const sportLabel = (t) => (t === 'Renfo' ? 'Musculation' : t === 'Mobilité' ? 'Cardio / mobilité' : 'Course');
const hasPlan = () => typeof sessionPlan === 'function';
const getCheckin = (ds) => (typeof checkins !== 'undefined' ? checkins[ds] : null);

// ---------- SPIRITUEL ----------
// prayer_detail : { asr: 'ontime' | 'late' }, clé absente = non renseigné.
// prayers (lu par v_daily_summary) : 5 = les cinq renseignées ; 5 ou 0 sans détail complet = saisie d'avant la v11, conservée telle quelle.
const PRAYERS = [['fajr', 'Fajr'], ['dhuhr', 'Dhuhr'], ['asr', 'Asr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']];
const PRAYER_STATES = {
  ontime: { label: 'À l’heure', mark: '✓', cls: 'bg-emerald-500/15 text-emerald-500 ring-1 ring-emerald-500/50' },
  late: { label: 'Plus tard', mark: '↻', cls: 'bg-sky-500/15 text-sky-500 ring-1 ring-sky-500/50' },
};
const SURAHS = `Al-Fatihah|الفاتحة;Al-Baqarah|البقرة;Ali 'Imran|آل عمران;An-Nisa|النساء;Al-Ma'idah|المائدة;Al-An'am|الأنعام;Al-A'raf|الأعراف;Al-Anfal|الأنفال;At-Tawbah|التوبة;Yunus|يونس;Hud|هود;Yusuf|يوسف;Ar-Ra'd|الرعد;Ibrahim|إبراهيم;Al-Hijr|الحجر;An-Nahl|النحل;Al-Isra|الإسراء;Al-Kahf|الكهف;Maryam|مريم;Taha|طه;Al-Anbya|الأنبياء;Al-Hajj|الحج;Al-Mu'minun|المؤمنون;An-Nur|النور;Al-Furqan|الفرقان;Ash-Shu'ara|الشعراء;An-Naml|النمل;Al-Qasas|القصص;Al-'Ankabut|العنكبوت;Ar-Rum|الروم;Luqman|لقمان;As-Sajdah|السجدة;Al-Ahzab|الأحزاب;Saba|سبإ;Fatir|فاطر;Ya-Sin|يس;As-Saffat|الصافات;Sad|ص;Az-Zumar|الزمر;Ghafir|غافر;Fussilat|فصلت;Ash-Shuraa|الشورى;Az-Zukhruf|الزخرف;Ad-Dukhan|الدخان;Al-Jathiyah|الجاثية;Al-Ahqaf|الأحقاف;Muhammad|محمد;Al-Fath|الفتح;Al-Hujurat|الحجرات;Qaf|ق;Adh-Dhariyat|الذاريات;At-Tur|الطور;An-Najm|النجم;Al-Qamar|القمر;Ar-Rahman|الرحمن;Al-Waqi'ah|الواقعة;Al-Hadid|الحديد;Al-Mujadila|المجادلة;Al-Hashr|الحشر;Al-Mumtahanah|الممتحنة;As-Saf|الصف;Al-Jumu'ah|الجمعة;Al-Munafiqun|المنافقون;At-Taghabun|التغابن;At-Talaq|الطلاق;At-Tahrim|التحريم;Al-Mulk|الملك;Al-Qalam|القلم;Al-Haqqah|الحاقة;Al-Ma'arij|المعارج;Nuh|نوح;Al-Jinn|الجن;Al-Muzzammil|المزمل;Al-Muddaththir|المدثر;Al-Qiyamah|القيامة;Al-Insan|الإنسان;Al-Mursalat|المرسلات;An-Naba|النبإ;An-Nazi'at|النازعات;'Abasa|عبس;At-Takwir|التكوير;Al-Infitar|الانفطار;Al-Mutaffifin|المطففين;Al-Inshiqaq|الانشقاق;Al-Buruj|البروج;At-Tariq|الطارق;Al-A'la|الأعلى;Al-Ghashiyah|الغاشية;Al-Fajr|الفجر;Al-Balad|البلد;Ash-Shams|الشمس;Al-Layl|الليل;Ad-Duhaa|الضحى;Ash-Sharh|الشرح;At-Tin|التين;Al-'Alaq|العلق;Al-Qadr|القدر;Al-Bayyinah|البينة;Az-Zalzalah|الزلزلة;Al-'Adiyat|العاديات;Al-Qari'ah|القارعة;At-Takathur|التكاثر;Al-'Asr|العصر;Al-Humazah|الهمزة;Al-Fil|الفيل;Quraysh|قريش;Al-Ma'un|الماعون;Al-Kawthar|الكوثر;Al-Kafirun|الكافرون;An-Nasr|النصر;Al-Masad|المسد;Al-Ikhlas|الإخلاص;Al-Falaq|الفلق;An-Nas|الناس`.split(';').map((s) => s.split('|'));
const surahName = (n) => (SURAHS[n - 1] ? SURAHS[n - 1][0] : '');
const quranStopText = (raw) => `${surahName(raw.quran_surah)}${raw.quran_ayah ? `, verset ${raw.quran_ayah}` : ''}`;

let spiritQueue = Promise.resolve(); // enregistrements rapides, l'un après l'autre
let pendingPrayers = null; // { ds, detail } : dernier état touché, pas encore confirmé par la base
let intentionDraft = null; // { monday, text } : texte en cours de saisie

function prayerDetail(raw) {
  const d = raw?.prayer_detail || {}; const out = {};
  PRAYERS.forEach(([k]) => { if (PRAYER_STATES[d[k]]) out[k] = d[k]; });
  return out;
}
const prayerCount = (detail) => Object.keys(detail).length;
const dayPrayers = (ds) => (pendingPrayers?.ds === ds ? pendingPrayers.detail : prayerDetail(dailyLogs[ds]?.raw));
// Ancienne saisie globale (5 ou 0), sinon null
function legacyPrayers(raw) { return (raw?.prayers === 5 || raw?.prayers === 0) && prayerCount(prayerDetail(raw)) < 5 ? raw.prayers : null; }
const legacyPrayersText = (v) => (v === 5 ? '5/5, sans détail' : v === 0 ? 'Pas toutes, sans détail' : '');
function prayerFields(prevRaw, detail) {
  return { prayers: prayerCount(detail) === 5 ? 5 : legacyPrayers(prevRaw), prayer_detail: prayerCount(detail) ? detail : null };
}
// Un toucher : à l'heure, puis plus tard, puis non renseigné
function nextPrayers(detail, key) {
  const out = { ...detail };
  if (!out[key]) out[key] = 'ontime'; else if (out[key] === 'ontime') out[key] = 'late'; else delete out[key];
  return out;
}
function prayerButtons(detail, onTap) {
  return `<div class="grid grid-cols-5 gap-1.5">${PRAYERS.map(([k, l]) => { const st = PRAYER_STATES[detail[k]];
    return `<button type="button" data-prayer="${k}" onclick="${onTap(k)}" aria-label="${l} : ${st ? st.label : 'non renseigné'}" class="min-w-0 min-h-[72px] px-0.5 rounded-xl flex flex-col items-center justify-center text-xs ${st ? st.cls : 'surface-subtle text-theme-secondary'}">
      <span class="font-semibold">${l}</span><span class="text-base leading-6" aria-hidden="true">${st ? st.mark : '·'}</span><span class="text-xs whitespace-nowrap tracking-tight">${st ? st.label : '—'}</span></button>`; }).join('')}</div>
    <p class="text-xs text-theme-muted mt-2">Touche : à l’heure. Encore : plus tard. Encore : effacer.</p>`;
}

// Modifie quelques clés de la journée à partir de la ligne actuelle en base, sans toucher au reste
async function patchDayNotes(ds, change) {
  const { data, error } = await sb.from('daily_logs').select('log_date, calories_kcal, notes').eq('user_id', currentUser.id).eq('log_date', ds).maybeSingle();
  if (error) throw error;
  const meta = parseNotesMeta(data?.notes); change(meta);
  if (!meta.targetsSnapshot) meta.targetsSnapshot = { ...targets };
  const row = { log_date: ds, calories_kcal: data?.calories_kcal ?? null, notes: JSON.stringify(meta) };
  const { error: wErr } = await sb.from('daily_logs').upsert({ user_id: currentUser.id, ...row }, { onConflict: 'user_id,log_date' });
  if (wErr) throw wErr;
  applyLogRow(row);
}
function spiritBlocked() {
  if (!currentUser) return true;
  if (loadErrors.daily) { showToast('Journal non chargé : enregistrement bloqué pour ne rien écraser. Réessaie.'); return true; }
  return false;
}
function tapPrayer(ds, key) {
  if (spiritBlocked()) return;
  const mine = pendingPrayers = { ds, detail: nextPrayers(dayPrayers(ds), key) };
  clearDraft(ds, 'd-prayers');
  paintPrayers(ds, key);
  spiritQueue = spiritQueue.then(async () => {
    if (pendingPrayers !== mine) return; // un toucher plus récent enregistrera l'état complet
    try {
      await patchDayNotes(ds, (m) => Object.assign(m, prayerFields(m, mine.detail)));
      if (pendingPrayers !== mine) return;
      pendingPrayers = null;
      if (currentView === 'daily') refresh(); else paintPrayers(ds);
    } catch (err) {
      if (pendingPrayers === mine) pendingPrayers = null;
      showToast(`Prière non enregistrée : ${esc(err.message)}`); await syncFromSupabase();
    }
  });
}
function paintPrayers(ds, focusKey) {
  const t = document.getElementById('spirit-today'), w = document.getElementById('spirit-week'), m = document.getElementById('spirit-message');
  if (!t || !w) return;
  document.getElementById('spirit-goals').innerHTML = spiritGoalsHtml(ds);
  t.innerHTML = spiritTodayHtml(ds); w.innerHTML = spiritWeekHtml(); if (m) m.textContent = spiritMessage();
  if (focusKey) t.querySelector(`[data-prayer="${focusKey}"]`)?.focus({ preventScroll: true });
}
function saveWeekIntention(e, monday) {
  e.preventDefault(); if (spiritBlocked()) return;
  const text = document.getElementById('week-intention').value.trim();
  spiritQueue = spiritQueue.then(async () => {
    try {
      await patchDayNotes(monday, (m) => { if (text) m.week_intention = text; else delete m.week_intention; });
      intentionDraft = null; showToast(text ? 'Intention de la semaine enregistrée' : 'Intention retirée'); refresh();
    } catch (err) { showToast(`Intention non enregistrée : ${esc(err.message)}`); }
  });
}

// Objectifs fixés par Tariq le 29/12/2026 pour deux semaines. Ni score, ni XP, ni jours manqués comptés.
const SPIRIT_GOALS = { reviewOn: '2027-01-12', nextQuranMin: 10 };
function spiritGoalsHtml(ds) {
  const asr = PRAYER_STATES[dayPrayers(ds).asr]; const goal = targets.quranDaily; const read = Number(dailyLogs[ds]?.raw?.reading || 0);
  const stop = lastQuranStop(fAdd(ds, 1)); const chip = (t) => `<span class="shrink-0 text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 font-semibold">${t}</span>`;
  const row = (t, sub, right) => `<div class="surface-subtle rounded-2xl p-4 flex items-center justify-between gap-3"><div class="min-w-0"><div class="text-sm font-semibold text-theme-primary">${t}</div><div class="text-xs text-theme-secondary mt-0.5">${sub}</div></div>${right}</div>`;
  const review = ds >= SPIRIT_GOALS.reviewOn && goal < SPIRIT_GOALS.nextQuranMin;
  return `${row('Asr à l’heure', 'Avant de partir t’entraîner, jamais après la séance.', asr ? chip(`${asr.mark} ${asr.label}`) : '')}
    ${row(`Coran, ${goal} min en arabe`, `Juste après l’Asr, puis le sens d’un verset. ${stop ? `Reprends à ${esc(quranStopText(dailyLogs[stop].raw))}.` : 'Commence par Al-Fatihah, puis Al-Baqarah.'}`,
      read > 0 ? chip(`✓ ${read} min`) : `<button type="button" onclick="markQuranRead('${ds}')" class="shrink-0 px-4 min-h-[44px] rounded-full btn-primary text-xs font-semibold">C’est lu</button>`)}
    ${review ? `<div class="space-y-2"><p class="text-sm text-theme-primary">Les deux premières semaines sont passées. Si ${goal} min te semblent faciles, passe à ${SPIRIT_GOALS.nextQuranMin}. Sinon, garde ce rythme.</p><button type="button" onclick="raiseQuranGoal()" class="min-h-[44px] px-4 rounded-full surface-subtle text-sm font-semibold text-theme-primary">Passer à ${SPIRIT_GOALS.nextQuranMin} min</button></div>` : ''}
    <p class="text-xs text-theme-muted">Un jour manqué ? Reprends où tu t’es arrêté, sans rattraper.</p>`;
}
function raiseQuranGoal() { targets.quranDaily = SPIRIT_GOALS.nextQuranMin; saveTargets(); showToast(`Objectif Coran : ${targets.quranDaily} min par jour`); refresh(); }
function markQuranRead(ds) {
  if (spiritBlocked()) return;
  spiritQueue = spiritQueue.then(async () => {
    try {
      await patchDayNotes(ds, (m) => { if (!(m.reading > 0)) m.reading = targets.quranDaily; });
      clearDraft(ds, 'd-reading'); showToast('Lecture notée'); refresh();
    } catch (err) { showToast(`Lecture non enregistrée : ${esc(err.message)}`); }
  });
}

// Encourage la reprise, ne compte jamais les jours manqués
function spiritMessage() {
  const today = todayISO(); const filled = (d) => prayerCount(dayPrayers(d)) > 0 || legacyPrayers(dailyLogs[d]?.raw) !== null;
  if (filled(today)) return 'C’est noté. Continue à ton rythme, une prière après l’autre.';
  const last = Object.keys(dailyLogs).filter((d) => d < today && filled(d)).sort().pop();
  if (last && last < fAdd(today, -1)) return 'Content de te retrouver. On reprend simplement avec la prochaine prière. Pas besoin de compléter les jours passés dans l’app.';
  return 'Les actes les plus aimés d’Allah sont les plus réguliers, même peu nombreux. (Sens rapporté, al-Bukhari et Muslim)';
}
function spiritTodayHtml(ds) {
  const legacy = legacyPrayers(dailyLogs[ds]?.raw);
  return `${prayerButtons(dayPrayers(ds), (k) => `tapPrayer('${ds}', '${k}')`)}${legacy !== null ? `<p class="text-xs text-theme-secondary mt-1">Déjà saisi : ${legacyPrayersText(legacy)}.</p>` : ''}`;
}
function spiritWeekHtml() {
  const today = todayISO(), monday = weekStart(today); const late = {}; let cells = '';
  const at = (row, col) => `style="grid-row:${row};grid-column:${col}"`;
  [...PRAYERS.map(([, l]) => l), 'Adhkar'].forEach((l, i) => { cells += `<span ${at(i + 2, 1)} class="text-xs text-theme-secondary self-center">${l}</span>`; });
  for (let i = 0; i < 7; i++) {
    const ds = fAdd(monday, i), col = i + 2, future = ds > today, raw = dailyLogs[ds]?.raw, detail = dayPrayers(ds), legacy = legacyPrayers(raw);
    cells += `<button type="button" ${at(1, col)} ${future ? 'disabled' : `onclick="openDailyForDate('${ds}')"`} aria-label="Ouvrir ${dayLabel(ds)}" class="min-h-[44px] rounded-xl text-xs font-semibold ${ds === today ? 'text-emerald-500 ring-2 ring-emerald-500' : future ? 'text-theme-muted opacity-50' : 'surface-subtle text-theme-primary'}">${['L', 'M', 'M', 'J', 'V', 'S', 'D'][i]}</button>`;
    if (legacy !== null && !prayerCount(detail)) {
      cells += `<span style="grid-row:2 / span 5;grid-column:${col};writing-mode:vertical-rl" class="rounded-lg surface-subtle text-xs text-theme-secondary flex items-center justify-center">${legacy === 5 ? '5/5' : 'Pas toutes'}</span>`;
    } else PRAYERS.forEach(([k, l], r) => {
      const st = PRAYER_STATES[detail[k]]; if (detail[k] === 'late') late[l] = (late[l] || 0) + 1;
      cells += `<span ${at(r + 2, col)} role="img" aria-label="${l}, ${dayLabel(ds)} : ${st ? st.label : 'non renseigné'}" class="h-8 rounded-lg flex items-center justify-center text-sm font-semibold ${st ? st.cls : 'text-theme-muted'}">${st ? st.mark : future ? '' : '·'}</span>`;
    });
    cells += `<span ${at(7, col)} role="img" aria-label="Adhkar, ${dayLabel(ds)} : ${raw?.adhkar ? 'fait' : 'non renseigné'}" class="h-8 rounded-lg flex items-center justify-center text-sm font-semibold ${raw?.adhkar ? 'bg-violet-500/15 text-violet-500' : 'text-theme-muted'}">${raw?.adhkar ? '✓' : future ? '' : '·'}</span>`;
  }
  const top = Object.entries(late).sort((a, b) => b[1] - a[1])[0];
  return `<div class="grid gap-1" style="grid-template-columns:3.6rem repeat(7,minmax(0,1fr))">${cells}</div>
    <p class="text-xs text-theme-muted mt-3">✓ à l’heure · ↻ plus tard · point : non renseigné</p>
    ${top && top[1] >= 2 ? `<p class="text-sm text-theme-primary mt-2">${top[0]} demande un coup de pouce cette semaine : prévois un rappel avant l’heure.</p>` : ''}`;
}
const lastQuranStop = (before) => Object.keys(dailyLogs).filter((d) => d < before && surahName(dailyLogs[d].raw.quran_surah)).sort().pop() || null;

function renderSpirit(container) {
  const today = todayISO(); const monday = weekStart(today);
  const h = dailyHadiths[hadithIndex % (dailyHadiths.length || 1)];
  const counter = dailyHadiths.length ? `${hadithIndex + 1}/${dailyHadiths.length}` : '0/10';
  let readMin = 0;
  for (let i = 0; i < 7; i++) readMin += Number(dailyLogs[fAdd(monday, i)]?.raw?.reading || 0);
  const readGoal = targets.quranDaily * 7; const readPct = Math.min(100, Math.round((readMin / readGoal) * 100));
  const stop = lastQuranStop(fAdd(today, 1)); const stopRaw = stop ? dailyLogs[stop].raw : null;
  const verses = Object.keys(dailyLogs).filter((d) => dailyLogs[d].raw.quran_verse).sort().reverse().slice(0, 3)
    .map((d) => `<button type="button" onclick="openDailyForDate('${d}')" class="w-full text-left surface-subtle rounded-2xl p-3.5"><span class="block text-xs text-theme-muted capitalize">${dayLabel(d)}</span><span dir="auto" class="block font-arabic text-lg text-theme-primary">${esc(dailyLogs[d].raw.quran_verse)}</span></button>`).join('');
  const intention = intentionDraft?.monday === monday ? intentionDraft.text : weekIntentions[monday] || '';
  const grat = Object.keys(dailyLogs).sort().reverse().filter((d) => dailyLogs[d].gratitude).slice(0, 6)
    .map((d) => `<button type="button" onclick="openDailyForDate('${d}')" class="w-full text-left surface-subtle rounded-2xl p-3.5"><div class="text-[11px] text-theme-muted capitalize">${dayLabel(d)}</div><div class="text-sm text-theme-primary italic mt-0.5">« ${esc(dailyLogs[d].gratitude)} »</div></button>`).join('')
    || '<p class="text-xs text-theme-muted">Aucune gratitude notée pour l’instant.</p>';
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <section class="hero rounded-3xl p-6 sm:p-8">
      <div class="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <h1 class="text-3xl sm:text-5xl font-bold text-white mt-2 leading-tight">Le cœur aussi<br class="sm:hidden"> s’entraîne.</h1>
      <p id="spirit-message" class="text-sm sm:text-base text-white/85 mt-3 max-w-xl">${spiritMessage()}</p>
    </section>
    ${loadBanner()}
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
      <section class="surface rounded-3xl p-5 sm:p-6 space-y-3 lg:col-span-2"><h2 class="font-semibold text-theme-primary">Mes objectifs avec Tariq</h2><div id="spirit-goals" class="space-y-3">${spiritGoalsHtml(today)}</div></section>
      <section class="surface rounded-3xl p-5 sm:p-6 space-y-3">
        <div class="flex items-center justify-between gap-2"><h2 class="font-semibold text-theme-primary">Prières d’aujourd’hui</h2><span class="text-xs text-theme-muted">Enregistré au toucher</span></div>
        <div id="spirit-today">${spiritTodayHtml(today)}</div>
      </section>
      <form onsubmit="saveWeekIntention(event, '${monday}')" class="surface rounded-3xl p-5 sm:p-6 space-y-3">
        <h2 class="font-semibold text-theme-primary"><label for="week-intention">Mon intention de la semaine</label></h2>
        <input type="text" id="week-intention" maxlength="140" dir="auto" value="${esc(intention)}" placeholder="Une seule, petite et tenable" oninput="intentionDraft={monday:'${monday}',text:this.value}" class="w-full px-3.5 min-h-[44px] rounded-xl surface-subtle text-theme-primary text-sm"/>
        <button type="submit" class="w-full min-h-[44px] rounded-full surface-subtle text-sm font-semibold text-theme-primary ring-1 ring-emerald-500/40">Enregistrer l’intention</button>
      </form>
      <section class="surface rounded-3xl p-5 sm:p-6 space-y-3"><h2 class="font-semibold text-theme-primary">Ma semaine</h2><div id="spirit-week">${spiritWeekHtml()}</div></section>
      <section class="surface rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 class="font-semibold text-theme-primary">Coran</h2>
        ${stopRaw ? `<div><div class="text-xs text-theme-muted">Tu t’es arrêté le ${dayLabel(stop)}</div><div class="flex items-center justify-between gap-3"><span class="text-base font-semibold text-theme-primary">${esc(quranStopText(stopRaw))}</span><span dir="rtl" class="font-arabic text-xl text-theme-primary">${SURAHS[stopRaw.quran_surah - 1][1]}</span></div></div>`
          : '<p class="text-sm text-theme-secondary">Note où tu t’arrêtes après ta lecture : tu le retrouveras ici.</p>'}
        <div><div class="flex justify-between text-xs text-theme-secondary"><span>Lecture de la semaine</span><span>${readMin} / ${readGoal} min</span></div><div class="h-1.5 rounded-full bg-black/5 dark:bg-white/10 mt-1 overflow-hidden"><div class="h-full btn-primary" style="width:${readPct}%"></div></div></div>
        ${verses ? `<div class="space-y-2"><div class="text-xs text-theme-muted">Versets retenus</div>${verses}</div>` : ''}
        <button type="button" onclick="openSpiritEntry('${today}')" class="w-full min-h-[44px] rounded-full btn-primary text-sm font-semibold">Noter ma lecture</button>
      </section>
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
    <div class="surface rounded-3xl p-5 sm:p-6 space-y-2.5"><h2 class="font-semibold text-theme-primary mb-1">Journal de gratitude</h2>${grat}</div>
  </div>`;
}
function openSpiritEntry(ds) {
  openDailyForDate(ds);
  setTimeout(() => document.getElementById('spirit-entry')?.scrollIntoView({ block: 'start' }), 50);
}

// ---------- HISTORIQUE ----------
function changeMonth(d) { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + d, 1); refresh(); }
function resetToTodayMonth() { calendarMonth = new Date(); calendarMonth.setDate(1); refresh(); }
function closeDayDrawer() {
  document.getElementById('day-drawer-backdrop').classList.add('hidden');
  document.getElementById('day-drawer').classList.add('translate-x-full');
}
function dayFlags(ds) {
  const log = dailyLogs[ds]; const ks = kcalStatus(ds); const periods = periodsOn(ds);
  return {
    log, periods, neutral: periods.length > 0, kcalOk: ks === 'ok', kcalOver: ks === 'over',
    sport: workouts.filter((w) => w.date === ds), weigh: bodyComp.find((b) => b.date === ds), ci: getCheckin(ds),
    plan: hasPlan() && typeof MISSION !== 'undefined' && ds >= MISSION.start ? dayStatus(ds) : null,
  };
}
function renderAgenda(container) {
  const y = calendarMonth.getFullYear(), mo = calendarMonth.getMonth();
  const monthName = calendarMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const startW = (new Date(y, mo, 1).getDay() + 6) % 7, dim = new Date(y, mo + 1, 0).getDate(), today = todayISO();
  let logged = 0, kDays = 0, kOk = 0, sessions = 0, km = 0, planDays = 0, planDone = 0, cells = '';
  for (let i = 0; i < startW; i++) cells += '<div></div>';
  for (let d = 1; d <= dim; d++) {
    const ds = `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const f = dayFlags(ds), future = ds > today;
    if (f.log) logged++; if (f.log && (!f.neutral || f.kcalOk)) kDays++; if (f.kcalOk) kOk++;
    sessions += f.sport.length; km += f.sport.reduce((s, w) => s + (w.km || 0), 0);
    let ring = '';
    if (f.plan && !f.plan.rest && ds < today && (!f.neutral || f.plan.complete)) { planDays++; if (f.plan.complete) { planDone++; ring = 'border-emerald-500/70'; } else ring = 'border-rose-400/60'; }
    const dot = (cls) => `<span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${cls}"></span>`;
    cells += `<button type="button" onclick="openDayDrawer('${ds}')" aria-label="Voir le ${d}${f.neutral ? `, ${periodMode(f.periods[0]).label}` : ''}" class="aspect-square sm:aspect-auto sm:h-24 rounded-xl sm:rounded-2xl p-1.5 sm:p-2.5 flex flex-col justify-between text-left transition surface-subtle border ${ring} ${future ? 'opacity-50' : ''} ${ds === today ? 'ring-2 ring-emerald-500' : ''}">
      <span class="text-[11px] sm:text-sm font-semibold ${ds === today ? 'text-emerald-500' : 'text-theme-primary'} flex items-start justify-between">${d}${f.neutral ? `<i data-lucide="${periodMode(f.periods[0]).icon}" class="w-3 h-3 sm:w-4 sm:h-4 text-violet-500"></i>` : ''}</span>
      <div class="flex items-center gap-0.5 sm:gap-1 flex-wrap">
        ${f.log && (!f.neutral || f.kcalOk) ? dot(f.kcalOk ? 'bg-emerald-500' : f.kcalOver ? 'bg-rose-500' : 'bg-amber-400') : ''}${f.sport.length ? dot('bg-violet-500') : ''}${f.weigh ? dot('bg-sky-500') : ''}${f.ci ? dot('bg-zinc-400') : ''}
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
      ${kpi('Jours loggés', logged)}${kpi('Calories OK', `${kOk}<span class="text-sm text-theme-muted font-medium"> / ${kDays}</span>`)}
      ${kpi(`Séances${km ? ` · ${km.toFixed(1)} km` : ''}`, sessions)}${kpi('Plan respecté', adh != null ? adh + '%' : '—')}
    </div>
    <div class="surface rounded-3xl p-3 sm:p-6">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 px-1">
        <h2 class="text-base font-semibold capitalize text-theme-primary">${monthName}</h2>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-theme-secondary">${leg('bg-emerald-500', 'Kcal OK')}${leg('bg-rose-500', 'Kcal dépassées')}${leg('bg-violet-500', 'Sport')}${leg('bg-sky-500', 'Pesée')}${leg('bg-zinc-400', 'Sommeil')}</div>
      </div>
      <div class="grid grid-cols-7 gap-1 sm:gap-2 mb-1.5 text-center text-[10px] sm:text-[11px] font-medium text-theme-muted uppercase"><div>L</div><div>M</div><div>M</div><div>J</div><div>V</div><div>S</div><div>D</div></div>
      <div class="grid grid-cols-7 gap-1 sm:gap-2">${cells}</div>
      <p class="text-[11px] text-theme-muted mt-3 px-1">Bordure orange : séances prévues faites · rouge : séance prévue manquée.${Object.values(PERIOD_MODES).map((m) => ` <span class="inline-flex items-center gap-1 ml-2"><i data-lucide="${m.icon}" class="w-3 h-3 text-violet-500"></i>${m.label}</span>`).join('')}</p>
    </div>
  </div>`;
}
function drawerRow(l, v) { return `<div class="flex justify-between gap-3 py-1.5"><span class="text-theme-secondary">${l}</span><span class="font-medium text-theme-primary text-right">${v}</span></div>`; }
function drawerBlock(t, c, inner) { return `<section class="space-y-2"><div class="text-[11px] font-semibold uppercase tracking-wider ${c}">${t}</div><div class="surface-subtle rounded-2xl p-4 text-sm divide-y divide-black/5 dark:divide-white/5">${inner}</div></section>`; }
function prayerDrawerRows(ds) {
  const detail = dayPrayers(ds), legacy = legacyPrayers(dailyLogs[ds]?.raw);
  const old = legacy !== null ? drawerRow('Prières', legacyPrayersText(legacy)) : '';
  if (!prayerCount(detail)) return old || drawerRow('Prières', 'Non renseigné');
  return old + PRAYERS.map(([k, l]) => { const st = PRAYER_STATES[detail[k]]; return drawerRow(l, st ? `${st.mark} ${st.label}` : 'Non renseigné'); }).join('');
}
function openDayDrawer(ds) {
  document.getElementById('drawer-date-title').textContent = new Date(ds + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const f = dayFlags(ds); const today = todayISO(); const raw = f.log?.raw || {};
  const v = (x, u = '') => (x === null || x === undefined || x === '' ? '—' : `${x}${u}`);
  const periods = specialPeriods.filter((p) => p.start_date <= ds && p.end_date >= ds);
  let html = ds <= today ? `<button type="button" onclick="openDailyForDate('${ds}')" class="w-full py-3 rounded-full btn-primary text-sm font-semibold">Éditer cette journée</button>` : '';
  let empty = true;
  const intention = weekIntentions[weekStart(ds)];
  if (intention) html += drawerBlock('Intention de la semaine', 'text-amber-500', `<div dir="auto" class="text-theme-primary">${esc(intention)}</div>`);
  if (periods.length) html += drawerBlock('Période', 'text-amber-500', periods.map((p) => drawerRow(esc(p.title), periodRange(p))).join(''));
  if (f.plan && !f.plan.rest) html += drawerBlock('Plan du jour', 'text-emerald-500', f.plan.items.map((i) => drawerRow(esc(i.label), i.done ? '<span class="text-emerald-500">✓ Fait</span>' : ds >= today ? 'À faire' : f.neutral ? 'Non faite' : '<span class="text-rose-400">Manqué</span>')).join(''));
  if (f.sport.length) {
    empty = false;
    html += drawerBlock('Sport', 'text-violet-500', f.sport.map((w) => `<div class="py-2">
      <div class="flex justify-between"><span class="font-semibold text-theme-primary">${sportLabel(w.type)}</span><span class="flex items-center gap-2 text-xs text-theme-muted">Ressenti ${w.feeling}/5<button type="button" onclick="deleteWorkout('${w.id}', event)" class="p-1 rounded-md hover:text-rose-400" aria-label="Supprimer la séance"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button></span></div>
      <div class="text-xs text-theme-secondary mt-0.5">${[w.duration ? fmtMin(w.duration) : '', w.km ? w.km + ' km' : '', w.type === 'Course' && w.duration && w.km ? paceStr(w.duration, w.km) + '/km' : ''].filter(Boolean).join(' · ') || '—'}</div>
      ${w.comment ? `<div class="text-xs italic text-theme-secondary mt-1">${esc(w.comment)}</div>` : ''}</div>`).join(''));
  }
  if (f.ci) {
    empty = false;
    html += drawerBlock('Sommeil & récupération', 'text-sky-500', drawerRow('Sommeil', f.ci.sleep_min ? fmtMin(f.ci.sleep_min) : '—') + drawerRow('Score Circular', v(f.ci.sleep_score, '/100')) + drawerRow('FC repos', v(f.ci.rhr, ' bpm')) + drawerRow('Gêne ITB', v(f.ci.itb_pain, '/10')) + (f.ci.notes ? `<div class="pt-2 text-xs italic text-theme-secondary">${esc(f.ci.notes)}</div>` : ''));
  }
  if (f.log) {
    empty = false; const s = f.log.targetsSnapshot || targets;
    html += drawerBlock('Nutrition', 'text-emerald-500', drawerRow('Calories', `${v(raw.kcal)} / ${kcalTarget(ds)} kcal ${f.kcalOk ? '✓' : ''}`) + drawerRow('Protéines', `${v(raw.protein)} / ${s.protein} g`) + drawerRow('Glucides', v(raw.carbs, ' g')) + drawerRow('Lipides', v(raw.fat, ' g')) + drawerRow('Eau', v(raw.water, ' L')));
    html += drawerBlock('Spirituel', 'text-amber-500', prayerDrawerRows(ds) + drawerRow('Lecture', v(raw.reading, ' min')) + (surahName(raw.quran_surah) ? drawerRow('Coran, arrêt', esc(quranStopText(raw))) : '') + (raw.quran_verse ? drawerRow('Verset retenu', `<span dir="auto" class="font-arabic">${esc(raw.quran_verse)}</span>`) : '') + drawerRow('Adhkar', raw.adhkar ? 'Fait' : '—') + (f.log.gratitude ? `<div class="pt-2 text-xs italic text-theme-secondary">« ${esc(f.log.gratitude)} »</div>` : ''));
  }
  if (f.weigh) { empty = false; html += drawerBlock('Pesée hebdo', 'text-sky-500', BODY_METRICS.map((m) => drawerRow(m.label, `${f.weigh[m.key] || '—'} ${m.unit}`)).join('')); }
  if (empty) html += '<div class="surface-subtle rounded-2xl p-5 text-sm text-theme-muted text-center">Rien de loggé ce jour.</div>';
  document.getElementById('drawer-content').innerHTML = html;
  document.getElementById('day-drawer-backdrop').classList.remove('hidden');
  document.getElementById('day-drawer').classList.remove('translate-x-full');
  lucide.createIcons();
}

// ---------- QUOTIDIEN : point de saisie unique, aucun champ obligatoire ----------
const valOrEmpty = (v) => (v === null || v === undefined || v === '' ? '' : v);
const readNum = (id, int = false) => {
  const el = document.getElementById(id); if (!el || el.value === '') return null;
  const n = int ? parseInt(el.value, 10) : parseFloat(el.value); return Number.isFinite(n) ? n : null;
};
function shiftDailyDate(n) { const next = fAdd(selectedDailyDate || todayISO(), n); if (next > todayISO()) return; selectedDailyDate = next; refresh(); }
function dailyBlock(icon, color, title, right, inner, cls = '') {
  return `<section class="surface rounded-3xl p-5 sm:p-6 space-y-4 ${cls}">
    <div class="flex items-center justify-between gap-2"><h2 class="font-semibold text-base text-theme-primary flex items-center gap-2"><i data-lucide="${icon}" class="w-4 h-4 ${color}"></i> ${title}</h2>${right || ''}</div>${inner}</section>`;
}
function weighFields(prefix, b) {
  const inp = 'w-full mt-1 px-3 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm';
  const field = (id, l, v, step = '0.1') => `<div><label for="${prefix}${id}" class="text-[11px] text-theme-secondary">${l}</label><input type="number" inputmode="decimal" step="${step}" min="0" id="${prefix}${id}" value="${v || ''}" class="${inp}"/></div>`;
  return field('weight', 'Poids (kg)', b?.weight) + field('fat', 'Graisse (%)', b?.fat) + field('muscle', 'Muscle (kg)', b?.muscle) + field('visceral', 'Viscéral', b?.visceral, '1')
    + field('bmr', 'BMR (kcal)', b?.bmr, '1') + field('bmi', 'IMC', b?.bmi) + field('water', 'Eau (%)', b?.water) + field('protein', 'Protéines (%)', b?.protein);
}
function renderDaily(container) {
  const ds = selectedDailyDate || todayISO(); const today = todayISO();
  const log = dailyLogs[ds]; const raw = log?.raw || {};
  const snap = log?.targetsSnapshot || targets;
  const ci = getCheckin(ds) || {};
  const daySessions = workouts.filter((w) => w.date === ds);
  const plan = hasPlan() ? sessionPlan(ds) : [];
  const inp = 'w-full px-3.5 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm';
  const fld = (id, l, v, step = '1', cls = '', extra = '') => `<div class="${cls}"><label for="${id}" class="block text-xs text-theme-secondary mb-1.5">${l}</label><input type="number" inputmode="decimal" step="${step}" min="0" id="${id}" value="${valOrEmpty(v)}" class="${inp}" ${extra}/></div>`;
  const kcalFld = fld('d-kcal', 'Calories (kcal)', raw.kcal, '1', 'col-span-2'), proteinFld = fld('d-protein', 'Protéines (g)', raw.protein), waterFld = fld('d-water', 'Eau (L)', raw.water, '0.1');
  const macroFlds = fld('d-carbs', 'Glucides (g)', raw.carbs) + fld('d-fat', 'Lipides (g)', raw.fat);
  const legacyP = legacyPrayers(raw); const intention = weekIntentions[weekStart(ds)];
  const prevStop = lastQuranStop(ds); const prevSurah = prevStop ? dailyLogs[prevStop].raw.quran_surah : '';
  // Pesée hebdomadaire
  const wk = weighInOfWeek(ds); const isWeighDay = new Date(ds + 'T12:00:00').getDay() === Number(targets.weighDay);
  const paused = weighPaused(ds); const weighOpen = !wk && isWeighDay && !paused;
  // Période spéciale : les blocs non suivis sont repliés, jamais retirés (le formulaire enregistre tous les champs)
  const mode = periodsOn(ds).length ? periodMode(periodsOn(ds)[0]) : null; const fasting = mode === PERIOD_MODES.fast; const folded = [];
  const useful = (id, name, html) => { if (!mode || mode.show.includes(id)) return html; folded.push([name, html]); return ''; };
  const weighStatus = wk
    ? `<span class="text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 font-semibold">✓ ${dayLabel(wk.date)} · ${wk.weight} kg</span>`
    : paused ? `<span class="text-xs px-2.5 py-1 rounded-full surface-subtle text-theme-secondary font-semibold">En pause jusqu’au ${dayLabel(fAdd(nextWeighDate(ds), -1))}</span>`
    : `<span class="text-[11px] px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-500 font-semibold">À faire · ${DAY_NAMES[targets.weighDay]}</span>`;
  const planHtml = plan.length
    ? `<div class="flex flex-wrap gap-2">${plan.map((p) => { const done = daySessions.some((w) => w.type === p.type); return `<span class="text-[11px] px-2.5 py-1 rounded-full ${done ? 'bg-emerald-500/15 text-emerald-500 font-semibold' : 'surface-subtle text-theme-secondary'}">${done ? '✓ ' : ''}${p.label} · ${p.when}</span>`; }).join('')}</div>`
    : '<p class="text-xs text-theme-muted">Jour de repos prévu.</p>';
  const sessionsHtml = daySessions.map((w) => { const t = SPORT_TYPES[w.type] || SPORT_TYPES['Mobilité'];
    const meta = [w.duration ? fmtMin(w.duration) : '', w.km ? w.km + ' km' : '', w.type === 'Course' && w.duration && w.km ? paceStr(w.duration, w.km) + '/km' : '', `ressenti ${w.feeling}/5`].filter(Boolean).join(' · ');
    return `<div class="surface-subtle rounded-2xl p-3 flex items-center gap-3"><div class="w-9 h-9 rounded-xl ${t.bg} flex items-center justify-center shrink-0"><i data-lucide="${t.icon}" class="w-4 h-4 ${t.color}"></i></div>
      <div class="flex-1 min-w-0"><div class="text-sm font-semibold text-theme-primary">${sportLabel(w.type)}</div><div class="text-xs text-theme-secondary truncate">${meta}${w.comment ? ' · ' + esc(w.comment) : ''}</div></div>
      <button type="button" onclick="deleteWorkout('${w.id}', event)" class="p-2 rounded-lg text-theme-muted hover:text-rose-400" aria-label="Supprimer la séance"><i data-lucide="trash-2" class="w-4 h-4"></i></button></div>`; }).join('');
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Quotidien</h1><p class="text-sm text-theme-secondary mt-0.5">Tout se saisit ici. Aucun champ obligatoire : enregistre au fil de la journée.</p></div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" onclick="shiftDailyDate(-1)" class="p-2.5 rounded-full surface-subtle text-theme-secondary" aria-label="Jour précédent"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
        <input type="date" aria-label="Date" value="${ds}" max="${today}" onchange="if(this.value && this.value <= '${today}'){selectedDailyDate=this.value; refresh();}" class="px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary"/>
        <button type="button" onclick="shiftDailyDate(1)" ${ds >= today ? 'disabled' : ''} class="p-2.5 rounded-full surface-subtle text-theme-secondary disabled:opacity-30" aria-label="Jour suivant"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
        ${ds !== today ? `<button type="button" onclick="selectedDailyDate='${today}'; refresh();" class="px-3 py-2 rounded-full surface-subtle text-xs font-medium text-theme-primary">Aujourd'hui</button>` : ''}
      </div>
    </div>
    ${loadBanner()}
    ${periodBanner(ds)}
    ${periodForm ? periodPanel() : `<button type="button" onclick="openPeriodForm()" class="w-full sm:w-auto min-h-[44px] px-5 rounded-full surface-subtle text-sm font-semibold text-theme-primary inline-flex items-center justify-center gap-2"><i data-lucide="calendar-range" class="w-4 h-4"></i> Période spéciale</button>`}
    <form id="daily-form" onsubmit="saveDailyForm(event)" class="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
      ${dailyBlock('moon', 'text-sky-500', 'Sommeil & récupération', '<span class="text-[11px] text-theme-muted">Circular · le matin</span>',
        `<div class="grid grid-cols-2 gap-3">
          <div><label for="c-sleep-d" class="block text-xs text-theme-secondary mb-1.5">Sommeil (minutes)</label><input type="number" inputmode="numeric" min="0" max="960" id="c-sleep-d" placeholder="ex. 405" value="${valOrEmpty(ci.sleep_min)}" oninput="document.getElementById('c-sleep-d-h').textContent=this.value?'= '+fmtMin(+this.value):''" class="${inp}"/><div id="c-sleep-d-h" class="text-[11px] text-theme-muted mt-1 min-h-[1rem]">${ci.sleep_min ? '= ' + fmtMin(ci.sleep_min) : ''}</div></div>
          ${fld('c-score-d', 'Score Circular (0–100)', ci.sleep_score, '1', '', 'max="100"')}
          ${fld('c-rhr-d', 'FC repos (bpm)', ci.rhr, '1', '', 'max="120"')}
          ${fld('c-pain-d', 'Gêne ITB (0–10)', ci.itb_pain, '1', '', 'max="10"')}
          <div class="col-span-2"><label for="c-notes-d" class="block text-xs text-theme-secondary mb-1.5">Note récup (énergie, contexte…)</label><input type="text" id="c-notes-d" value="${esc(ci.notes)}" class="${inp}"/></div>
        </div>`)}
      ${useful('nutrition', 'nutrition', dailyBlock('utensils', 'text-emerald-500', 'Nutrition & eau', mode ? '<span class="text-xs text-theme-muted">Facultatif</span>' : `<span class="text-[11px] text-theme-muted">Cible ${kcalTarget(ds)} kcal</span>`,
        fasting ? `<div class="grid grid-cols-2 gap-3">${proteinFld}${waterFld}</div>
          <details><summary class="cursor-pointer min-h-[44px] flex items-center text-sm font-semibold text-theme-primary list-none">Calories, glucides, lipides ›</summary><div class="grid grid-cols-2 gap-3 mt-2">${kcalFld}${macroFlds}</div></details>`
        : `<div class="grid grid-cols-2 gap-3">${kcalFld}<p class="col-span-2 text-xs text-theme-secondary">Protéines : cible ${snap.protein} g · validé dès 160 g</p>${proteinFld}${macroFlds}${waterFld}</div>`))}
      ${useful('sport', 'sport', dailyBlock('activity', 'text-violet-500', 'Sport', `<span class="text-[11px] text-theme-muted">${daySessions.length} séance(s)</span>`,
        `<div class="space-y-2"><div class="text-[11px] uppercase tracking-wider text-theme-muted font-medium">Plan du jour</div>${planHtml}</div>
        ${sessionsHtml ? `<div class="space-y-2">${sessionsHtml}</div>` : ''}
        <div class="space-y-3 pt-1">
          <div class="text-[11px] uppercase tracking-wider text-theme-muted font-medium">Ajouter une séance</div>
          <div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Type de séance">
            ${Object.entries(SPORT_TYPES).map(([k, t], i) => `<label class="cursor-pointer"><input type="radio" name="w-type" value="${k}" ${i === 0 ? 'checked' : ''} class="peer sr-only"/><span class="flex flex-col items-center gap-1 py-2.5 rounded-xl surface-subtle text-xs text-theme-secondary peer-checked:ring-2 peer-checked:ring-emerald-500 peer-checked:text-theme-primary peer-focus-visible:ring-2"><i data-lucide="${t.icon}" class="w-4 h-4 ${t.color}"></i>${k === 'Mobilité' ? 'Cardio/Mob.' : k === 'Renfo' ? 'Muscu' : k}</span></label>`).join('')}
          </div>
          <div class="grid grid-cols-2 gap-3">${fld('w-duration', 'Durée (min)', '', '1', '', 'max="600"')}${fld('w-km', 'Distance (km)', '', '0.01', '', 'max="100"')}</div>
          <div><label for="w-feeling" class="text-xs text-theme-secondary">Ressenti <span id="w-feel-val" class="text-emerald-500 font-semibold">4/5</span></label><input type="range" min="1" max="5" value="4" id="w-feeling" oninput="document.getElementById('w-feel-val').textContent=this.value+'/5'" class="w-full accent-emerald-500 mt-2"/></div>
          <div><label for="w-comment" class="block text-xs text-theme-secondary mb-1.5">Commentaire</label><input type="text" id="w-comment" class="${inp}"/></div>
          <button type="button" onclick="addWorkoutFromDaily()" class="w-full py-2.5 rounded-full surface-subtle text-sm font-semibold text-theme-primary ring-1 ring-emerald-500/40">+ Ajouter cette séance</button>
        </div>`))}
      ${dailyBlock('moon-star', 'text-amber-500', 'Suivi spirituel', '',
        `<div id="spirit-entry" class="space-y-2 scroll-mt-24">
          ${intention ? `<p class="text-sm text-theme-primary">Intention de la semaine : <span dir="auto">${esc(intention)}</span></p>` : ''}
          <div class="flex items-center justify-between gap-2 text-xs"><span class="text-theme-secondary">Prières du jour${legacyP !== null ? ` · déjà saisi : ${legacyPrayersText(legacyP)}` : ''}</span><button type="button" onclick="setDailyPrayers(Object.fromEntries(PRAYERS.map(([k]) => [k, 'ontime'])))" class="shrink-0 px-3 min-h-[44px] rounded-full surface-subtle text-xs font-semibold text-theme-primary">Les 5 à l’heure</button></div>
          <div id="daily-prayers"></div>
          <input type="hidden" id="d-prayers"/>
        </div>
        <div class="space-y-2">
          <p class="text-xs text-theme-secondary">Coran : où je me suis arrêté${prevStop ? `<br>Dernier arrêt : ${esc(quranStopText(dailyLogs[prevStop].raw))} (${dayLabel(prevStop)})` : ''}</p>
          <div class="grid grid-cols-3 gap-3">
            <div class="col-span-2"><label for="d-surah" class="block text-xs text-theme-secondary mb-1.5">Sourate</label><select id="d-surah" class="${inp}"><option value="">Non renseigné</option>${SURAHS.map(([l, ar], i) => `<option value="${i + 1}" ${raw.quran_surah === i + 1 ? 'selected' : ''}>${i + 1}. ${l} · ${ar}</option>`).join('')}</select></div>
            ${fld('d-ayah', 'Verset', raw.quran_ayah, '1', '', `max="286" oninput="suggestSurah('${prevSurah}')"`)}
          </div>
          <div><label for="d-verse" class="block text-xs text-theme-secondary mb-1.5">Verset retenu (texte, sens ou référence)</label><input type="text" id="d-verse" dir="auto" value="${esc(raw.quran_verse)}" class="${inp}"/></div>
        </div>
        <div class="grid grid-cols-2 gap-3">${fld('d-reading', 'Lecture / Coran (min)', raw.reading)}
          <div class="flex items-end"><label class="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl surface-subtle cursor-pointer"><span class="text-theme-primary text-xs font-medium">Adhkar</span><input type="checkbox" id="d-adhkar" ${raw.adhkar ? 'checked' : ''} class="accent-emerald-500 w-4 h-4"/></label></div></div>
        <div><label for="d-gratitude" class="block text-xs text-theme-secondary mb-1.5">Gratitude / note du jour</label><input type="text" id="d-gratitude" value="${esc(raw.gratitude)}" class="${inp}"/></div>`)}
      ${useful('weigh', 'pesée', dailyBlock('scale', 'text-sky-500', 'Pesée hebdomadaire', weighStatus,
        `<p class="text-xs text-theme-secondary">Une seule pesée par semaine (lundi → dimanche), idéalement le ${DAY_NAMES[targets.weighDay]} matin à jeun.${wk && wk.date !== ds ? ' Enregistrer ici remplacera celle de la semaine.' : ''}</p>
        <details ${weighOpen ? 'open' : ''} class="group"><summary class="cursor-pointer text-xs font-semibold text-emerald-500 list-none">${wk ? 'Modifier / remplacer la pesée' : 'Saisir la pesée'} ›</summary>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">${weighFields('q-', wk && wk.date === ds ? wk : null)}</div>
          <button type="button" onclick="saveWeighIn('q-', '${ds}')" class="mt-3 w-full sm:w-auto px-5 py-2.5 rounded-full surface-subtle text-sm font-semibold text-theme-primary ring-1 ring-sky-500/40">Enregistrer la pesée du ${formatShortDateFR(ds)}</button>
        </details>`, 'lg:col-span-2'))}
      ${folded.length ? `<details id="daily-folded" class="lg:col-span-2"><summary class="surface rounded-2xl px-5 min-h-[52px] flex items-center justify-between gap-2 cursor-pointer list-none text-sm font-semibold text-theme-primary"><span>Autres champs, facultatifs : ${folded.map(([n]) => n).join(', ')}</span><span aria-hidden="true">›</span></summary><div class="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 mt-5">${folded.map(([, h]) => h).join('')}</div></details>` : ''}
      <div class="lg:col-span-2 sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] md:bottom-4 z-20 flex justify-end">
        <button type="submit" class="w-full sm:w-auto px-7 py-3 rounded-full btn-primary text-sm font-semibold shadow-xl">Enregistrer le ${formatShortDateFR(ds)}</button>
      </div>
    </form>
  </div>`;
  setDailyPrayers(dayPrayers(ds), true);
  bindDailyDraft(ds);
}
function setDailyPrayers(detail, init = false) {
  const el = document.getElementById('d-prayers'); if (!el) return;
  el.value = JSON.stringify(detail);
  if (!init) setDraft(selectedDailyDate || todayISO(), 'd-prayers', el.value);
  document.getElementById('daily-prayers').innerHTML = prayerButtons(detail, (k) => `tapDailyPrayer('${k}')`);
}
function tapDailyPrayer(key) {
  setDailyPrayers(nextPrayers(JSON.parse(document.getElementById('d-prayers').value), key));
  document.querySelector(`#daily-prayers [data-prayer="${key}"]`).focus({ preventScroll: true });
}
// Verset saisi sans sourate : on propose celle du dernier arrêt, visible et modifiable
function suggestSurah(last) {
  const sel = document.getElementById('d-surah');
  if (!last || sel.value || !document.getElementById('d-ayah').value) return;
  sel.value = last; setDraft(selectedDailyDate || todayISO(), 'd-surah', sel.value);
}
function workoutPayload(force) {
  const duration = readNum('w-duration', true), km = readNum('w-km'), comment = (document.getElementById('w-comment')?.value || '').trim();
  if (!force && duration == null && km == null && !comment) return null;
  const type = document.querySelector('input[name="w-type"]:checked')?.value || 'Course';
  return {
    session_date: selectedDailyDate || todayISO(), sport_type: type === 'Course' ? 'run' : type === 'Renfo' ? 'strength' : 'other',
    feeling: parseInt(document.getElementById('w-feeling').value, 10) || 4, comment: comment || null,
    duration_min: duration ? Math.min(600, Math.max(0, duration)) : null,
    distance_km: km ? Math.min(100, Math.max(0, km)) : null,
  };
}
// Retour : 'none' (rien à ajouter) | 'saved' | message d'erreur
async function insertWorkoutFromDaily(force) {
  const w = workoutPayload(force); if (!w) return 'none';
  const { error } = await sb.from('workout_sessions').insert({ user_id: currentUser.id, ...w });
  if (error) return `séance : ${error.message}`;
  clearDraft(w.session_date, 'w-');
  return 'saved';
}
async function addWorkoutFromDaily() {
  if (!currentUser || savingDaily) return;
  savingDaily = true;
  try {
    const res = await insertWorkoutFromDaily(true);
    if (res !== 'saved') { showToast(`Erreur ${esc(res)}`); return; }
    showToast('Séance ajoutée'); await syncFromSupabase();
  } finally { savingDaily = false; }
}
async function saveDailyForm(e) {
  e.preventDefault(); if (!currentUser || savingDaily) return;
  if (loadErrors.daily) { showToast('Journal non chargé : enregistrement bloqué pour ne rien écraser. Réessaie.'); return; }
  if (readNum('d-ayah', true) && !document.getElementById('d-surah').value) { showToast('Choisis la sourate du verset où tu t’es arrêté.'); return; }
  savingDaily = true;
  try { await spiritQueue; await persistDailyForm(); } finally { savingDaily = false; }
}
async function persistDailyForm() {
  const ds = selectedDailyDate || todayISO(); const prev = dailyLogs[ds] || {};
  const { kcal: _kcal, ...kept } = prev.raw || {}; // garde les clés que ce formulaire ne connaît pas
  const meta = {
    ...kept,
    protein: readNum('d-protein'), carbs: readNum('d-carbs'), fat: readNum('d-fat'), water: readNum('d-water'),
    ...prayerFields(prev.raw, JSON.parse(document.getElementById('d-prayers').value)), reading: readNum('d-reading', true),
    quran_surah: readNum('d-surah', true), quran_ayah: readNum('d-ayah', true) || null, quran_verse: document.getElementById('d-verse').value.trim(),
    adhkar: document.getElementById('d-adhkar').checked, gratitude: document.getElementById('d-gratitude').value.trim(),
    targetsSnapshot: prev.targetsSnapshot || { ...targets },
  };
  const kcal = readNum('d-kcal', true);
  const dailyTouched = Boolean(prev.raw) || kcal != null || Object.entries(meta).some(([k, v]) => k !== 'targetsSnapshot' && v !== null && v !== '' && v !== false);
  if (weekIntentions[ds]) meta.week_intention = weekIntentions[ds];
  const ci = { rhr: readNum('c-rhr-d', true), sleep_min: readNum('c-sleep-d', true), sleep_score: readNum('c-score-d', true), itb_pain: readNum('c-pain-d', true), notes: document.getElementById('c-notes-d').value.trim() || null };
  const ciTouched = Boolean(getCheckin(ds)) || Object.values(ci).some((v) => v !== null);
  const errors = []; let saved = 0;
  if (dailyTouched) {
    const { error } = await sb.from('daily_logs').upsert({ user_id: currentUser.id, log_date: ds, calories_kcal: kcal, notes: JSON.stringify(meta) }, { onConflict: 'user_id,log_date' });
    if (error) errors.push(`journée : ${error.message}`); else saved++;
  }
  if (ciTouched && typeof checkinsAvailable !== 'undefined' && !checkinsAvailable) errors.push('sommeil non chargé, donc non enregistré');
  else if (ciTouched) {
    const { error } = await sb.from('checkins').upsert({ user_id: currentUser.id, check_date: ds, ...ci }, { onConflict: 'user_id,check_date' });
    if (error) errors.push(`sommeil : ${error.message}`); else saved++;
  }
  const added = await insertWorkoutFromDaily(false);
  if (added === 'saved') saved++; else if (added !== 'none') errors.push(added);
  // Le brouillon n'est effacé que si tout est enregistré (la pesée a son propre bouton)
  if (!errors.length) ['c-', 'd-', 'w-'].forEach((p) => clearDraft(ds, p));
  if (errors.length) showToast(`Erreur ${esc(errors.join(' · '))}`);
  else showToast(saved ? `Journée du ${formatShortDateFR(ds)} enregistrée` : 'Rien à enregistrer');
  await syncFromSupabase();
}

// ---------- PESÉE HEBDOMADAIRE (règle : 1 par semaine lun→dim) ----------
async function saveWeighIn(prefix, date) {
  if (!currentUser || !date) return;
  if (loadErrors.body) { showToast('Pesées non chargées : enregistrement bloqué. Réessaie.'); return; }
  const num = (id) => readNum(prefix + id);
  const row = { weight_kg: num('weight'), bmr_kcal: num('bmr'), body_fat_pct: num('fat'), muscle_kg: num('muscle'), visceral_fat: num('visceral'), bmi: num('bmi'), water_pct: num('water'), protein_pct: num('protein') };
  if (row.weight_kg == null) { showToast('Poids requis pour une pesée'); return; }
  const others = bodyComp.filter((b) => weekStart(b.date) === weekStart(date) && b.date !== date).map((b) => b.date);
  if (others.length && !confirm(`Une pesée existe déjà cette semaine (${others.map(formatShortDateFR).join(', ')}). La remplacer par celle du ${formatShortDateFR(date)} ?`)) return;
  const { error } = await sb.from('body_metrics').upsert({ user_id: currentUser.id, measured_on: date, ...row }, { onConflict: 'user_id,measured_on' });
  if (error) { showToast(`Erreur : ${error.message}`); return; }
  if (others.length) {
    const { error: dErr } = await sb.from('body_metrics').delete().in('measured_on', others);
    if (dErr) showToast(`Ancienne pesée non supprimée : ${dErr.message}`);
  }
  if (prefix === 'q-') clearDraft(date, 'q-');
  showToast('Pesée hebdo enregistrée'); await syncFromSupabase();
}

// ---------- SPORT (tableau de bord) ----------
function paceStr(min, km) { if (!min || !km) return ''; const s = Math.round((min * 60) / km); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function renderSport(container) {
  const today = todayISO(); const monday = weekStart(today);
  const weekW = workouts.filter((w) => w.date >= monday && w.date <= today);
  const planned = { Course: 0, Renfo: 0, 'Mobilité': 0 };
  if (hasPlan()) for (let i = 0; i < 7; i++) sessionPlan(fAdd(monday, i)).forEach((p) => { planned[p.type]++; });
  else { planned.Course = targets.courseWeekly; planned.Renfo = targets.renfoWeekly; }
  const weekKm = weekW.reduce((s, w) => s + (w.km || 0), 0), weekMin = weekW.reduce((s, w) => s + (w.duration || 0), 0);
  const ring = (type) => {
    const done = weekW.filter((w) => w.type === type).length, goal = planned[type] || 0;
    const pct = goal ? Math.min(100, Math.round((done / goal) * 100)) : done ? 100 : 0; const t = SPORT_TYPES[type];
    return `<div class="surface rounded-2xl p-4 flex items-center gap-3">
      <div class="relative w-14 h-14 shrink-0 rounded-full" style="background:conic-gradient(#ff5b23 ${pct * 3.6}deg, var(--bg-subtle) 0)">
        <div class="absolute inset-1.5 rounded-full flex items-center justify-center" style="background:var(--bg-app)"><i data-lucide="${t.icon}" class="w-5 h-5 ${t.color}"></i></div></div>
      <div class="min-w-0"><div class="text-xs text-theme-muted">${sportLabel(type)}</div><div class="text-xl font-bold text-theme-primary">${done}<span class="text-sm text-theme-muted font-medium"> / ${goal}</span></div></div></div>`;
  };
  let weekPlan = '';
  for (let i = 0; i < 7; i++) {
    const ds = fAdd(monday, i); const p = hasPlan() ? sessionPlan(ds) : []; const done = workouts.filter((w) => w.date === ds);
    weekPlan += `<button type="button" onclick="${ds <= today ? `openDailyForDate('${ds}')` : `openDayDrawer('${ds}')`}" class="w-full text-left surface-subtle rounded-2xl p-3 flex items-start gap-3 ${ds === today ? 'ring-2 ring-emerald-500' : ''}">
      <span class="text-xs font-semibold text-theme-primary w-14 shrink-0 capitalize">${dayLabel(ds)}</span>
      <span class="flex-1 text-xs text-theme-secondary">${p.length ? p.map((x) => `${done.some((w) => w.type === x.type) ? '<span class="text-emerald-500 font-semibold">✓</span> ' : ''}${x.label} <span class="text-theme-muted">· ${x.when}</span>`).join('<br>') : '<span class="text-theme-muted">Repos</span>'}</span></button>`;
  }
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
  const recent = workouts.slice(0, 15).map((w) => {
    const t = SPORT_TYPES[w.type] || SPORT_TYPES['Mobilité'];
    const meta = [w.duration ? fmtMin(w.duration) : '', w.km ? `${w.km} km` : '', w.type === 'Course' && w.duration && w.km ? paceStr(w.duration, w.km) + '/km' : ''].filter(Boolean).join(' · ');
    return `<button type="button" onclick="openDayDrawer('${w.date}')" class="w-full surface-subtle rounded-2xl p-3.5 flex items-center gap-3 text-left">
      <div class="w-10 h-10 rounded-xl ${t.bg} flex items-center justify-center shrink-0"><i data-lucide="${t.icon}" class="w-5 h-5 ${t.color}"></i></div>
      <div class="flex-1 min-w-0"><div class="flex justify-between gap-2"><span class="text-sm font-semibold text-theme-primary">${sportLabel(w.type)}</span><span class="text-xs text-theme-muted shrink-0">${formatShortDateFR(w.date)}</span></div>
      <div class="text-xs text-theme-secondary truncate">${meta || '—'}${w.comment ? ' · ' + esc(w.comment) : ''}</div></div>
      <span class="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-semibold shrink-0">${w.feeling}/5</span></button>`;
  }).join('') || '<p class="text-xs text-theme-muted">Aucune séance.</p>';
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Sport</h1><p class="text-sm text-theme-secondary mt-0.5">Semaine en cours vs plan · ${weekKm ? weekKm.toFixed(1) + ' km · ' : ''}${weekMin ? fmtMin(weekMin) : '0 min'}</p></div>
      <button type="button" onclick="openDailyForDate('${today}')" class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full btn-primary text-sm font-semibold"><i data-lucide="plus" class="w-4 h-4"></i> Saisir une séance</button>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">${ring('Course')}${ring('Renfo')}${ring('Mobilité')}</div>
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
      <div class="lg:col-span-5 surface rounded-3xl p-5 sm:p-6 space-y-2"><h2 class="font-semibold text-theme-primary mb-1">Plan de la semaine</h2>${weekPlan}</div>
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
async function deleteWorkout(id, ev) {
  if (ev) ev.stopPropagation();
  if (!currentUser || !confirm('Supprimer cette séance ?')) return;
  const { error } = await sb.from('workout_sessions').delete().eq('id', id);
  if (error) { showToast(`Erreur : ${error.message}`); return; }
  if (!document.getElementById('day-drawer').classList.contains('translate-x-full')) closeDayDrawer();
  showToast('Séance supprimée'); await syncFromSupabase();
}

// ---------- POIDS & COMPOSITION (hebdomadaire) ----------
const FORGE_METRIC_COLORS = { weight: '#ff5b23', bmr: '#8b5cf6', fat: '#f59e0b', muscle: '#06b6d4', visceral: '#ef4444', bmi: '#a78bfa', water: '#0ea5e9', protein: '#14b8a6' };
function selectBodyMetric(k) { selectedMetric = k; refresh(); }
function renderBody(container) {
  const latest = bodyComp[bodyComp.length - 1], prev = bodyComp[bodyComp.length - 2];
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0];
  const vals = bodyComp.map((x) => x[meta.key]).filter((v) => v > 0);
  const today = todayISO(); const wk = weighInOfWeek(today);
  const inp = 'w-full mt-1 px-3 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm';
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Poids & composition</h1><p class="text-sm text-theme-secondary mt-0.5">1 pesée par semaine · historique et 2 mois de projection</p></div>
      <div class="flex flex-wrap items-center gap-2">
        ${wk ? `<span class="text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 font-semibold">Semaine faite · ${dayLabel(wk.date)}</span>` : weighPaused(today) ? `<span class="text-xs px-2.5 py-1 rounded-full surface-subtle text-theme-secondary font-semibold">Pesée en pause, reprise le ${dayLabel(nextWeighDate(today))}</span>` : `<span class="text-[11px] px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-500 font-semibold">Pesée de la semaine à faire</span>`}
        <button type="button" onclick="document.getElementById('weighin-form-wrap').classList.toggle('hidden')" class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full btn-primary text-sm font-semibold"><i data-lucide="plus" class="w-4 h-4"></i> ${wk ? 'Remplacer' : 'Pesée hebdo'}</button>
      </div>
    </div>
    <div id="weighin-form-wrap" class="hidden surface rounded-3xl p-5 sm:p-6 space-y-3">
      <div class="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div class="col-span-2 sm:col-span-1"><label for="b-date" class="text-[11px] text-theme-secondary">Date</label><input type="date" id="b-date" value="${today}" max="${today}" class="${inp}"/></div>
        ${weighFields('b-', latest)}
      </div>
      <button type="button" onclick="saveWeighIn('b-', document.getElementById('b-date').value)" class="w-full sm:w-auto px-6 py-2.5 rounded-full btn-primary text-sm font-semibold">Enregistrer</button>
      <p class="text-[11px] text-theme-muted">Si une pesée existe déjà dans la même semaine, elle sera remplacée (après confirmation).</p>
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
        <div><div class="text-[11px] uppercase tracking-wider text-theme-muted font-medium">Courbe hebdomadaire</div><h2 class="text-lg font-semibold text-theme-primary">${meta.label}${meta.unit ? ` (${meta.unit})` : ''}</h2></div>
        <div class="flex gap-4 text-xs text-theme-secondary"><span>Min <strong class="text-theme-primary">${vals.length ? Math.min(...vals) : '—'}</strong></span><span>Max <strong class="text-theme-primary">${vals.length ? Math.max(...vals) : '—'}</strong></span><span>Pesées <strong class="text-theme-primary">${vals.length}</strong></span></div>
      </div>
      <div class="relative h-64 sm:h-80 w-full"><canvas id="bodyChart"></canvas></div>
      ${selectedMetric === 'weight' ? '<p class="text-[11px] text-theme-muted mt-3">Points : pesées hebdo · tirets : trajectoire du plan (93 kg fin juin, 89–90 kg début septembre) · ligne verticale : aujourd’hui.</p>' : ''}
    </div>
  </div>`;
  renderBodyChart();
}
function renderBodyChart() {
  const ctx = document.getElementById('bodyChart'); if (!ctx) return;
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0];
  const color = FORGE_METRIC_COLORS[meta.key] || '#ff5b23';
  const today = todayISO(), first = bodyComp.length ? bodyComp[0].date : today;
  const start = first < fAdd(today, -56) ? first : fAdd(today, -56), end = fAdd(today, 60);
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
  const datasets = [{ label: meta.label, data, borderColor: color, backgroundColor: color + '22', borderWidth: 2.5, pointRadius: 5, pointBackgroundColor: color, spanGaps: true, tension: 0.25, fill: true }];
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
        ${f('s-read', 'Coran / jour (min)', targets.quranDaily)}
        <div><label for="s-weighday" class="text-xs text-theme-secondary">Jour de pesée</label><select id="s-weighday" class="w-full mt-1 px-3 py-2 rounded-xl surface-subtle text-sm text-theme-primary">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}" ${Number(targets.weighDay) === d ? 'selected' : ''}>${DAY_NAMES[d]}</option>`).join('')}</select></div>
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
  const i = (id, d) => { const n = parseInt(document.getElementById(id).value, 10); return Number.isFinite(n) && n >= 0 ? n : d; };
  targets = { kcal: i('s-kcal', 2000), protein: i('s-protein', 175), carbs: i('s-carbs', 175), fat: i('s-fat', 67),
    water: parseFloat(document.getElementById('s-water').value) || 2.5, renfoWeekly: i('s-renfo', 2), courseWeekly: i('s-course', 3), monthlyKm: i('s-km', 60),
    quranDaily: i('s-read', 5) || 5, weighDay: Number(document.getElementById('s-weighday').value) };
  saveTargets(); showToast('Cibles enregistrées');
}

// ---------- BOOT ----------
window.addEventListener('DOMContentLoaded', async () => {
  applyTheme(currentThemePref); renderNav(); lucide.createIcons();
  // INITIAL_SESSION est émis à l'abonnement : un seul chargement au démarrage.
  // SIGNED_IN est réémis au retour sur l'onglet : on ne recharge pas pendant une saisie.
  sb.auth.onAuthStateChange((event, session) => {
    const before = currentUser?.id; const editing = Object.keys(dailyDrafts).length > 0 || Boolean(window.quickEditing);
    currentUser = session?.user || null; renderNav(); lucide.createIcons();
    const changed = before !== currentUser?.id;
    if (event === 'INITIAL_SESSION' || changed || (event === 'SIGNED_IN' && !editing)) setTimeout(() => syncFromSupabase(), 0);
  });
});
