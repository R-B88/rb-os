// =====================================================
// FORGE — Module MISSION 2027 (Hybrid Athlete)
// À charger APRES app.js : <script src="./mission.js"></script>
// =====================================================
const MISSION = {
  start: '2026-12-28',
  startKg: 105.9,
  path: [
    ['2026-12-28', 105.9], ['2027-01-06', 104.5], ['2027-01-16', 104.5],
    ['2027-02-07', 100.5], ['2027-03-10', 99.2], ['2027-06-05', 91.0], ['2027-06-30', 89.0],
  ],  
  events: [
    { label: 'Semi Valencia — sub 2h00', date: '2027-10-24' },
    { label: '10 km — sub 53 (bonus)', date: '2027-06-05' },
    { label: 'Objectif 89 kg', date: '2027-06-30' },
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
      const [d0, w0] = p[i - 1];
      const [d1, w1] = p[i];
      return w0 + (w1 - w0) * (mDays(d0, ds) / Math.max(1, mDays(d0, d1)));
    }
  }
  return p[p.length - 1][1];
}

function weightMA7(ds) {
  const from = mIso(new Date(mDate(ds).getTime() - 6 * 86400000));
  const pts = bodyComp.filter((b) => b.date >= from && b.date <= ds && b.weight > 0);
  if (!pts.length) return null;
  return pts.reduce((s, b) => s + b.weight, 0) / pts.length;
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

function proteinOk(ds) {
  const l = dailyLogs[ds];
  return Boolean(l && l.protein >= 160);
}

function computeXP() {
  let xp = 0;
  const today = todayISO();
  for (let d = mDate(MISSION.start); mIso(d) <= today; d = new Date(d.getTime() + 86400000)) {
    const ds = mIso(d);
    const info = getDayScore(ds);
    if (info.logged) xp += 10;
    if (info.kcalOk) xp += 15;
    if (proteinOk(ds)) xp += 10;
    xp += workouts.filter((w) => w.date === ds).length * 25;
    if (bodyComp.some((b) => b.date === ds)) xp += 10;
    if (checkins[ds]) xp += 5;
  }
  let rank = MISSION.ranks[0];
  let next = null;
  MISSION.ranks.forEach((r, i) => {
    if (xp >= r[0]) { rank = r; next = MISSION.ranks[i + 1] || null; }
  });
  return { xp, rank: rank[1], floor: rank[0], next };
}

function computeStreak() {
  let streak = 0;
  let d = new Date();
  if (!dailyLogs[mIso(d)]) d = new Date(d.getTime() - 86400000);
  while (dailyLogs[mIso(d)] && mIso(d) >= MISSION.start) {
    streak++;
    d = new Date(d.getTime() - 86400000);
  }
  return streak;
}

function computeBadges(streak) {
  const since = bodyComp.filter((b) => b.date >= MISSION.start && b.weight > 0);
  const minW = since.length ? Math.min(...since.map((b) => b.weight)) : MISSION.startKg;
  const renfo = workouts.filter((w) => w.date >= MISSION.start && w.type === 'Renfo').length;
  const runs = workouts.filter((w) => w.date >= MISSION.start && w.type === 'Course').length;
  const goodNights = Object.values(checkins).filter((c) => c.sleep_score >= 80).length;
  return [
    { label: 'Sous 104 kg', ok: minW < 104 }, { label: 'Sous 100 kg', ok: minW < 100 },
    { label: 'Sous 95 kg', ok: minW < 95 }, { label: '89 kg', ok: minW <= 89 },
    { label: 'Série 7 jours', ok: streak >= 7 }, { label: 'Série 30 jours', ok: streak >= 30 },
    { label: '10 séances muscu', ok: renfo >= 10 }, { label: '25 séances muscu', ok: renfo >= 25 },
    { label: '30 sorties course', ok: runs >= 30 }, { label: '10 nuits ≥ 80', ok: goodNights >= 10 },
  ];
}

function coachAlerts() {
  const alerts = [];
  const today = todayISO();
  const keys = Object.keys(checkins).sort().slice(-3);
  const last = checkins[keys[keys.length - 1]];
  if (keys.length === 3 && keys.every((k) => checkins[k].rhr >= 61)) alerts.push('FC repos > 61 bpm depuis 3 jours → semaine allégée.');
  if (last && last.itb_pain > 3) alerts.push('Douleur ITB > 3/10 → vélo/elliptique 48 h, pas de course.');
  if (last && last.sleep_min && last.sleep_min < 390) alerts.push(`Sommeil ${fmtSleep(last.sleep_min)} (< 6h30) → pas de séance qualité aujourd’hui.`);
  if (last && last.sleep_score != null && last.sleep_score < 60) alerts.push(`Score de sommeil Circular ${last.sleep_score}/100 → séance facile ou repos actif.`);
  let lowProt = 0;
  for (let i = 1; i <= 7; i++) {
    const ds = mIso(new Date(mDate(today).getTime() - i * 86400000));
    if (dailyLogs[ds] && !proteinOk(ds)) lowProt++;
  }
  if (lowProt >= 3) alerts.push(`Protéines < 160 g sur ${lowProt} des 7 derniers jours.`);
  const ma = weightMA7(today);
  const ma7ago = weightMA7(mIso(new Date(mDate(today).getTime() - 7 * 86400000)));
  if (ma && ma7ago && ma7ago - ma > 1 && missionPhase(today).id !== 'travel') alerts.push('Perte > 1 kg/semaine → envisager +150 kcal si fatigue.');
  return alerts;
}

// ---------- Data ----------
async function loadCheckins() {
  if (!currentUser) return;
  const { data, error } = await sb.from('checkins')
    .select('check_date, rhr, sleep_min, sleep_score, itb_pain, notes').order('check_date');
  if (error) { checkinsAvailable = false; checkinsError = error.message; return; }
  checkinsAvailable = true;
  checkinsError = '';
  checkins = {};
  (data || []).forEach((r) => { checkins[r.check_date] = r; });
}

async function saveCheckin(e) {
  e.preventDefault();
  if (!currentUser) return;
  const v = (id) => { const x = document.getElementById(id).value; return x === '' ? null : Number(x); };
  const { error } = await sb.from('checkins').upsert({
    user_id: currentUser.id,
    check_date: todayISO(),
    rhr: v('c-rhr'),
    sleep_min: v('c-sleep'),
    sleep_score: v('c-score'),
    itb_pain: v('c-pain'),
    notes: document.getElementById('c-notes').value.trim() || null,
  }, { onConflict: 'user_id,check_date' });
  if (error) { showToast(`Erreur : ${error.message}`); return; }
  showToast('Check-in enregistré');
  await loadCheckins();
  renderView();
  lucide.createIcons();
}

// ---------- View ----------
const inputCls = 'w-full mt-1 px-3 py-2.5 rounded-xl surface-subtle text-sm text-theme-primary';

function renderMission(container) {
  const today = todayISO();
  const phase = missionPhase(today);
  const status = dayStatus(today);
  const xp = computeXP();
  const streak = computeStreak();
  const badges = computeBadges(streak);
  const alerts = coachAlerts();
  const ma = weightMA7(today);
  const target = plannedWeight(today);
  const gap = ma != null ? ma - target : null;
  const lost = ma != null ? MISSION.startKg - ma : 0;
  const pctGoal = Math.max(0, Math.min(100, Math.round((lost / (MISSION.startKg - 89)) * 100)));
  const xpPct = xp.next ? Math.round(((xp.xp - xp.floor) / (xp.next[0] - xp.floor)) * 100) : 100;
  const ci = checkins[today] || {};

  let week = '';
  const monday = new Date(mDate(today).getTime() - ((mDate(today).getDay() + 6) % 7) * 86400000);
  for (let i = 0; i < 7; i++) {
    const ds = mIso(new Date(monday.getTime() + i * 86400000));
    const st = dayStatus(ds);
    const past = ds < today;
    const color = st.rest ? 'bg-black/5 dark:bg-white/10 text-theme-muted'
      : st.complete ? 'btn-primary'
      : past ? 'bg-rose-500/15 text-rose-400' : 'surface-subtle text-theme-secondary';
    week += `<div class="flex flex-col items-center gap-1"><span class="text-[10px] text-theme-muted">${['L', 'M', 'M', 'J', 'V', 'S', 'D'][i]}</span>
      <div class="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-xs font-semibold ${color} ${ds === today ? 'ring-2 ring-emerald-500' : ''}">${st.rest ? '·' : st.complete ? '✓' : st.items.length}</div></div>`;
  }

  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <section class="hero rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
      <div class="min-w-0">
        <div class="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">Mission 2027 · ${phase.label}</div>
        <h1 class="text-3xl sm:text-5xl font-bold text-white mt-2 leading-tight">Forge ton<br class="sm:hidden"> Hybrid Athlete.</h1>
        <p class="text-sm sm:text-base text-white/85 mt-3 max-w-xl italic">« ${dailyQuote()} »</p>
      </div>
      <div class="rounded-2xl bg-black/25 backdrop-blur px-4 py-3 w-full lg:w-64 shrink-0">
        <div class="flex justify-between text-xs text-white"><span class="font-semibold">${xp.rank}</span><span class="text-white/70">${xp.xp} XP</span></div>
        <div class="h-2 rounded-full bg-white/20 mt-2 overflow-hidden"><div class="h-full bg-white" style="width:${xpPct}%"></div></div>
        <div class="text-[10px] text-white/70 mt-1">${xp.next ? `${xp.next[0] - xp.xp} XP → ${xp.next[1]}` : 'Rang maximal'}</div>
      </div>
    </section>

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <div class="surface rounded-2xl p-4 sm:p-5"><div class="text-xs text-theme-muted">Poids moyen 7 j</div><div class="text-2xl sm:text-3xl font-bold text-theme-primary mt-1">${ma != null ? ma.toFixed(1) : '—'}<span class="text-sm text-theme-muted font-medium"> kg</span></div><div class="text-xs mt-1 ${gap != null && gap <= 0 ? 'text-emerald-500' : 'text-amber-500'}">${gap == null ? 'Pèse-toi ce matin' : gap <= 0 ? `En avance de ${Math.abs(gap).toFixed(1)} kg` : `${gap.toFixed(1)} kg derrière le plan`}</div></div>
      <div class="surface rounded-2xl p-4 sm:p-5"><div class="text-xs text-theme-muted">Cible du jour</div><div class="text-2xl sm:text-3xl font-bold text-theme-primary mt-1">${target.toFixed(1)}<span class="text-sm text-theme-muted font-medium"> kg</span></div><div class="text-xs text-theme-secondary mt-1">${pctGoal}% vers 89 kg</div></div>
      <div class="surface rounded-2xl p-4 sm:p-5"><div class="text-xs text-theme-muted">Série de suivi</div><div class="text-2xl sm:text-3xl font-bold text-theme-primary mt-1">${streak}<span class="text-sm text-theme-muted font-medium"> j</span></div><div class="text-xs text-theme-secondary mt-1">Ne casse pas la chaîne</div></div>
      <div class="surface rounded-2xl p-4 sm:p-5"><div class="text-xs text-theme-muted">Sommeil</div><div class="text-2xl sm:text-3xl font-bold text-theme-primary mt-1">${ci.sleep_min ? fmtSleep(ci.sleep_min) : '—'}</div><div class="text-xs text-theme-secondary mt-1">${ci.sleep_score != null ? `Score Circular ${ci.sleep_score}/100` : 'Check-in à faire'}</div></div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
      <div class="lg:col-span-5 surface rounded-3xl p-5 sm:p-6 space-y-4">
        <div class="flex items-center justify-between"><h2 class="font-semibold text-theme-primary">Mission du jour</h2><span class="text-[11px] text-theme-muted">Z2 : ${MISSION.hr.z2}</span></div>
        ${status.rest ? '<p class="text-sm text-theme-secondary">Jour de repos. Mobilité 10 min, sommeil et protéines.</p>'
          : status.items.map((i) => `<div class="surface-subtle rounded-2xl p-4 flex items-center justify-between gap-3">
              <div class="min-w-0"><div class="text-sm font-semibold text-theme-primary">${i.label}</div><div class="text-xs text-theme-muted">${i.when}</div></div>
              ${i.done ? '<span class="shrink-0 text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 font-semibold">Fait</span>'
                : `<button type="button" onclick="navigate('sport')" class="shrink-0 text-xs px-3.5 py-2 rounded-full btn-primary font-semibold">Valider</button>`}
            </div>`).join('')}
        <div class="flex justify-between pt-2">${week}</div>
      </div>
      <div class="lg:col-span-7 surface rounded-3xl p-5 sm:p-6">
        <div class="flex flex-wrap justify-between items-center gap-2 mb-3"><h2 class="font-semibold text-theme-primary">Trajectoire vs plan</h2><span class="text-xs text-theme-muted">105,9 → 89 kg · 30/06</span></div>
        <div class="h-56 sm:h-64"><canvas id="mission-chart"></canvas></div>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
      <form onsubmit="saveCheckin(event)" class="lg:col-span-5 surface rounded-3xl p-5 sm:p-6 space-y-3">
        <h2 class="font-semibold text-theme-primary">Check-in matinal <span class="text-xs text-theme-muted font-normal">· 20 s</span></h2>
        ${checkinsAvailable ? '' : `<p class="text-xs text-amber-500">Check-in indisponible : ${checkinsError || 'table checkins'}.</p>`}
        <div class="grid grid-cols-2 gap-3">
          <div><label for="c-rhr" class="text-xs text-theme-secondary">FC repos (bpm)</label><input id="c-rhr" type="number" inputmode="numeric" min="35" max="110" value="${ci.rhr ?? ''}" class="${inputCls}"/></div>
          <div><label for="c-pain" class="text-xs text-theme-secondary">Gêne ITB /10</label><input id="c-pain" type="number" inputmode="numeric" min="0" max="10" value="${ci.itb_pain ?? 0}" class="${inputCls}"/></div>
          <div><label for="c-sleep" class="text-xs text-theme-secondary">Sommeil (minutes)</label><input id="c-sleep" type="number" inputmode="numeric" step="1" min="0" max="960" placeholder="ex. 405" value="${ci.sleep_min ?? ''}" oninput="document.getElementById('c-sleep-h').textContent = this.value ? '= ' + fmtSleep(+this.value) : ''" class="${inputCls}"/><div id="c-sleep-h" class="text-[11px] text-theme-muted mt-1 min-h-[1rem]">${ci.sleep_min ? '= ' + fmtSleep(ci.sleep_min) : ''}</div></div>
          <div><label for="c-score" class="text-xs text-theme-secondary">Score sommeil Circular</label><input id="c-score" type="number" inputmode="numeric" min="0" max="100" placeholder="0–100" value="${ci.sleep_score ?? ''}" class="${inputCls}"/></div>
        </div>
        <input id="c-notes" aria-label="Note libre" placeholder="Note libre (énergie, contexte…)" value="${ci.notes ?? ''}" class="w-full px-3 py-2.5 rounded-xl surface-subtle text-sm text-theme-primary"/>
        <button type="submit" class="w-full py-3 rounded-full btn-primary text-sm font-semibold">Enregistrer</button>
      </form>

      <div class="lg:col-span-7 space-y-5 sm:space-y-6">
        <div class="surface rounded-3xl p-5 sm:p-6 space-y-2">
          <h2 class="font-semibold text-theme-primary">Signaux du coach</h2>
          ${alerts.length ? alerts.map((a) => `<div class="text-sm text-amber-500 flex gap-2"><span aria-hidden="true">⚠</span><span>${a}</span></div>`).join('')
            : '<p class="text-sm text-emerald-500">Aucun signal d’alerte. Exécute le plan.</p>'}
        </div>
        <div class="surface rounded-3xl p-5 sm:p-6">
          <h2 class="font-semibold text-theme-primary mb-3">Compte à rebours</h2>
          <div class="grid grid-cols-3 gap-2 sm:gap-3">
            ${MISSION.events.map((ev) => `<div class="surface-subtle rounded-2xl p-3 text-center"><div class="text-xl sm:text-2xl font-bold text-theme-primary">${Math.max(0, mDays(today, ev.date))}</div><div class="text-[10px] text-theme-muted">jours</div><div class="text-[11px] sm:text-xs text-theme-secondary mt-1 leading-snug">${ev.label}</div></div>`).join('')}
          </div>
        </div>
        <div class="surface rounded-3xl p-5 sm:p-6">
          <h2 class="font-semibold text-theme-primary mb-3">Badges</h2>
          <div class="flex flex-wrap gap-2">
            ${badges.map((b) => `<span class="text-xs px-3 py-1.5 rounded-full ${b.ok ? 'bg-emerald-500/15 text-emerald-500 font-semibold' : 'surface-subtle text-theme-muted'}">${b.ok ? '🏅 ' : ''}${b.label}</span>`).join('')}
          </div>
        </div>
      </div>
    </div>
  </div>`;

  drawMissionChart();
}

function drawMissionChart() {
  const ctx = document.getElementById('mission-chart');
  if (!ctx) return;
  const labels = [], plan = [], actual = [], ma = [];
  for (let d = mDate(MISSION.start); mIso(d) <= '2027-06-30'; d = new Date(d.getTime() + 86400000)) {
    const ds = mIso(d);
    labels.push(ds.slice(8, 10) + '/' + ds.slice(5, 7));
    plan.push(+plannedWeight(ds).toFixed(2));
    const b = bodyComp.find((x) => x.date === ds);
    actual.push(b && b.weight > 0 ? b.weight : null);
    const m = ds <= todayISO() ? weightMA7(ds) : null;
    ma.push(m != null ? +m.toFixed(2) : null);
  }
  const muted = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#8a8f98';
  window.activeChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Plan', data: plan, borderColor: muted, borderDash: [6, 6], pointRadius: 0, borderWidth: 1.5 },
        { label: 'Moyenne 7 j', data: ma, borderColor: '#ff5b23', pointRadius: 0, borderWidth: 3, spanGaps: true, tension: 0.3 },
        { label: 'Pesées', data: actual, borderColor: 'transparent', backgroundColor: '#8b5cf6', pointRadius: 3, showLine: false },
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
      <button type="button" data-mission onclick="navigate('mission')" class="flex flex-col items-center gap-1 px-3 py-1 rounded-xl transition ${currentView === 'mission' ? 'text-emerald-500 font-medium' : 'text-theme-muted'}">
        <i data-lucide="rocket" class="w-5 h-5"></i><span class="text-[10px]">Mission</span>
      </button>`);
  }
};

const _syncBase = syncFromSupabase;
syncFromSupabase = async function () {
  await loadCheckins();
  await _syncBase();
};
