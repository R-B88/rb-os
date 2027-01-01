// =====================================================
// FORGE — Module PLAN v20
// Plan sportif stocké dans Supabase (table planned_sessions).
// À charger APRÈS app.js et mission.js : plan.js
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
// ---------- Synchronisation ----------
const _syncPlanBase = syncFromSupabase;
window.syncFromSupabase = async function () {
  await loadPlannedSessions();
  await _syncPlanBase();
};
