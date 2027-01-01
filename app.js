// =====================================================
// FORGE — Hybrid Athlete OS v20 (Forge 2.0)
// Données, règles et enregistrements. Les écrans sont dans views.js, les textes dans content.js.
// =====================================================
const SUPABASE_URL = 'https://dwzcomdlphgsfqrcqlph.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_2kp8HNiHhqWJ5eMT0PeJtQ_bLkr1Ysu';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const THEME_KEY = 'rb_os_theme_pref';
const TARGETS_KEY = 'rb_os_targets_v3';
const HADITH_LOOP_KEY = 'rb_os_hadiths_10_v2';
const HADITHS_ENABLED = false; // désactivés à l'écran le 01/01/2027 ; la table n'est pas touchée. true = la carte revient sur la page Foi

const DEFAULT_TARGETS = { kcal: 2000, protein: 175, carbs: 175, fat: 67, water: 2.5, kcalSport: 2200, steps: 8000, renfoWeekly: 2, courseWeekly: 3, monthlyKm: 60, quranDaily: 5 };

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


let currentThemePref = localStorage.getItem(THEME_KEY) || 'system';
let currentUser = null;
let currentView = 'home';
let selectedDailyDate = null; // jour affiché dans Santé et Foi ; null = aujourd'hui, même après minuit
let selectedMetric = 'weight';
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
const PROTEIN_MIN = 160; // journée validée à partir de ce seuil

// Chargement : tant qu'une table n'a pas été lue, on n'écrit pas dessus (sinon on écraserait par du vide)
const NOT_LOADED = 'chargement en cours';
let loadErrors = { daily: NOT_LOADED, body: NOT_LOADED, periods: NOT_LOADED };

// Brouillons des formulaires, par date : une re-création de la vue ne doit jamais effacer une saisie
let dailyDrafts = {};
let savingDaily = false;
const viewDay = () => selectedDailyDate || todayISO();
function setDraft(ds, key, value) { (dailyDrafts[ds] = dailyDrafts[ds] || {})[key] = value; }
function clearDraft(ds, prefix = '') {
  if (!dailyDrafts[ds]) return;
  Object.keys(dailyDrafts[ds]).forEach((k) => { if (k.startsWith(prefix)) delete dailyDrafts[ds][k]; });
  if (!Object.keys(dailyDrafts[ds]).length) delete dailyDrafts[ds];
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
// Jour de sport (Ziyad, 01/01/2027) : toute séance faite, ou prévue et non annulée, quel que soit le type
function isFuelDay(ds) {
  if (workouts.some((w) => w.date === ds)) return true;
  return hasPlan() && sessionPlan(ds).some((p) => p.status === 'done' || (ds >= todayISO() && (!p.status || p.status === 'planned')));
}
// Cibles figées le jour de la première saisie ; une ancienne saisie sans cible « sport » garde l'écart par défaut
function dayTargets(ds) {
  const snap = dailyLogs[ds]?.targetsSnapshot; const t = { ...targets, ...(snap || {}) };
  const sport = snap?.kcal && !snap.kcalSport ? snap.kcal + KCAL_RULES.trainingBonus : t.kcalSport;
  const extra = isFuelDay(ds) ? Math.max(0, sport - t.kcal) : 0;
  return { ...t, kcal: t.kcal + extra, carbs: t.carbs + Math.round(extra / 4) }; // le supplément va aux glucides
}
function kcalTarget(ds) { return dayTargets(ds).kcal; }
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
  if (window.activeChart || currentView === 'settings') refresh();
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (currentThemePref === 'system') applyTheme('system'); });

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
    water: Number(m.water ?? 0), steps: Number(m.steps ?? 0), prayers: Number(m.prayers ?? 0) === 5 ? 5 : 0, reading: Number(m.reading ?? 0),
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
  if (!HADITHS_ENABLED) return;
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
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), targets, weightGoals, bodyComp, dailyLogs, weekIntentions, workouts, specialPeriods, tasks }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = `forge-backup-${todayISO()}.json`; a.click(); URL.revokeObjectURL(url);
  showToast('Backup JSON téléchargé');
}


const SPORT_TYPES = {
  Course: { icon: 'footprints', color: 'text-emerald-500', bg: 'bg-emerald-500/15' },
  Renfo: { icon: 'dumbbell', color: 'text-violet-500', bg: 'bg-violet-500/15' },
  'Mobilité': { icon: 'bike', color: 'text-pink-500', bg: 'bg-pink-500/15' },
};
const sportLabel = (t) => (t === 'Renfo' ? 'Musculation' : t === 'Mobilité' ? 'Cardio / mobilité' : 'Course');
const hasPlan = () => typeof sessionPlan === 'function';
const getCheckin = (ds) => (typeof checkins !== 'undefined' ? checkins[ds] : null);

// ---------- SPIRITUEL ----------
// prayer_detail : { asr: 'ontime' | 'late' }, clé absente = non renseigné.
// prayers (lu par v_daily_summary) : 5 = les cinq renseignées ; 5 ou 0 sans détail complet = saisie d'avant la v11, conservée telle quelle.
const PRAYERS = [['fajr', 'Fajr'], ['dhuhr', 'Dhuhr'], ['asr', 'Asr'], ['maghrib', 'Maghrib'], ['isha', 'Isha']];
const PRAYER_STATES = {
  ontime: { label: 'À l’heure', mark: '✓', cls: 'btn-primary' },
  late: { label: 'Plus tard', mark: '↻', cls: 'is-late' },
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
function prayerButtons(ds) {
  const detail = dayPrayers(ds);
  return `<div class="grid grid-cols-5 gap-1.5 sm:gap-2.5">${PRAYERS.map(([k, l]) => { const st = PRAYER_STATES[detail[k]];
    return `<button type="button" id="pr-${k}" onclick="tapPrayer('${ds}', '${k}')" aria-label="${l} : ${st ? st.label : 'non renseigné'}" class="prayer-btn ${st ? st.cls : ''}">
      <span class="font-bold text-[13px] sm:text-base">${l}</span><span class="text-xs whitespace-nowrap tracking-tight">${st ? st.label : 'À noter'}</span></button>`; }).join('')}</div>`;
}

// Modifie quelques clés de la journée à partir de la ligne actuelle en base, sans toucher au reste
// kcal : undefined = calories inchangées (elles ont leur propre colonne)
async function patchDayNotes(ds, change, kcal) {
  const { data, error } = await sb.from('daily_logs').select('log_date, calories_kcal, notes').eq('user_id', currentUser.id).eq('log_date', ds).maybeSingle();
  if (error) throw error;
  const meta = parseNotesMeta(data?.notes); change(meta);
  if (!meta.targetsSnapshot) meta.targetsSnapshot = { ...targets };
  const row = { log_date: ds, calories_kcal: kcal === undefined ? data?.calories_kcal ?? null : kcal, notes: JSON.stringify(meta) };
  const { error: wErr } = await sb.from('daily_logs').upsert({ user_id: currentUser.id, ...row }, { onConflict: 'user_id,log_date' });
  if (wErr) throw wErr;
  applyLogRow(row);
}
function spiritBlocked() {
  if (!currentUser) return true;
  if (loadErrors.daily) { showToast('Journal non chargé : enregistrement bloqué pour ne rien écraser. Réessaie.'); return true; }
  return false;
}
// Sans `next`, un toucher passe à l'état suivant
function tapPrayer(ds, key, next = nextPrayers(dayPrayers(ds), key)) {
  if (spiritBlocked()) return;
  const mine = pendingPrayers = { ds, detail: next };
  refresh();
  spiritQueue = spiritQueue.then(async () => {
    if (pendingPrayers !== mine) return; // un toucher plus récent enregistrera l'état complet
    try {
      await patchDayNotes(ds, (m) => Object.assign(m, prayerFields(m, mine.detail)));
      if (pendingPrayers !== mine) return;
      pendingPrayers = null;
      refresh();
    } catch (err) {
      if (pendingPrayers === mine) pendingPrayers = null;
      showToast(`Prière non enregistrée : ${esc(err.message)}`); await syncFromSupabase();
    }
  });
}
// Ligne « Asr à l'heure » : même donnée que « Prières d'aujourd'hui »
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
function raiseQuranGoal() { targets.quranDaily = SPIRIT_GOALS.nextQuranMin; saveTargets(); showToast(`Objectif Coran : ${targets.quranDaily} min par jour`); refresh(); }
const lastQuranStop = (before) => Object.keys(dailyLogs).filter((d) => d < before && surahName(dailyLogs[d].raw.quran_surah)).sort().pop() || null;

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
function drawerRow(l, v) { return `<div class="flex justify-between gap-3 py-1.5"><span class="text-theme-secondary">${l}</span><span class="font-medium text-theme-primary text-right">${v}</span></div>`; }
function drawerBlock(t, c, inner) { return `<section class="space-y-2"><div class="text-xs font-semibold uppercase tracking-wider ${c}">${t}</div><div class="surface-subtle rounded-2xl p-4 text-sm divide-y divide-black/5 dark:divide-white/5">${inner}</div></section>`; }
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
  let html = ds <= today ? `<div class="space-y-2"><div class="text-xs text-theme-secondary">Modifier cette journée</div><div class="grid grid-cols-3 gap-2">${[['sport', 'Sport'], ['health', 'Santé'], ['faith', 'Foi']].map(([v, l]) => `<button type="button" onclick="openDay('${v}', '${ds}')" class="btn-ghost">${l}</button>`).join('')}</div></div>` : '';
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
    html += drawerBlock('Sommeil & récupération', 'text-pink-500', drawerRow('Sommeil', f.ci.sleep_min ? fmtMin(f.ci.sleep_min) : '—') + drawerRow('Score Circular', v(f.ci.sleep_score, '/100')) + drawerRow('FC repos', v(f.ci.rhr, ' bpm')) + drawerRow('Gêne au genou', v(f.ci.itb_pain, '/10')) + (f.ci.notes ? `<div class="pt-2 text-xs italic text-theme-secondary">${esc(f.ci.notes)}</div>` : ''));
  }
  if (f.log) {
    empty = false; const s = dayTargets(ds);
    html += drawerBlock('Nutrition', 'text-emerald-500', drawerRow('Calories', `${v(raw.kcal)} / ${kcalTarget(ds)} kcal ${f.kcalOk ? '✓' : ''}`) + drawerRow('Protéines', `${v(raw.protein)} / ${s.protein} g`) + drawerRow('Glucides', v(raw.carbs, ' g')) + drawerRow('Lipides', v(raw.fat, ' g')) + drawerRow('Eau', v(raw.water, ' L')) + drawerRow('Pas', raw.steps ? Number(raw.steps).toLocaleString('fr-FR') : '—'));
    html += drawerBlock('Spirituel', 'text-amber-500', prayerDrawerRows(ds) + drawerRow('Lecture', v(raw.reading, ' min')) + (surahName(raw.quran_surah) ? drawerRow('Coran, arrêt', esc(quranStopText(raw))) : '') + (raw.quran_verse ? drawerRow('Verset retenu', `<span dir="auto" class="font-arabic">${esc(raw.quran_verse)}</span>`) : '') + drawerRow('Dhikr', raw.adhkar ? 'Lu' : '—') + drawerRow('Tasbih', raw.tasbih ? 'Fait' : '—') + (f.log.gratitude ? `<div class="pt-2 text-xs italic text-theme-secondary">« ${esc(f.log.gratitude)} »</div>` : ''));
  }
  if (f.weigh) { empty = false; html += drawerBlock('Pesée', 'text-pink-500', BODY_METRICS.map((m) => drawerRow(m.label, `${f.weigh[m.key] || '—'} ${m.unit}`)).join('')); }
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
// Pesée de la date choisie, sinon la dernière pesée antérieure, toujours signalée comme telle
function weighFields(prefix, ds) {
  const own = bodyComp.find((x) => x.date === ds); const b = own || bodyComp.filter((x) => x.date < ds && x.weight > 0).pop();
  const note = b && !own ? `<p class="col-span-2 sm:col-span-4 text-xs text-theme-primary surface-subtle rounded-xl px-3 py-2.5">Valeurs du ${formatShortDateFR(b.date).slice(0, 5)}, corrige ce qui a changé. Vide ce que tu n’as pas mesuré.</p>` : '';
  const inp = 'w-full mt-1 px-3 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm';
  const field = (id, l, v, step = '0.1') => `<div><label for="${prefix}${id}" class="text-xs text-theme-secondary">${l}</label><input type="number" inputmode="decimal" step="${step}" min="0" id="${prefix}${id}" value="${v || ''}" class="${inp}"/></div>`;
  return note + field('weight', 'Poids (kg)', b?.weight) + field('fat', 'Graisse (%)', b?.fat) + field('muscle', 'Muscle (kg)', b?.muscle) + field('visceral', 'Viscéral', b?.visceral, '1')
    + field('bmr', 'BMR (kcal)', b?.bmr, '1') + field('bmi', 'IMC', b?.bmi) + field('water', 'Eau (%)', b?.water) + field('protein', 'Protéines (%)', b?.protein);
}

// ---------- PESÉE (n'importe quel jour ; une par date, un nouvel enregistrement corrige celle du jour) ----------
async function saveWeighIn(prefix, date) {
  if (!currentUser || !date) return;
  if (loadErrors.body) { showToast('Pesées non chargées : enregistrement bloqué. Réessaie.'); return; }
  const num = (id) => readNum(prefix + id);
  const row = { weight_kg: num('weight'), bmr_kcal: num('bmr'), body_fat_pct: num('fat'), muscle_kg: num('muscle'), visceral_fat: num('visceral'), bmi: num('bmi'), water_pct: num('water'), protein_pct: num('protein') };
  if (row.weight_kg == null) { showToast('Poids requis pour une pesée'); return; }
  const { error } = await sb.from('body_metrics').upsert({ user_id: currentUser.id, measured_on: date, ...row }, { onConflict: 'user_id,measured_on' });
  if (error) { showToast(`Erreur : ${error.message}`); return; }
  if (prefix === 'q-') clearDraft(date, 'q-');
  showToast(`Pesée du ${formatShortDateFR(date)} enregistrée`); await syncFromSupabase();
}

// ---------- SPORT (tableau de bord) ----------
function paceStr(min, km) { if (!min || !km) return ''; const s = Math.round((min * 60) / km); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
async function deleteWorkout(id, ev) {
  if (ev) ev.stopPropagation();
  if (!currentUser || !confirm('Supprimer cette séance ?')) return;
  const { error } = await sb.from('workout_sessions').delete().eq('id', id);
  if (error) { showToast(`Erreur : ${error.message}`); return; }
  if (!document.getElementById('day-drawer').classList.contains('translate-x-full')) closeDayDrawer();
  await unlinkWorkoutFromPlan(id);
  showToast('Séance supprimée'); await syncFromSupabase();
}

// ---------- POIDS & COMPOSITION ----------
function renderBodyChart() {
  const ctx = document.getElementById('bodyChart'); if (!ctx) return;
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0];
  const color = '#ff5b23';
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


// ---------- BOOT ----------
window.addEventListener('DOMContentLoaded', async () => {
  applyTheme(currentThemePref); renderNav(); refresh();
  // INITIAL_SESSION est émis à l'abonnement : un seul chargement au démarrage.
  // SIGNED_IN est réémis au retour sur l'onglet : on ne recharge pas pendant une saisie.
  sb.auth.onAuthStateChange((event, session) => {
    const before = currentUser?.id; const editing = Object.keys(dailyDrafts).length > 0 || Boolean(window.quickEditing);
    currentUser = session?.user || null; renderNav(); lucide.createIcons();
    const changed = before !== currentUser?.id;
    if (event === 'INITIAL_SESSION' || changed || (event === 'SIGNED_IN' && !editing)) setTimeout(() => syncFromSupabase(), 0);
  });
});
