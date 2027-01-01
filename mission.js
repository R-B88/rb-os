// =====================================================
// FORGE — Module MISSION 2027 (Hybrid Athlete) — v7
// À charger APRÈS app.js : <script src="./mission.js"></script>
// Règles, XP, badges, alertes et validation rapide d'une séance (écrans dans views.js)
// =====================================================
const MISSION = {
  start: '2026-12-28',
  startKg: 105.9,
  milestoneKg: 93,
  goalKg: 89.5,
  // Environ 0,5 kg/sem. en moyenne, plus lent en montagne et pendant le Ramadan
  path: [
    ['2026-12-28', 105.9], ['2027-01-06', 104.9], ['2027-01-16', 104.5],
    ['2027-02-07', 102.7], ['2027-03-10', 101.5], ['2027-06-05', 94.2], ['2027-06-30', 93.0], ['2027-09-05', 89.5],
  ],
  events: [
    { label: 'Semi de Valence, sous 2h00', date: '2027-10-24' },
    { label: '10 km, sous 53 min', date: '2027-06-05' },
    { label: 'Palier 93 kg', date: '2027-06-30' },
    { label: 'Objectif 89-90 kg', date: '2027-09-05' },
  ],
  phases: [
    { id: 'travel', label: 'Voyage & montagne — maintien', from: '2027-01-07', to: '2027-01-16' },
    { id: 'ramadan', label: 'Ramadan — maintien de la forme', from: '2027-02-08', to: '2027-03-10' },
    { id: 'base', label: 'Reconstruction', from: '2026-12-28', to: '2027-02-07' },
    { id: 'build', label: 'Perte de poids & vitesse', from: '2027-03-11', to: '2027-06-30' },
    { id: 'semi', label: 'Prépa semi-marathon', from: '2027-07-01', to: '2027-10-24' },
  ],
  hr: { z2: '133–146 bpm', z2note: 'plafond 140 en janvier' },
  ranks: [
    [0, 'Recrue'], [300, 'Coureur engagé'], [800, 'Hybrid I'],
    [1600, 'Hybrid II'], [3000, 'Hybrid III'], [5000, 'Hybrid Athlete'],
  ],
};

let checkins = {};
let checkinsAvailable = true;
let checkinsError = '';

// ---------- Helpers ----------
const fmtSleep = (min) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, '0')}`;
const mIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mDate = (s) => new Date(s + 'T12:00:00');
const mDays = (a, b) => Math.round((mDate(b) - mDate(a)) / 86400000);

function missionPhase(ds) {
  return MISSION.phases.find((p) => ds >= p.from && ds <= p.to) || { id: 'base', label: 'Reconstruction' };
}
function plannedWeight(ds) {
  const p = MISSION.path;
  if (ds <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    if (ds <= p[i][0]) {
      const [d0, w0] = p[i - 1]; const [d1, w1] = p[i];
      return w0 + (w1 - w0) * (mDays(d0, ds) / Math.max(1, mDays(d0, d1)));
    }
  }
  return p[p.length - 1][1];
}
// Dernière pesée connue à une date (et la précédente)
function lastWeighIn(ds) {
  const pts = bodyComp.filter((b) => b.date <= ds && b.weight > 0);
  return pts.length ? pts[pts.length - 1] : null;
}
function previousWeighIn(ref) {
  if (!ref) return null;
  const pts = bodyComp.filter((b) => b.date < ref.date && b.weight > 0);
  return pts.length ? pts[pts.length - 1] : null;
}
// Perte en kg par semaine : moyenne des 7 derniers jours contre celle des 7 jours d'avant.
// Avec des pesées rapprochées, comparer deux jours isolés ferait passer l'eau pour de la graisse.
function weeklyLoss(today) {
  const mean = (from, to) => {
    const pts = bodyComp.filter((b) => b.weight > 0 && b.date >= fAdd(today, from) && b.date <= fAdd(today, to) && !weighPaused(b.date));
    return pts.length ? { kg: pts.reduce((s, b) => s + b.weight, 0) / pts.length, day: pts.reduce((s, b) => s + mDays(today, b.date), 0) / pts.length } : null;
  };
  const now = mean(-6, 0), before = mean(-13, -7);
  return now && before ? ((before.kg - now.kg) / (now.day - before.day)) * 7 : null;
}

// Ajustements ponctuels, date par date (prioritaires sur la semaine type)
const PLAN_OVERRIDES = {
  '2026-12-28': [{ type: 'Renfo', label: 'Muscu — haut du corps & tronc', when: 'Soir' }],
  '2026-12-29': [{ type: 'Course', label: 'EF 30–40 min Z2 (≤ 140 bpm)', when: 'Soir' }],
  '2026-12-30': [{ type: 'Renfo', label: 'Muscu — bas du corps & hanches (élastique)', when: 'Soir' }],
  '2026-12-31': [],
  '2027-01-02': [{ type: 'Mobilité', label: 'Cycling indoor 40–45 min + hanches élastique', when: 'Soir' }],
  '2027-01-01': [{ type: 'Course', label: 'Sortie longue Z2 50–60 min', when: 'Matin' }],
  '2027-01-03': [],
};

function sessionPlan(ds) {
  if (PLAN_OVERRIDES[ds]) return PLAN_OVERRIDES[ds];
  const phase = missionPhase(ds).id;
  const dow = mDate(ds).getDay();
  if (phase === 'travel') return [{ type: 'Renfo', label: '30 min poids du corps + marche/rando', when: 'Libre' }];
  const ramadan = phase === 'ramadan';
  const quality = ds >= '2027-02-01' && !ramadan;
  const plans = {
    1: [{ type: 'Renfo', label: 'Muscu A — bas du corps & hanches', when: ramadan ? 'Après ftour' : 'Soir' }],
    2: [{ type: 'Course', label: ramadan ? 'EF 30–40 min (Z2)' : 'EF 35–45 min (Z2) + lignes droites', when: ramadan ? 'Avant ftour' : 'Matin' }],
    3: [],
    4: [
      { type: 'Course', label: quality ? 'Séance qualité (seuil/VMA)' : 'EF 35–45 min (Z2)', when: ramadan ? 'Avant ftour' : 'Matin' },
      { type: 'Renfo', label: 'Muscu B — haut du corps & tronc', when: ramadan ? 'Après ftour' : 'Soir' },
    ],
    5: ramadan ? [] : [{ type: 'Mobilité', label: 'Cycling indoor 45 min + hanches élastique', when: 'Soir' }],
    6: [],
    0: [{ type: 'Course', label: ramadan ? 'Sortie longue courte (≤ 60 min)' : 'Sortie longue Z2', when: 'Matin' }],
  };
  return plans[dow];
}
function dayStatus(ds) {
  const plan = sessionPlan(ds);
  const done = workouts.filter((w) => w.date === ds).map((w) => w.type);
  const items = plan.map((p) => ({ ...p, done: done.includes(p.type) }));
  return { items, rest: plan.length === 0, complete: items.every((i) => i.done) };
}
function proteinOk(ds) { const l = dailyLogs[ds]; return Boolean(l && l.protein >= PROTEIN_MIN); }

// Récompense le plan respecté (repos compris), pas les séances en plus
function trainingXP(ds, today) {
  const done = workouts.filter((w) => w.date === ds); const st = dayStatus(ds);
  if (!st.planned) return done.length ? 25 : 0;
  if (st.rest) return ds < today && !done.some((w) => w.type !== 'Mobilité') ? 15 : 0;
  return st.items.filter((i) => i.done).length * 25;
}
function computeXP() {
  let xp = 0; let weighWeek = ''; const today = todayISO();
  for (let d = mDate(MISSION.start); mIso(d) <= today; d = new Date(d.getTime() + 86400000)) {
    const ds = mIso(d); const info = getDayScore(ds);
    if (info.logged) xp += 10;
    if (info.kcalOk) xp += 15;
    if (proteinOk(ds)) xp += 10;
    xp += trainingXP(ds, today);
    if (weekStart(ds) !== weighWeek && bodyComp.some((b) => b.date === ds)) { xp += 20; weighWeek = weekStart(ds); } // une fois par semaine : se peser plus souvent ne rapporte pas plus
    if (checkins[ds]) xp += 5;
  }
  let rank = MISSION.ranks[0]; let next = null;
  MISSION.ranks.forEach((r, i) => { if (xp >= r[0]) { rank = r; next = MISSION.ranks[i + 1] || null; } });
  return { xp, rank: rank[1], floor: rank[0], next };
}
// Période spéciale : un jour non saisi ne casse pas la série et ne la fait pas monter
function computeStreak() {
  let streak = 0; let ds = todayISO();
  if (!dailyLogs[ds]) ds = fAdd(ds, -1);
  for (; ds >= MISSION.start && (dailyLogs[ds] || isNeutralDay(ds)); ds = fAdd(ds, -1)) if (dailyLogs[ds]) streak++;
  return streak;
}
function computeBadges(streak) {
  const since = bodyComp.filter((b) => b.date >= MISSION.start && b.weight > 0);
  const minW = since.length ? Math.min(...since.map((b) => b.weight)) : MISSION.startKg;
  const weighWeeks = new Set(since.map((b) => weekStart(b.date))).size;
  const renfo = workouts.filter((w) => w.date >= MISSION.start && w.type === 'Renfo').length;
  const runs = workouts.filter((w) => w.date >= MISSION.start && w.type === 'Course').length;
  const goodNights = Object.values(checkins).filter((c) => c.sleep_score >= 80).length;
  // have / need : avancement affiché dans Historique ; les paliers de poids n'ont pas de jauge
  // after : palier précédent à obtenir avant que celui-ci s'affiche
  const step = (label, have, need, after = 0) => ({ label, have: Math.min(have, need), need, ok: have >= need, shown: have >= after });
  return [
    { label: 'Sous 104 kg', ok: minW < 104 }, { label: 'Sous 100 kg', ok: minW < 100 },
    { label: 'Sous 95 kg', ok: minW < 95 }, { label: 'Palier 93 kg', ok: minW <= MISSION.milestoneKg }, { label: 'Objectif 89-90 kg', ok: minW <= MISSION.goalKg },
    step('Série de 7 jours', streak, 7), step('Série de 30 jours', streak, 30, 7),
    step('4 semaines avec pesée', weighWeeks, 4), step('12 semaines avec pesée', weighWeeks, 12, 4),
    step('10 séances de muscu', renfo, 10), step('25 séances de muscu', renfo, 25, 10),
    step('30 sorties course', runs, 30), step('10 nuits à 80 ou plus', goodNights, 10),
  ];
}
function coachAlerts() {
  const alerts = []; const today = todayISO(); const neutral = isNeutralDay(today); // sommeil, FC et douleur restent surveillés
  const keys = Object.keys(checkins).sort().slice(-3);
  const lastKey = keys[keys.length - 1];
  const age = lastKey ? mDays(lastKey, today) : 99; // un relevé ancien ne décrit pas l'état du jour
  const last = age <= 1 ? checkins[lastKey] : null;
  const consecutive = keys.length === 3 && age <= 1 && mDays(keys[0], keys[2]) === 2;
  if (consecutive && keys.every((k) => checkins[k].rhr >= 61)) alerts.push('FC repos ≥ 61 bpm depuis 3 jours → semaine allégée.');
  if (last && last.itb_pain >= 3) alerts.push('Douleur au genou ≥ 3/10 → vélo/elliptique 48 h, pas de course.');
  if (last && age === 0 && last.sleep_min && last.sleep_min < 390) alerts.push(`Sommeil ${fmtSleep(last.sleep_min)} (< 6h30) → pas de séance qualité aujourd’hui.`);
  if (last && age === 0 && last.sleep_score != null && last.sleep_score < 60) alerts.push(`Score de sommeil Circular ${last.sleep_score}/100 → séance facile ou repos actif.`);
  let lowProt = 0;
  for (let i = 1; i <= 7; i++) {
    const ds = mIso(new Date(mDate(today).getTime() - i * 86400000));
    if (dailyLogs[ds]?.protein > 0 && !proteinOk(ds) && !isNeutralDay(ds)) lowProt++; // 0 = non renseigné
  }
  if (lowProt >= 3 && !neutral) alerts.push(`Protéines < 160 g sur ${lowProt} des 7 derniers jours.`);
  const loss = weeklyLoss(today);
  if (loss > 1 && !neutral && missionPhase(today).id !== 'travel') alerts.push(`Perte d’environ ${loss.toFixed(1)} kg par semaine → envisager +150 kcal si fatigue.`);
  return alerts;
}

// ---------- Data ----------
async function loadCheckins() {
  if (!currentUser) return;
  const { data, error } = await sb.from('checkins').select('check_date, rhr, sleep_min, sleep_score, itb_pain, notes').order('check_date');
  if (error) { checkinsAvailable = false; checkinsError = error.message; return; }
  checkinsAvailable = true; checkinsError = '';
  checkins = {};
  (data || []).forEach((r) => { checkins[r.check_date] = r; });
}

// ---------- Validation rapide d'une séance prévue ----------
window.quickEditing = null;
let quickSaving = false;
let quickDraft = {}; // saisie en cours, conservée si la vue est recréée
function openQuickDone(id) { window.quickEditing = window.quickEditing === id ? null : id; quickDraft = {}; refresh(); }
function quickDoneForm(i) {
  const inp = 'w-full mt-1 px-3 min-h-[44px] rounded-xl surface-subtle text-theme-primary text-sm';
  const val = (k, v) => esc(quickDraft[k] ?? v ?? '');
  const feel = Number(quickDraft['qd-feel'] ?? 4);
  return `<div id="quick-done" class="space-y-3 px-1 pt-1" oninput="quickDraft[event.target.id]=event.target.value" onkeydown="if(event.key==='Enter' && event.target.tagName==='INPUT'){event.preventDefault(); saveQuickDone('${i.id}');}">
    <p class="text-xs text-theme-secondary">Prérempli avec le prévu : corrige avec ce que tu as vraiment fait.</p>
    <div class="grid ${i.type === 'Renfo' ? 'grid-cols-2' : 'grid-cols-3'} gap-2">
      <div><label for="qd-min" class="text-xs text-theme-secondary">Durée (min)</label><input type="number" inputmode="numeric" min="1" max="600" id="qd-min" value="${val('qd-min', i.duration)}" class="${inp}"/></div>
      ${i.type === 'Renfo' ? '' : `<div><label for="qd-km" class="text-xs text-theme-secondary">Km</label><input type="number" inputmode="decimal" min="0" max="100" step="0.01" id="qd-km" value="${val('qd-km', i.type === 'Course' ? i.km : '')}" class="${inp}"/></div>`}
      <div><label for="qd-feel" class="text-xs text-theme-secondary">Ressenti</label><select id="qd-feel" class="${inp}">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${n === feel ? 'selected' : ''}>${n}/5</option>`).join('')}</select></div>
    </div>
    <div><label for="qd-comment" class="text-xs text-theme-secondary">Commentaire (facultatif)</label><input type="text" id="qd-comment" value="${val('qd-comment', '')}" class="${inp}"/></div>
    <div class="flex gap-2"><button type="button" onclick="openQuickDone('${i.id}')" class="px-5 min-h-[44px] rounded-full surface-subtle text-sm font-medium text-theme-primary">Annuler</button>
      <button type="button" onclick="saveQuickDone('${i.id}')" class="flex-1 min-h-[44px] rounded-full btn-primary text-sm font-semibold">Enregistrer</button></div></div>`;
}
// Un seul geste : crée la séance réalisée à la date prévue, puis passe la séance prévue à « Fait »
async function saveQuickDone(id) {
  if (!currentUser || quickSaving) return;
  const item = plannedSessions.find((p) => p.id === id); if (!item || item.date > todayISO()) return;
  const min = readNum('qd-min', true), km = document.getElementById('qd-km') ? readNum('qd-km') : null;
  if (!min || min < 1 || min > 600) { showToast('Indique la durée, entre 1 et 600 min'); return; }
  if (km != null && (km < 0 || km > 100)) { showToast('Distance entre 0 et 100 km'); return; }
  const row = {
    session_date: item.date, sport_type: PLAN_TYPE_TO_DB[item.type],
    feeling: parseInt(document.getElementById('qd-feel').value, 10), comment: document.getElementById('qd-comment').value.trim() || item.title || null,
    duration_min: min, distance_km: km || null,
  };
  quickSaving = true;
  try {
    // Déjà enregistrée depuis un autre appareil ? On recharge au lieu de créer un doublon
    const same = await sb.from('workout_sessions').select('id').eq('session_date', row.session_date).eq('sport_type', row.sport_type);
    if (same.error) { showToast(`Erreur séance : ${esc(same.error.message)}`); return; }
    if ((same.data || []).some((r) => !workouts.some((w) => w.id === r.id))) {
      window.quickEditing = null; quickDraft = {}; showToast('Une séance de ce type est déjà enregistrée ce jour'); await syncFromSupabase(); return;
    }
    const { data, error } = await sb.from('workout_sessions').insert({ user_id: currentUser.id, ...row }).select('id').single();
    if (error) { showToast(`Erreur séance : ${esc(error.message)}`); return; }
    window.quickEditing = null; quickDraft = {};
    if (await markPlanDone(id, data.id)) showToast('Séance enregistrée, plan à jour');
    await syncFromSupabase();
  } finally { quickSaving = false; }
}

const _syncBase = syncFromSupabase;
syncFromSupabase = async function () {
  await loadCheckins();
  await _syncBase();
};
