// =====================================================
// FORGE — Module MISSION 2027 (Hybrid Athlete) — v7
// À charger APRÈS app.js : <script src="./mission.js"></script>
// Pesées libres · saisies centralisées dans Quotidien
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
    { label: 'Semi Valencia — sub 2h00', date: '2027-10-24' },
    { label: '10 km — sub 53 (bonus)', date: '2027-06-05' },
    { label: 'Palier 93 kg', date: '2027-06-30' },
    { label: 'Objectif 89–90 kg', date: '2027-09-05' },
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

function dailyQuote() {
  const q = window.FORGE_QUOTES || ['La discipline construit ce que la motivation commence.'];
  return q[Math.floor(Date.now() / 86400000) % q.length];
}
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
function proteinOk(ds) { const l = dailyLogs[ds]; return Boolean(l && l.protein >= 160); }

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
  return [
    { label: 'Sous 104 kg', ok: minW < 104 }, { label: 'Sous 100 kg', ok: minW < 100 },
    { label: 'Sous 95 kg', ok: minW < 95 }, { label: 'Palier 93 kg', ok: minW <= MISSION.milestoneKg }, { label: 'Objectif 89–90 kg', ok: minW <= MISSION.goalKg },
    { label: '4 semaines avec pesée', ok: weighWeeks >= 4 }, { label: '12 semaines avec pesée', ok: weighWeeks >= 12 },
    { label: 'Série 7 jours', ok: streak >= 7 }, { label: 'Série 30 jours', ok: streak >= 30 },
    { label: '10 séances muscu', ok: renfo >= 10 }, { label: '25 séances muscu', ok: renfo >= 25 },
    { label: '30 sorties course', ok: runs >= 30 }, { label: '10 nuits ≥ 80', ok: goodNights >= 10 },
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
  if (last && last.itb_pain >= 3) alerts.push('Douleur ITB ≥ 3/10 → vélo/elliptique 48 h, pas de course.');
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
// Pas de <form> : ce bloc s'affiche aussi à l'intérieur du formulaire de Quotidien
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

// ---------- View ----------
function renderMission(container) {
  const today = todayISO();
  const phase = missionPhase(today);
  const mode = isNeutralDay(today) ? periodMode(periodsOn(today)[0]) : null;
  const status = dayStatus(today);
  const xp = computeXP();
  const streak = computeStreak();
  const badges = computeBadges(streak);
  const alerts = coachAlerts();
  const lw = lastWeighIn(today); const pw = previousWeighIn(lw);
  const target = plannedWeight(today);
  const gap = lw ? lw.weight - plannedWeight(lw.date) : null;
  const lost = lw ? MISSION.startKg - lw.weight : 0;
  const pctGoal = Math.max(0, Math.min(100, Math.round((lost / (MISSION.startKg - MISSION.goalKg)) * 100)));
  const xpPct = xp.next ? Math.round(((xp.xp - xp.floor) / (xp.next[0] - xp.floor)) * 100) : 100;
  const ci = checkins[today] || {};
  let week = '';
  const monday = new Date(mDate(today).getTime() - ((mDate(today).getDay() + 6) % 7) * 86400000);
  for (let i = 0; i < 7; i++) {
    const ds = mIso(new Date(monday.getTime() + i * 86400000));
    const st = dayStatus(ds); const past = ds < today;
    const color = st.rest ? 'bg-black/5 dark:bg-white/10 text-theme-muted' : st.complete ? 'btn-primary' : past && !isNeutralDay(ds) ? 'bg-rose-500/15 text-rose-400' : 'surface-subtle text-theme-secondary';
    week += `<div class="flex flex-col items-center gap-1"><span class="text-[10px] text-theme-muted">${['L', 'M', 'M', 'J', 'V', 'S', 'D'][i]}</span>
      <div class="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-xs font-semibold ${color} ${ds === today ? 'ring-2 ring-emerald-500' : ''}">${st.rest ? '·' : st.complete ? '✓' : st.items.length}</div></div>`;
  }
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <section class="hero rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
      <div class="min-w-0">
        <div class="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">Mission 2027 · ${mode ? mode.label : phase.label}</div>
        <h1 class="text-3xl sm:text-5xl font-bold text-white mt-2 leading-tight">Forge ton<br class="sm:hidden"> Hybrid Athlete.</h1>
        <p class="text-sm sm:text-base text-white/85 mt-3 max-w-xl italic">« ${dailyQuote()} »</p>
      </div>
      <div class="rounded-2xl bg-black/25 backdrop-blur px-4 py-3 w-full lg:w-64 shrink-0">
        <div class="flex justify-between text-xs text-white"><span class="font-semibold">${xp.rank}</span><span class="text-white/70">${xp.xp} XP</span></div>
        <div class="h-2 rounded-full bg-white/20 mt-2 overflow-hidden"><div class="h-full bg-white" style="width:${xpPct}%"></div></div>
        <div class="text-[10px] text-white/70 mt-1">${xp.next ? `${xp.next[0] - xp.xp} XP → ${xp.next[1]}` : 'Rang maximal'}</div>
      </div>
    </section>
    ${periodBanner(today)}
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
      <div class="lg:col-span-5 surface rounded-3xl p-5 sm:p-6 space-y-4">
        <div class="flex items-center justify-between"><h2 class="font-semibold text-theme-primary">Mission du jour</h2><span class="text-[11px] text-theme-muted">Z2 : ${MISSION.hr.z2}${today < '2027-02-01' ? ` · ${MISSION.hr.z2note}` : ''}</span></div>
        ${status.rest ? `<p class="text-sm text-theme-secondary">${mode ? mode.sport : 'Jour de repos. Mobilité 10 min, sommeil et protéines.'}</p>`
          : status.items.map((i) => `<div class="surface-subtle rounded-2xl p-4 flex items-center justify-between gap-3">
              <div class="min-w-0"><div class="text-sm font-semibold text-theme-primary">${esc(i.label)}</div><div class="text-xs text-theme-muted">${i.when}</div></div>
              ${i.done ? '<span class="shrink-0 text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 font-semibold">Fait</span>'
                : i.status === 'skipped' || i.status === 'moved' ? `<span class="shrink-0 text-xs text-theme-muted">${i.status === 'moved' ? 'Déplacé' : 'Sauté'}</span>`
                : `<button type="button" onclick="${i.id ? `openQuickDone('${i.id}')` : `openDailyForDate('${today}')`}" class="shrink-0 text-xs px-4 min-h-[44px] rounded-full btn-primary font-semibold">Valider</button>`}
            </div>${!i.done && i.id && window.quickEditing === i.id ? quickDoneForm(i) : ''}`).join('')}
        <button type="button" onclick="navigate('home')" class="w-full min-h-[44px] flex items-center justify-between gap-2 text-left text-sm text-theme-secondary"><span>Avec Tariq : Asr à l’heure, puis ${targets.quranDaily} min de Coran</span><span aria-hidden="true">›</span></button>
        <div class="flex justify-between pt-2">${week}</div>
      </div>
      <div class="lg:col-span-7 surface rounded-3xl p-5 sm:p-6">
        <div class="flex flex-wrap justify-between items-center gap-2 mb-3"><h2 class="font-semibold text-theme-primary">Trajectoire vs plan</h2><span class="text-xs text-theme-muted">93 kg fin juin · 89–90 kg début septembre</span></div>
        <div class="h-56 sm:h-64"><canvas id="mission-chart"></canvas></div>
      </div>
    </div>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <div class="surface rounded-2xl p-4 sm:p-5"><div class="text-xs text-theme-muted">Dernière pesée${lw ? ` · ${dayLabel(lw.date)}` : ''}</div><div class="text-2xl sm:text-3xl font-bold text-theme-primary mt-1">${lw ? lw.weight.toFixed(1) : '—'}<span class="text-sm text-theme-muted font-medium"> kg</span></div><div class="text-xs mt-1 ${gap != null && gap <= 0 ? 'text-emerald-500' : weighPaused(today) ? 'text-theme-muted' : 'text-amber-500'}">${!lw ? 'Aucune pesée' : `${gap <= 0 ? `En avance de ${Math.abs(gap).toFixed(1)} kg` : `${gap.toFixed(1)} kg derrière le plan`}${pw ? ` · ${(lw.weight - pw.weight > 0 ? '+' : '') + (lw.weight - pw.weight).toFixed(1)} kg` : ''}`}</div></div>
      <div class="surface rounded-2xl p-4 sm:p-5"><div class="text-xs text-theme-muted">Cible du jour</div><div class="text-2xl sm:text-3xl font-bold text-theme-primary mt-1">${target.toFixed(1)}<span class="text-sm text-theme-muted font-medium"> kg</span></div><div class="text-xs text-theme-secondary mt-1">${pctGoal}% vers 89–90 kg</div></div>
      <div class="surface rounded-2xl p-4 sm:p-5"><div class="text-xs text-theme-muted">Série de suivi</div><div class="text-2xl sm:text-3xl font-bold text-theme-primary mt-1">${streak}<span class="text-sm text-theme-muted font-medium"> j</span></div><div class="text-xs text-theme-secondary mt-1">Journées saisies d’affilée</div></div>
      <button type="button" onclick="openDailyForDate('${today}')" class="surface rounded-2xl p-4 sm:p-5 text-left"><div class="text-xs text-theme-muted">Sommeil</div><div class="text-2xl sm:text-3xl font-bold text-theme-primary mt-1">${ci.sleep_min ? fmtSleep(ci.sleep_min) : '—'}</div><div class="text-xs text-theme-secondary mt-1">${ci.sleep_score != null ? `Score Circular ${ci.sleep_score}/100` : 'À saisir dans Quotidien'}</div></button>
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
      <div class="lg:col-span-5 space-y-5 sm:space-y-6">
        <div class="surface rounded-3xl p-5 sm:p-6 space-y-2">
          <h2 class="font-semibold text-theme-primary">Signaux du coach</h2>
          ${checkinsAvailable ? '' : `<p class="text-xs text-amber-500">Données sommeil indisponibles : ${checkinsError || 'table checkins'}.</p>`}
          ${alerts.length ? alerts.map((a) => `<div class="text-sm text-amber-500 flex gap-2"><span aria-hidden="true">⚠</span><span>${a}</span></div>`).join('')
            : `<p class="text-sm text-emerald-500">Aucun signal d’alerte. ${mode ? 'Suis les consignes du mode.' : 'Exécute le plan.'}</p>`}
        </div>
        <div class="surface rounded-3xl p-5 sm:p-6">
          <h2 class="font-semibold text-theme-primary mb-3">Compte à rebours</h2>
          <div class="grid grid-cols-2 gap-2 sm:gap-3">
            ${MISSION.events.map((ev) => `<div class="surface-subtle rounded-2xl p-3 text-center"><div class="text-xl sm:text-2xl font-bold text-theme-primary">${Math.max(0, mDays(today, ev.date))}</div><div class="text-[10px] text-theme-muted">jours</div><div class="text-[11px] sm:text-xs text-theme-secondary mt-1 leading-snug">${ev.label}</div></div>`).join('')}
          </div>
        </div>
      </div>
      <div class="lg:col-span-7 surface rounded-3xl p-5 sm:p-6">
        <h2 class="font-semibold text-theme-primary mb-3">Badges</h2>
        <div class="flex flex-wrap gap-2">
          ${badges.map((b) => `<span class="text-xs px-3 py-1.5 rounded-full ${b.ok ? 'bg-emerald-500/15 text-emerald-500 font-semibold' : 'surface-subtle text-theme-muted'}">${b.ok ? '🏅 ' : ''}${b.label}</span>`).join('')}
        </div>
      </div>
    </div>
  </div>`;
  drawMissionChart();
}

function drawMissionChart() {
  const ctx = document.getElementById('mission-chart');
  if (!ctx) return;
  const labels = [], plan = [], actual = [];
  for (let d = mDate(MISSION.start); mIso(d) <= MISSION.path[MISSION.path.length - 1][0]; d = new Date(d.getTime() + 86400000)) {
    const ds = mIso(d);
    labels.push(ds.slice(8, 10) + '/' + ds.slice(5, 7));
    plan.push(+plannedWeight(ds).toFixed(2));
    const b = bodyComp.find((x) => x.date === ds);
    actual.push(b && b.weight > 0 ? b.weight : null);
  }
  const muted = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#8a8f98';
  window.activeChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Plan', data: plan, borderColor: muted, borderDash: [6, 6], pointRadius: 0, borderWidth: 1.5 },
        { label: 'Pesées', data: actual, borderColor: '#ff5b23', backgroundColor: '#ff5b23', pointRadius: 4, borderWidth: 2.5, spanGaps: true, tension: 0.25 },
      ],
    },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: muted, boxWidth: 10 } } },
      scales: {
        x: { ticks: { color: muted, maxTicksLimit: 6, maxRotation: 0 }, grid: { display: false } },
        y: { ticks: { color: muted }, suggestedMin: 87, suggestedMax: 107 },
      },
    },
  });
}

// ---------- Intégration dans app.js ----------
NAV_ITEMS.unshift({ id: 'mission', label: 'Mission', icon: 'rocket' });
currentView = 'mission';

const _renderViewBase = renderView;
renderView = function () {
  if (currentUser && currentView === 'mission') {
    if (window.activeChart) { window.activeChart.destroy(); window.activeChart = null; }
    renderMission(document.getElementById('app-content'));
    return;
  }
  _renderViewBase();
};
const _renderNavBase = renderNav;
renderNav = function () {
  _renderNavBase();
  const mobileNav = document.getElementById('mobile-nav');
  if (mobileNav && !mobileNav.querySelector('[data-mission]')) {
    mobileNav.insertAdjacentHTML('afterbegin', `
      <button type="button" data-mission onclick="navigate('mission')" class="flex flex-col items-center gap-1 px-1.5 py-1 rounded-xl transition ${currentView === 'mission' ? 'text-emerald-500 font-medium' : 'text-theme-muted'}">
        <i data-lucide="rocket" class="w-5 h-5"></i><span class="text-[10px]">Mission</span>
      </button>`);
  }
};
const _syncBase = syncFromSupabase;
syncFromSupabase = async function () {
  await loadCheckins();
  await _syncBase();
};
