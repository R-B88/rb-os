// =====================================================
// FORGE — Module TÂCHES v14
// To-do list personnelle (table tasks), à charger APRÈS plan.js.
// Volontairement isolée : ni score, ni XP, ni alerte, ni lien avec la foi, les repas ou le sport.
// Deux états : à faire (done_at vide) ou fait (done_at rempli).
// =====================================================
const TASK_COLS = 'id, title, due_date, done_at';
const TASK_DONE_SHOWN = 30;

let tasks = [];
let tasksError = NOT_LOADED;
let taskDraft = { title: '', due: null }; // due null = aujourd'hui, même si l'écran reste ouvert après minuit
let taskEdit = null;                      // { id, title, due } : tâche en cours de modification
let taskDoneOpen = false;
let taskBusy = false;
let taskRev = 0; // change à chaque écriture : une lecture partie avant est refaite

// ---------- Données ----------
async function loadTasks() {
  if (!currentUser) { tasks = []; tasksError = NOT_LOADED; taskDraft = { title: '', due: null }; taskEdit = null; return; }
  const rev = taskRev;
  const { data, error } = await sb.from('tasks').select(TASK_COLS).order('done_at', { ascending: false, nullsFirst: true }).order('due_date').order('created_at');
  if (rev !== taskRev) return loadTasks();
  if (error) { tasksError = error.message; return; }
  tasksError = ''; tasks = data || [];
}
async function reloadTasks() { await loadTasks(); paintTasks(); }

// Une écriture à la fois : évite les doublons en cas de double toucher
async function writeTask(run, okMessage) {
  if (!currentUser || taskBusy) return false;
  taskBusy = true;
  document.getElementById('tasks-list')?.classList.add('opacity-60');
  try {
    const { data, error } = await run();
    if (error) { showToast(`Tâche non enregistrée : ${esc(error.message)}`); return false; }
    taskRev++;
    if (!data?.length) { showToast('Tâche introuvable : liste rechargée.'); await loadTasks(); return false; }
    if (okMessage) showToast(okMessage);
    return data[0];
  } catch (err) {
    showToast(`Tâche non enregistrée : ${esc(err.message)}`); return false;
  } finally { taskBusy = false; document.getElementById('tasks-list')?.classList.remove('opacity-60'); }
}
async function addTask(e) {
  e.preventDefault();
  const title = taskDraft.title.trim(); const due = taskDraft.due || todayISO();
  if (!title) { showToast('Écris d’abord la tâche.'); return; }
  const row = await writeTask(() => sb.from('tasks').insert({ user_id: currentUser.id, title, due_date: due }).select(TASK_COLS));
  if (row) {
    tasks.push(row); taskDraft = { title: '', due: null };
    const t = document.getElementById('task-title'), d = document.getElementById('task-due');
    if (t) { t.value = ''; t.focus(); } if (d) d.value = todayISO();
  }
  paintTasks();
}
async function updateTask(id, change, okMessage) {
  const row = await writeTask(() => sb.from('tasks').update(change).eq('id', id).select(TASK_COLS), okMessage);
  if (row) tasks = tasks.map((t) => (t.id === id ? row : t));
  return row;
}
async function toggleTask(id) {
  const t = tasks.find((x) => x.id === id); if (!t) return;
  await updateTask(id, { done_at: t.done_at ? null : new Date().toISOString() }, t.done_at ? 'Tâche remise à faire' : 'Tâche faite');
  paintTasks();
}
async function saveTaskEdit(e) {
  e.preventDefault(); if (!taskEdit) return;
  const { id, title, due } = taskEdit;
  if (!title.trim() || !due) { showToast('Titre et date requis.'); return; }
  if (await updateTask(id, { title: title.trim(), due_date: due }, 'Tâche modifiée')) taskEdit = null;
  paintTasks();
}
async function deleteTask(id) {
  const t = tasks.find((x) => x.id === id);
  if (!t || taskBusy || !confirm(`Supprimer la tâche « ${t.title} » ?`)) return;
  if (await writeTask(() => sb.from('tasks').delete().eq('id', id).select('id'), 'Tâche supprimée')) {
    tasks = tasks.filter((x) => x.id !== id); if (taskEdit?.id === id) taskEdit = null;
  }
  paintTasks();
}

// ---------- Écran ----------
function openTaskEdit(id) {
  const t = tasks.find((x) => x.id === id); if (!t) return;
  taskEdit = { id, title: t.title, due: t.due_date }; paintTasks();
  document.getElementById('task-edit-title')?.focus();
}
function closeTaskEdit() { taskEdit = null; paintTasks(); }
function setTaskEditDue(due) { taskEdit.due = due; document.getElementById('task-edit-due').value = due; }

function taskDueText(t) {
  const today = todayISO();
  if (t.due_date === today) return 'Aujourd’hui';
  if (t.due_date === fAdd(today, 1)) return 'Demain';
  return dayLabel(t.due_date) + (t.due_date.slice(0, 4) !== today.slice(0, 4) ? `/${t.due_date.slice(0, 4)}` : '');
}
function taskEditForm() {
  const inp = 'w-full mt-1 px-3 min-h-[44px] rounded-xl surface-subtle text-theme-primary text-sm'; const today = todayISO();
  const quick = (l, ds) => `<button type="button" onclick="setTaskEditDue('${ds}')" class="flex-1 min-h-[44px] px-2 rounded-full surface-subtle text-xs font-semibold text-theme-primary">${l}</button>`;
  return `<form onsubmit="saveTaskEdit(event)" class="surface rounded-2xl p-4 space-y-3">
    <div><label for="task-edit-title" class="text-xs text-theme-secondary">Tâche</label><input type="text" id="task-edit-title" required maxlength="200" value="${esc(taskEdit.title)}" oninput="taskEdit.title = this.value" class="${inp}"/></div>
    <div><label for="task-edit-due" class="text-xs text-theme-secondary">Date de fin</label><input type="date" id="task-edit-due" required value="${taskEdit.due}" oninput="taskEdit.due = this.value" class="${inp}"/></div>
    <div class="flex gap-2">${quick('Aujourd’hui', today)}${quick('Demain', fAdd(today, 1))}${quick('Dans 7 jours', fAdd(today, 7))}</div>
    <div class="flex items-center gap-2"><button type="submit" class="flex-1 min-h-[44px] rounded-full btn-primary text-sm font-semibold">Enregistrer</button>
      <button type="button" onclick="closeTaskEdit()" class="min-h-[44px] px-3 text-sm text-theme-secondary">Annuler</button>
      <button type="button" onclick="deleteTask('${taskEdit.id}')" class="w-11 h-11 flex items-center justify-center rounded-xl text-theme-secondary" aria-label="Supprimer la tâche"><i data-lucide="trash-2" class="w-4 h-4"></i></button></div>
  </form>`;
}
function taskRow(t) {
  if (taskEdit?.id === t.id) return taskEditForm();
  const done = Boolean(t.done_at); const title = esc(t.title);
  const sub = done ? `Fait le ${dayLabel(fIso(new Date(t.done_at)))}` : taskDueText(t);
  return `<div class="surface rounded-2xl pl-1 pr-3 py-1 flex items-center gap-1">
    <button type="button" role="checkbox" aria-checked="${done}" aria-label="${title}" onclick="toggleTask('${t.id}')" class="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl">
      <span class="w-6 h-6 rounded-full border-2 flex items-center justify-center text-sm font-bold ${done ? 'bg-emerald-500 border-emerald-500 text-white' : ''}" ${done ? '' : 'style="border-color:var(--text-muted)"'} aria-hidden="true">${done ? '✓' : ''}</span></button>
    <button type="button" onclick="openTaskEdit('${t.id}')" class="flex-1 min-w-0 min-h-[48px] py-1.5 text-left" aria-label="Modifier ${title}">
      <span class="block text-sm font-medium break-words ${done ? 'line-through text-theme-muted' : 'text-theme-primary'}">${title}</span>
      <span class="block text-xs text-theme-secondary mt-0.5">${sub}</span></button></div>`;
}
function tasksListHtml() {
  if (tasksError === NOT_LOADED) return '<p class="text-sm text-theme-secondary">Chargement…</p>';
  if (tasksError) return `<div class="surface rounded-2xl p-4 text-sm text-theme-primary space-y-3" role="alert"><p>Tâches non chargées : ${esc(tasksError)}</p><button type="button" onclick="reloadTasks()" class="min-h-[44px] px-4 rounded-full surface-subtle text-sm font-semibold">Réessayer</button></div>`;
  const today = todayISO();
  const todo = tasks.filter((t) => !t.done_at).sort((a, b) => a.due_date.localeCompare(b.due_date)); // tri stable : ordre d'ajout conservé
  const done = tasks.filter((t) => t.done_at).sort((a, b) => new Date(b.done_at) - new Date(a.done_at));
  const group = (l, list) => (list.length ? `<section class="space-y-2"><h2 class="text-sm font-semibold text-theme-secondary">${l} (${list.length})</h2>${list.map(taskRow).join('')}</section>` : '');
  return `${todo.length ? '' : '<p class="surface rounded-2xl p-5 text-sm text-theme-secondary">Rien à faire pour le moment.</p>'}
    ${group('Date dépassée', todo.filter((t) => t.due_date < today))}
    ${group('Aujourd’hui', todo.filter((t) => t.due_date === today))}
    ${group('À venir', todo.filter((t) => t.due_date > today))}
    ${done.length ? `<details ${taskDoneOpen ? 'open' : ''} ontoggle="taskDoneOpen = this.open"><summary class="surface-subtle rounded-2xl px-4 min-h-[48px] flex items-center justify-between cursor-pointer list-none text-sm font-semibold text-theme-primary"><span>Fait (${done.length})</span><span aria-hidden="true">›</span></summary>
      <div class="space-y-2 mt-2">${done.slice(0, TASK_DONE_SHOWN).map(taskRow).join('')}${done.length > TASK_DONE_SHOWN ? `<p class="text-xs text-theme-muted">Les ${TASK_DONE_SHOWN} plus récentes sont affichées.</p>` : ''}</div></details>` : ''}`;
}
function paintTasks() {
  const el = document.getElementById('tasks-list'); if (!el) return;
  el.innerHTML = tasksListHtml(); lucide.createIcons();
}
function renderTasks(container) {
  const inp = 'w-full px-3.5 min-h-[48px] rounded-xl surface-subtle text-theme-primary text-sm';
  container.innerHTML = `<div class="max-w-2xl space-y-5 fade-in">
    <h1 class="text-2xl sm:text-3xl font-bold text-theme-primary">Tâches</h1>
    <form onsubmit="addTask(event)" class="surface rounded-3xl p-4 sm:p-5 space-y-3">
      <div><label for="task-title" class="block text-xs text-theme-secondary mb-1.5">Nouvelle tâche</label><input type="text" id="task-title" maxlength="200" autocomplete="off" value="${esc(taskDraft.title)}" oninput="taskDraft.title = this.value" class="${inp}"/></div>
      <div class="flex items-end gap-3"><div class="flex-1 min-w-0"><label for="task-due" class="block text-xs text-theme-secondary mb-1.5">Date de fin</label><input type="date" id="task-due" value="${taskDraft.due || todayISO()}" oninput="taskDraft.due = this.value || null" class="${inp}"/></div>
        <button type="submit" class="min-h-[48px] px-6 rounded-full btn-primary text-sm font-semibold">Ajouter</button></div>
    </form>
    <div id="tasks-list" class="space-y-5"></div></div>`;
  paintTasks();
}

// ---------- Intégration ----------
NAV_ITEMS.splice(NAV_ITEMS.findIndex((i) => i.id === 'settings'), 0, { id: 'tasks', label: 'Tâches', icon: 'list-todo' });
MOBILE_NAV.push({ id: 'tasks', label: 'Tâches' });

const _renderViewTasks = renderView;
renderView = function () {
  if (!currentUser || currentView !== 'tasks') { _renderViewTasks(); return; }
  if (window.activeChart) { window.activeChart.destroy(); window.activeChart = null; }
  renderTasks(document.getElementById('app-content'));
};
// Chargement en parallèle : une panne de la table tasks ne bloque aucun autre écran
const _syncTasks = syncFromSupabase;
syncFromSupabase = async function () {
  await Promise.all([reloadTasks(), _syncTasks()]);
};
