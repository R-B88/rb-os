// =====================================================
// FORGE — Module PLAN v15
// Plan sportif stocké dans Supabase (table planned_sessions).
// À charger APRÈS app.js et mission.js : <script src="./plan.js?v=8"></script>
// Remplace sessionPlan() / dayStatus() de mission.js (PLAN_OVERRIDES et semaine type ne sont plus utilisés).
// Règle : une semaine sans séance saisie reste vide (pas de plan par défaut).
// =====================================================
let plannedSessions = [];
let plannedAvailable = true;
let plannedError = '';
let planWeek = null;      // lundi de la semaine affichée dans Sport
let planEditId = null;    // séance prévue en cours de modification
let planFormOpen = false;
const PLAN_DB_TO_TYPE = { run: 'Course', strength: 'Renfo', other: 'Mobilité' };
const PLAN_TYPE_TO_DB = { Course: 'run', Renfo: 'strength', 'Mobilité': 'other' };
const PLAN_SLOTS = { matin: 'Matin', midi: 'Midi', soir: 'Soir', libre: 'Libre' };
const PLAN_SLOT_ORDER = { matin: 0, midi: 1, soir: 2, libre: 3 };
const PLAN_STATUS = { planned: 'À faire', done: 'Fait', skipped: 'Sauté', moved: 'Déplacé' };

// ---------- Données ----------
function planTargets(p) {
  return [p.duration ? fmtMin(p.duration) : '', p.km ? `${p.km} km` : '', p.zone || ''].filter(Boolean).join(' · ');
}
async function loadPlannedSessions() {
  if (!currentUser) { plannedSessions = []; return; }
  const { data, error } = await sb.from('planned_sessions')
    .select('id, plan_date, slot, sport_type, title, details, target_duration_min, target_distance_km, target_zone, status, source, coach_note, workout_session_id')
    .order('plan_date', { ascending: true });
  if (error) { plannedAvailable = false; plannedError = error.message; plannedSessions = []; return; }
  plannedAvailable = true; plannedError = '';
  plannedSessions = (data || []).map((r) => {
    const type = PLAN_DB_TO_TYPE[r.sport_type] || 'Mobilité';
    const p = {
      id: r.id, date: r.plan_date, slot: r.slot || 'libre', when: PLAN_SLOTS[r.slot] || 'Libre', type,
      title: r.title || sportLabel(type), details: r.details || '',
      duration: r.target_duration_min != null ? Number(r.target_duration_min) : null,
      km: r.target_distance_km != null ? Number(r.target_distance_km) : null,
      zone: r.target_zone || '', status: r.status || 'planned', source: r.source || 'manual', note: r.coach_note || '', workoutId: r.workout_session_id || null,
    };
    const t = planTargets(p);
    p.label = t && !p.title.includes(t) ? `${p.title} · ${t}` : p.title;
    return p;
  }).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (PLAN_SLOT_ORDER[a.slot] ?? 9) - (PLAN_SLOT_ORDER[b.slot] ?? 9)));
}
function weekHasPlan(ds) { const ws = weekStart(ds); return plannedSessions.some((p) => weekStart(p.date) === ws); }

// ---------- Remplacement du plan codé en dur (mission.js) ----------
window.sessionPlan = function (ds) { return plannedSessions.filter((p) => p.date === ds); };
// Rapprochement automatique : une séance réalisée du même type le même jour valide une séance prévue.
// Le lien enregistré en base (workout_session_id) passe avant ce rapprochement. `workout` = la séance réalisée correspondante.
window.dayStatus = function (ds) {
  const items = sessionPlan(ds).map((p) => ({ ...p, done: false, workout: null }));
  const linked = new Set(plannedSessions.map((p) => p.workoutId).filter(Boolean));
  const pool = workouts.filter((w) => w.date === ds && !linked.has(w.id));
  const take = (type) => { const k = pool.findIndex((w) => w.type === type); return k >= 0 ? pool.splice(k, 1)[0] : null; };
  items.forEach((i) => { if (i.status === 'done') { i.done = true; i.workout = i.workoutId ? workouts.find((w) => w.id === i.workoutId) || null : take(i.type); } });
  items.forEach((i) => { if (!i.done && i.status === 'planned') { i.workout = take(i.type); i.done = Boolean(i.workout); } });
  const active = items.filter((i) => i.status !== 'moved');
  return { items, rest: items.length === 0, planned: weekHasPlan(ds), complete: active.every((i) => i.done) };
};

// ---------- Actions ----------
async function setPlanStatus(id, status) {
  if (!currentUser || !PLAN_STATUS[status]) return;
  const { error } = await sb.from('planned_sessions').update(status === 'done' ? { status } : { status, workout_session_id: null }).eq('id', id);
  if (error) { showToast(`Erreur plan : ${error.message}`); return; }
  showToast(`Statut : ${PLAN_STATUS[status]}`); await loadPlannedSessions(); refresh();
}
// Relie une séance réalisée à la séance prévue. Un échec ici ne perd rien : la séance réalisée est déjà enregistrée.
async function markPlanDone(planId, workoutId) {
  const { error } = await sb.from('planned_sessions').update({ status: 'done', workout_session_id: workoutId }).eq('id', planId);
  if (error) showToast(`Séance enregistrée, mais plan non relié : ${esc(error.message)}`);
  return !error;
}
async function linkWorkoutToPlan(ds, dbType, workoutId) {
  const item = dayStatus(ds).items.find((i) => !i.done && i.status === 'planned' && PLAN_TYPE_TO_DB[i.type] === dbType);
  if (item) await markPlanDone(item.id, workoutId);
}
async function unlinkWorkoutFromPlan(workoutId) {
  const p = plannedSessions.find((x) => x.workoutId === workoutId);
  if (p) await sb.from('planned_sessions').update({ status: 'planned', workout_session_id: null }).eq('id', p.id);
}
// Annule « Fait » : supprime la séance réalisée correspondante, s'il y en a une, et remet la séance prévue à faire
async function undoPlanDone(id) {
  const p = plannedSessions.find((x) => x.id === id); if (!currentUser || !p) return;
  const w = dayStatus(p.date).items.find((i) => i.id === id)?.workout;
  if (w) {
    if (!confirm('Supprimer la séance enregistrée et la remettre à faire ?')) return;
    const { error } = await sb.from('workout_sessions').delete().eq('id', w.id);
    if (error) { showToast(`Erreur : ${esc(error.message)}`); return; }
  }
  const { error } = await sb.from('planned_sessions').update({ status: 'planned', workout_session_id: null }).eq('id', id);
  showToast(error ? `Erreur plan : ${esc(error.message)}` : 'Séance remise à faire'); await syncFromSupabase();
}
async function deletePlanned(id) {
  if (!currentUser || !confirm('Retirer cette séance du plan ?')) return;
  const { error } = await sb.from('planned_sessions').delete().eq('id', id);
  if (error) { showToast(`Erreur plan : ${error.message}`); return; }
  if (planEditId === id) planEditId = null;
  showToast('Séance retirée du plan'); await loadPlannedSessions(); refresh();
}
async function clearPlanWeek() {
  if (!currentUser || !planWeek) return;
  if (!confirm(`Vider tout le plan de la semaine du ${formatShortDateFR(planWeek)} ?`)) return;
  const { error } = await sb.from('planned_sessions').delete().gte('plan_date', planWeek).lte('plan_date', fAdd(planWeek, 6));
  if (error) { showToast(`Erreur plan : ${error.message}`); return; }
  showToast('Semaine vidée'); await loadPlannedSessions(); refresh();
}
function shiftPlanWeek(n) { planWeek = fAdd(planWeek || weekStart(todayISO()), 7 * n); planEditId = null; refresh(); }
function editPlanned(id) { planEditId = id; planFormOpen = true; refresh(); document.getElementById('plan-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function cancelPlanEdit() { planEditId = null; planFormOpen = false; refresh(); }
async function savePlanForm(e) {
  e.preventDefault(); if (!currentUser) return;
  const g = (id) => document.getElementById(id);
  const date = g('pf-date').value;
  if (!date) { showToast('Date requise'); return; }
  const type = g('pf-type').value;
  const dur = readNum('pf-duration', true), km = readNum('pf-km');
  const row = {
    plan_date: date, slot: PLAN_SLOTS[g('pf-slot').value] ? g('pf-slot').value : 'libre',
    sport_type: PLAN_TYPE_TO_DB[type] || 'other',
    title: g('pf-title').value.trim() || sportLabel(type),
    details: g('pf-details').value.trim() || null,
    target_duration_min: dur != null ? Math.min(600, Math.max(0, dur)) : null,
    target_distance_km: km != null ? Math.min(100, Math.max(0, km)) : null,
    target_zone: g('pf-zone').value.trim() || null,
  };
  const res = planEditId
    ? await sb.from('planned_sessions').update(row).eq('id', planEditId)
    : await sb.from('planned_sessions').insert({ user_id: currentUser.id, source: 'manual', ...row });
  if (res.error) { showToast(`Erreur plan : ${res.error.message}`); return; }
  showToast(planEditId ? 'Séance prévue modifiée' : 'Séance ajoutée au plan');
  planEditId = null; planFormOpen = false; planWeek = weekStart(date);
  await loadPlannedSessions(); refresh();
}

// ---------- Rendu commun ----------
function planStatusChip(i, ds) {
  const today = todayISO();
  const [cls, txt] = i.done ? ['bg-emerald-500/15 text-emerald-500', '✓ Fait']
    : i.status === 'skipped' ? ['bg-rose-500/15 text-rose-400', 'Sauté']
    : i.status === 'moved' ? ['surface-subtle text-theme-muted', 'Déplacé']
    : ds < today && isNeutralDay(ds) ? ['surface-subtle text-theme-secondary', 'Non faite']
    : ds < today ? ['bg-rose-500/15 text-rose-400', 'Manqué'] : ['surface-subtle text-theme-secondary', 'À faire'];
  return `<span class="text-[11px] px-2 py-0.5 rounded-full font-semibold shrink-0 ${cls}">${txt}</span>`;
}
// Contenu d'une séance : une ligne qui commence par « - » est une étape. À partir de deux étapes, elles s'affichent en puces.
function detailsHtml(text) {
  const isStep = (l) => /^\s*[-•]\s+/.test(l);
  const lines = String(text || '').replace(/(\d) à (?=\d)/g, '$1\u00a0à\u00a0').replace(/ :/g, '\u00a0:').split(/\r?\n/).filter((l) => l.trim());
  if (lines.filter(isStep).length < 2) return `<div class="text-xs text-theme-secondary whitespace-pre-line">${esc(text)}</div>`;
  let html = '', open = false;
  lines.forEach((l) => {
    const step = isStep(l);
    if (step !== open) { html += step ? '<ul class="list-disc pl-5 space-y-1 text-sm text-theme-primary">' : '</ul>'; open = step; }
    html += step ? `<li>${esc(l.replace(/^\s*[-•]\s+/, ''))}</li>` : `<p class="text-xs text-theme-secondary">${esc(l.trim())}</p>`;
  });
  return `<div class="space-y-1.5 py-1">${html}${open ? '</ul>' : ''}</div>`;
}
function workoutMeta(w) {
  return [w.duration ? fmtMin(w.duration) : '', w.km ? `${w.km} km` : '', w.type === 'Course' && w.duration && w.km ? paceStr(w.duration, w.km) + '/km' : '', `ressenti ${w.feeling}/5`].filter(Boolean).join(' · ');
}
// Actions selon l'état : valider, dire pourquoi pas faite, ou revenir en arrière
function planActions(i, ds) {
  const btn = 'min-h-[44px] rounded-full text-xs font-semibold';
  if (i.done) return `<button type="button" onclick="undoPlanDone('${i.id}')" class="${btn} px-3 text-theme-secondary underline">Annuler « Fait »</button>`;
  if (i.status !== 'planned') return `<button type="button" onclick="setPlanStatus('${i.id}', 'planned')" class="${btn} px-4 surface-subtle text-theme-primary">Remettre à faire</button>`;
  if (window.quickEditing === i.id) return '';
  return `${ds <= todayISO() ? `<button type="button" onclick="openQuickDone('${i.id}')" class="${btn} px-5 btn-primary">Séance faite</button>` : ''}
    <select aria-label="Séance pas faite" onchange="if(this.value) setPlanStatus('${i.id}', this.value)" class="${btn} px-3 surface-subtle text-theme-secondary"><option value="">Pas faite…</option><option value="skipped">Sautée</option><option value="moved">Déplacée</option></select>`;
}
function planItemRow(i, ds, editable) {
  const t = SPORT_TYPES[i.type] || SPORT_TYPES['Mobilité'];
  const targets = planTargets(i);
  return `<div class="surface-subtle rounded-2xl p-3 flex items-start gap-3">
    <div class="w-9 h-9 rounded-xl ${t.bg} flex items-center justify-center shrink-0"><i data-lucide="${t.icon}" class="w-4 h-4 ${t.color}"></i></div>
    <div class="flex-1 min-w-0 space-y-1">
      <div class="flex items-start justify-between gap-2"><span class="text-sm font-semibold text-theme-primary">${esc(i.title)}</span>${planStatusChip(i, ds)}</div>
      <div class="text-xs text-theme-secondary">${i.when}${targets ? ' · ' + esc(targets) : ''}${i.source === 'coach' ? ' · <span class="text-violet-400">coach</span>' : i.source === 'agent' ? ' · <span class="text-violet-400">agent</span>' : ''}</div>
      ${i.details ? detailsHtml(i.details) : ''}
      ${i.note ? `<div class="text-xs italic text-theme-muted">${esc(i.note)}</div>` : ''}
      ${i.workout ? `<div class="text-xs text-theme-primary">Réalisé : ${workoutMeta(i.workout)}${i.workout.comment && i.workout.comment !== i.title ? ' · ' + esc(i.workout.comment) : ''}</div>` : ''}
      ${!i.done && i.status === 'planned' && window.quickEditing === i.id ? quickDoneForm(i) : ''}
      <div class="flex flex-wrap items-center gap-2 pt-1">
        ${planActions(i, ds)}
        ${editable && window.quickEditing !== i.id ? `<button type="button" onclick="editPlanned('${i.id}')" class="w-11 h-11 inline-flex items-center justify-center rounded-lg text-theme-muted hover:text-theme-primary" aria-label="Modifier"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
        <button type="button" onclick="deletePlanned('${i.id}')" class="w-11 h-11 inline-flex items-center justify-center rounded-lg text-theme-muted hover:text-rose-400" aria-label="Retirer du plan"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ''}
      </div>
    </div></div>`;
}
function planDayHtml(ds) {
  if (!plannedAvailable) return `<p class="text-xs text-amber-500">Plan indisponible : ${esc(plannedError)}</p>`;
  if (!weekHasPlan(ds)) return '<p class="text-xs text-theme-muted">Aucun plan saisi pour cette semaine.</p>';
  const st = dayStatus(ds);
  if (st.rest) return '<p class="text-xs text-theme-muted">Jour de repos prévu.</p>';
  return `<div class="space-y-2">${st.items.map((i) => planItemRow(i, ds, false)).join('')}</div>`;
}

// ---------- QUOTIDIEN : bloc "Plan du jour" alimenté par la base ----------
const _renderDailyPlanBase = renderDaily;
window.renderDaily = function (container) {
  _renderDailyPlanBase(container);
  const label = [...container.querySelectorAll('div')].find((d) => d.children.length === 0 && d.textContent.trim() === 'Plan du jour');
  const target = label?.nextElementSibling;
  if (target) target.outerHTML = planDayHtml(selectedDailyDate || todayISO());
};

// ---------- MISSION : semaine sans plan = message explicite ----------
const _renderMissionPlanBase = renderMission;
window.renderMission = function (container) {
  _renderMissionPlanBase(container);
  if (weekHasPlan(todayISO())) return;
  const p = [...container.querySelectorAll('p')].find((e) => e.textContent.startsWith('Jour de repos.'));
  if (p) p.textContent = plannedAvailable ? 'Aucun plan saisi pour cette semaine. Importe le plan du coach (SQL) ou ajoute-le depuis Sport.' : `Plan indisponible : ${plannedError}`;
};

// ---------- SPORT : plan de la semaine + édition ----------
window.renderSport = function (container) {
  const today = todayISO(); const curMonday = weekStart(today);
  if (!planWeek) planWeek = curMonday;
  const monday = planWeek, sunday = fAdd(monday, 6), has = weekHasPlan(monday);
  // Anneaux : semaine en cours vs plan
  const weekW = workouts.filter((w) => w.date >= curMonday && w.date <= today);
  const curHas = weekHasPlan(curMonday);
  const planned = { Course: 0, Renfo: 0, 'Mobilité': 0 };
  for (let i = 0; i < 7; i++) sessionPlan(fAdd(curMonday, i)).forEach((p) => { if (p.status !== 'moved') planned[p.type] = (planned[p.type] || 0) + 1; });
  const weekKm = weekW.reduce((s, w) => s + (w.km || 0), 0), weekMin = weekW.reduce((s, w) => s + (w.duration || 0), 0);
  const ring = (type) => {
    const done = weekW.filter((w) => w.type === type).length, goal = planned[type] || 0;
    const pct = goal ? Math.min(100, Math.round((done / goal) * 100)) : done ? 100 : 0; const t = SPORT_TYPES[type];
    return `<div class="surface rounded-2xl p-4 flex items-center gap-3">
      <div class="relative w-14 h-14 shrink-0 rounded-full" style="background:conic-gradient(#ff5b23 ${pct * 3.6}deg, var(--bg-subtle) 0)">
        <div class="absolute inset-1.5 rounded-full flex items-center justify-center" style="background:var(--bg-app)"><i data-lucide="${t.icon}" class="w-5 h-5 ${t.color}"></i></div></div>
      <div class="min-w-0"><div class="text-xs text-theme-muted">${sportLabel(type)}</div><div class="text-xl font-bold text-theme-primary">${done}<span class="text-sm text-theme-muted font-medium"> / ${curHas ? goal : '—'}</span></div></div></div>`;
  };
  // Plan de la semaine sélectionnée
  let planned7 = 0, done7 = 0, kmPlan = 0, minPlan = 0, days = '';
  for (let i = 0; i < 7; i++) {
    const ds = fAdd(monday, i); const st = dayStatus(ds);
    st.items.forEach((x) => { if (x.status !== 'moved') { planned7++; if (x.done) done7++; kmPlan += x.km || 0; minPlan += x.duration || 0; } });
    days += `<div class="space-y-2">
      <div class="flex items-center justify-between">
        <button type="button" onclick="${ds <= today ? `openDailyForDate('${ds}')` : `openDayDrawer('${ds}')`}" class="text-xs font-semibold capitalize ${ds === today ? 'text-emerald-500' : 'text-theme-primary'}">${dayLabel(ds)}</button>
        ${st.rest ? '<span class="text-[11px] text-theme-muted">Repos</span>' : ''}
      </div>
      ${st.items.map((x) => planItemRow(x, ds, true)).join('')}
    </div>`;
  }
  const weekBody = !plannedAvailable
    ? `<p class="text-sm text-amber-500">Table planned_sessions indisponible : ${esc(plannedError)}. Exécute la migration v5.</p>`
    : has ? `<div class="space-y-4">${days}</div>`
    : `<div class="surface-subtle rounded-2xl p-5 text-sm text-theme-muted text-center">Aucun plan saisi pour cette semaine.<br><span class="text-xs">Importe le plan du coach via le SQL Editor ou ajoute une séance ci-dessous.</span></div>`;
  // Formulaire ajout / modification
  const ed = planEditId ? plannedSessions.find((p) => p.id === planEditId) : null;
  const defDate = ed ? ed.date : today >= monday && today <= sunday ? today : monday;
  const inp = 'w-full mt-1 px-3 py-2.5 rounded-xl surface-subtle text-theme-primary text-sm';
  const sel = (id, l, opts, v) => `<div><label for="${id}" class="text-[11px] text-theme-secondary">${l}</label><select id="${id}" class="${inp}">${Object.entries(opts).map(([k, x]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`;
  const num = (id, l, v, step) => `<div><label for="${id}" class="text-[11px] text-theme-secondary">${l}</label><input type="number" inputmode="decimal" min="0" step="${step}" id="${id}" value="${v ?? ''}" class="${inp}"/></div>`;
  const form = `<details id="plan-form" ${ed || planFormOpen ? 'open' : ''} class="surface rounded-3xl p-5 sm:p-6">
    <summary class="cursor-pointer list-none flex items-center justify-between gap-2"><span class="font-semibold text-theme-primary">${ed ? 'Modifier la séance prévue' : 'Ajouter une séance au plan'}</span><span class="text-emerald-500 text-sm font-semibold">›</span></summary>
    <form onsubmit="savePlanForm(event)" class="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
      <div><label for="pf-date" class="text-[11px] text-theme-secondary">Date</label><input type="date" id="pf-date" value="${defDate}" class="${inp}"/></div>
      ${sel('pf-slot', 'Créneau', PLAN_SLOTS, ed ? ed.slot : 'matin')}
      ${sel('pf-type', 'Type', { Course: 'Course', Renfo: 'Musculation', 'Mobilité': 'Cardio / mobilité' }, ed ? ed.type : 'Course')}
      <div><label for="pf-zone" class="text-[11px] text-theme-secondary">Zone / allure</label><input type="text" id="pf-zone" value="${esc(ed?.zone)}" placeholder="ex. Z2 ≤ 140 bpm" class="${inp}"/></div>
      <div class="col-span-2 sm:col-span-4"><label for="pf-title" class="text-[11px] text-theme-secondary">Titre</label><input type="text" id="pf-title" value="${esc(ed?.title)}" placeholder="ex. EF Z2 + 4 lignes droites" class="${inp}"/></div>
      ${num('pf-duration', 'Durée cible (min)', ed?.duration, '1')}${num('pf-km', 'Distance cible (km)', ed?.km, '0.1')}
      <div class="col-span-2 sm:col-span-4"><label for="pf-details" class="text-[11px] text-theme-secondary">Contenu de la séance</label><textarea id="pf-details" rows="3" class="${inp}" placeholder="Une étape par ligne, avec un tiret :&#10;- 10 min faciles&#10;- 30 min en aisance">${esc(ed?.details)}</textarea></div>
      <div class="col-span-2 sm:col-span-4 flex flex-wrap gap-2 justify-end">
        ${ed ? '<button type="button" onclick="cancelPlanEdit()" class="px-5 py-2.5 rounded-full surface-subtle text-sm font-medium text-theme-primary">Annuler</button>' : ''}
        <button type="submit" class="px-6 py-2.5 rounded-full btn-primary text-sm font-semibold">${ed ? 'Enregistrer' : 'Ajouter au plan'}</button>
      </div>
    </form></details>`;
  // 8 dernières semaines + séances récentes
  const weeks = [];
  for (let i = 7; i >= 0; i--) {
    const s = fAdd(curMonday, -7 * i), e = fAdd(s, 6), ws = workouts.filter((w) => w.date >= s && w.date <= e);
    weeks.push({ label: s.slice(8, 10) + '/' + s.slice(5, 7), run: ws.filter((w) => w.type === 'Course').length, gym: ws.filter((w) => w.type === 'Renfo').length, other: ws.filter((w) => w.type === 'Mobilité').length });
  }
  const maxW = Math.max(3, ...weeks.map((w) => w.run + w.gym + w.other));
  const bars = weeks.map((w) => `<div class="flex-1 flex flex-col items-center gap-1 min-w-0">
    <div class="w-full max-w-[28px] h-28 flex flex-col-reverse rounded-lg overflow-hidden bg-black/5 dark:bg-white/5">
      <div class="bg-emerald-500" style="height:${(w.run / maxW) * 100}%"></div><div class="bg-violet-500" style="height:${(w.gym / maxW) * 100}%"></div><div class="bg-sky-500" style="height:${(w.other / maxW) * 100}%"></div>
    </div><span class="text-[9px] sm:text-[10px] text-theme-muted">${w.label}</span></div>`).join('');
  const recent = workouts.slice(0, 10).map((w) => {
    const t = SPORT_TYPES[w.type] || SPORT_TYPES['Mobilité'];
    const meta = [w.duration ? fmtMin(w.duration) : '', w.km ? `${w.km} km` : '', w.type === 'Course' && w.duration && w.km ? paceStr(w.duration, w.km) + '/km' : ''].filter(Boolean).join(' · ');
    return `<button type="button" onclick="openDayDrawer('${w.date}')" class="w-full surface-subtle rounded-2xl p-3.5 flex items-center gap-3 text-left">
      <div class="w-10 h-10 rounded-xl ${t.bg} flex items-center justify-center shrink-0"><i data-lucide="${t.icon}" class="w-5 h-5 ${t.color}"></i></div>
      <div class="flex-1 min-w-0"><div class="flex justify-between gap-2"><span class="text-sm font-semibold text-theme-primary">${sportLabel(w.type)}</span><span class="text-xs text-theme-muted shrink-0">${formatShortDateFR(w.date)}</span></div>
      <div class="text-xs text-theme-secondary truncate">${meta || '—'}${w.comment ? ' · ' + esc(w.comment) : ''}</div></div>
      <span class="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-semibold shrink-0">${w.feeling}/5</span></button>`;
  }).join('') || '<p class="text-xs text-theme-muted">Aucune séance.</p>';
  const weekTitle = monday === curMonday ? 'Cette semaine' : monday === fAdd(curMonday, 7) ? 'Semaine prochaine' : `Semaine du ${formatShortDateFR(monday)}`;
  container.innerHTML = `
  <div class="space-y-5 sm:space-y-6 fade-in">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div><h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Sport</h1><p class="text-sm text-theme-secondary mt-0.5">Semaine en cours · ${weekKm ? weekKm.toFixed(1) + ' km · ' : ''}${weekMin ? fmtMin(weekMin) : '0 min'}${curHas ? '' : ' · aucun plan saisi'}</p></div>
      <button type="button" onclick="openDailyForDate('${today}')" class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full btn-primary text-sm font-semibold"><i data-lucide="plus" class="w-4 h-4"></i> Saisir une séance hors plan</button>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">${ring('Course')}${ring('Renfo')}${ring('Mobilité')}</div>
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
      <div class="lg:col-span-7 space-y-5 sm:space-y-6">
        <div class="surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div><h2 class="font-semibold text-theme-primary">Plan · ${weekTitle}</h2><p class="text-[11px] text-theme-muted">${formatShortDateFR(monday)} → ${formatShortDateFR(sunday)}${has ? ` · ${done7}/${planned7} faites${minPlan ? ' · ' + fmtMin(minPlan) : ''}${kmPlan ? ' · ' + kmPlan.toFixed(1) + ' km' : ''}` : ''}</p></div>
            <div class="flex items-center gap-1.5">
              <button type="button" onclick="shiftPlanWeek(-1)" class="p-2 rounded-full surface-subtle text-theme-secondary" aria-label="Semaine précédente"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
              ${monday !== curMonday ? `<button type="button" onclick="planWeek=null; refresh();" class="px-3 py-1.5 rounded-full surface-subtle text-xs font-medium text-theme-primary">Cette semaine</button>` : ''}
              <button type="button" onclick="shiftPlanWeek(1)" class="p-2 rounded-full surface-subtle text-theme-secondary" aria-label="Semaine suivante"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
            </div>
          </div>
          ${weekBody}
          ${has ? '<div class="flex justify-end"><button type="button" onclick="clearPlanWeek()" class="text-xs text-rose-400 hover:underline">Vider la semaine</button></div>' : ''}
        </div>
        ${form}
      </div>
      <div class="lg:col-span-5 space-y-5 sm:space-y-6">
        <div class="surface rounded-3xl p-5 sm:p-6">
          <div class="flex flex-wrap justify-between items-center gap-2 mb-4"><h2 class="font-semibold text-theme-primary">8 dernières semaines</h2>
            <div class="flex gap-3 text-[11px] text-theme-secondary"><span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emerald-500"></span>Course</span><span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-violet-500"></span>Muscu</span><span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-sky-500"></span>Cardio</span></div></div>
          <div class="flex items-end gap-1 sm:gap-2">${bars}</div>
        </div>
        <div class="surface rounded-3xl p-5 sm:p-6 space-y-2.5"><h2 class="font-semibold text-theme-primary mb-1">Séances réalisées récentes</h2>${recent}</div>
      </div>
    </div>
  </div>`;
  const det = document.getElementById('plan-form');
  if (det) det.addEventListener('toggle', () => { planFormOpen = det.open; });
};

// ---------- Synchronisation ----------
const _syncPlanBase = syncFromSupabase;
window.syncFromSupabase = async function () {
  await loadPlannedSessions();
  await _syncPlanBase();
};
