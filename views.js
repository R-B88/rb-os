// =====================================================
// FORGE — Écrans v20 (Forge 2.0), à charger EN DERNIER
// Accueil · Sport · Santé et nutrition · Foi, puis Tâches, Historique, Réglages, Périodes et Plus (téléphone).
// Chaque page a sa propre saisie. Un enregistrement n'écrit que les champs modifiés.
// =====================================================
const NAV_MAIN = [
  { id: 'home', label: 'Accueil', icon: 'house' }, { id: 'sport', label: 'Sport', icon: 'activity' },
  { id: 'health', label: 'Santé', icon: 'heart' }, { id: 'faith', label: 'Foi', icon: 'moon' },
];
const NAV_MORE = [
  { id: 'tasks', label: 'Tâches', icon: 'list-checks', sub: 'Ta liste personnelle' }, { id: 'history', label: 'Historique', icon: 'calendar', sub: 'Calendrier et badges' },
  { id: 'settings', label: 'Réglages', icon: 'sliders-horizontal', sub: 'Cibles, thème, sauvegarde' },
];
const pcMedia = window.matchMedia('(min-width: 1100px)');
pcMedia.addEventListener('change', () => refresh());

let renderedView = null, renderedDay = null; // page et jour affichés : un enregistrement vise toujours ce jour-là
const foldState = {};                        // blocs ouverts ou fermés à la main

// ---------- Petits éléments ----------
const fr = (n, d = 1) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dayLong = (ds) => cap(new Date(`${ds}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^(\S+ )1 /, '$11er '));
const dayShort = (ds) => cap(new Date(`${ds}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')) + ' ' + Number(ds.slice(8));
const dm = (ds) => `${Number(ds.slice(8))}/${ds.slice(5, 7)}`;
const weekDays = (ds) => Array.from({ length: 7 }, (_, i) => fAdd(weekStart(ds), i));
const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const pill = (t, cls = '') => `<span class="pill ${cls}">${t}</span>`;
const row = (l, v) => `<div class="row"><span>${l}</span><b>${v}</b></div>`;
const card = (title, right, inner, { cls = '', style = '', id = '' } = {}) => `<section ${id ? `id="${id}"` : ''} class="card ${cls}" style="${style}">${title ? `<div class="card-head"><h2>${title}</h2>${right || ''}</div>` : ''}${inner}</section>`;
function fold(id, title, inner, { open = false, cls = '', style = '' } = {}) {
  return `<details id="fold-${id}" class="fold ${cls}" style="${style}" ${foldState[id] ?? open ? 'open' : ''}><summary onclick="foldState['${id}'] = !this.parentElement.open"><span class="fold-title">${title}</span></summary>${inner}</details>`;
}
function ringSvg(pct, size, inner, width = 9) {
  const r = (100 - width) / 2, c = 2 * Math.PI * r, on = Math.max(0, Math.min(100, pct));
  return `<div class="relative shrink-0" style="width:${size}px;height:${size}px"><svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--track)" stroke-width="${width}"/>${on ? `<circle cx="50" cy="50" r="${r}" fill="none" stroke="url(#ring-grad)" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${(c * on) / 100} ${c}" transform="rotate(-90 50 50)"/>` : ''}</svg>
    <div class="absolute inset-0 flex flex-col items-center justify-center text-center">${inner}</div></div>`;
}
// items : { label, value, text, on } ; value null = non renseigné
function barsHtml(items, height = 84) {
  const max = Math.max(1, ...items.map((i) => i.value || 0));
  return `<div class="bars" style="min-height:${height + 42}px">${items.map((i) => `<div><span class="font-semibold whitespace-nowrap" style="font-size:12px">${i.text}</span><span class="bar ${i.on ? 'on' : ''}" style="height:${i.value ? Math.max(6, (i.value / max) * height) : 3}px"></span><span class="text-theme-secondary">${i.label}</span></div>`).join('')}</div>`;
}
// Poids : pesées depuis le début du plan, puis trajectoire prévue jusqu'au prochain palier
function weightLine(compact = false) {
  const end = todayISO() <= '2027-06-30' ? '2027-06-30' : MISSION.path[MISSION.path.length - 1][0];
  const pts = bodyComp.filter((b) => b.weight > 0 && b.date >= MISSION.start && b.date <= end);
  const total = mDays(MISSION.start, end); const step = Math.max(1, Math.floor(total / 30)); const plan = [];
  for (let i = 0; i <= total; i += step) plan.push([i, plannedWeight(fAdd(MISSION.start, i))]);
  plan.push([total, plannedWeight(end)]);
  const all = [...plan.map((p) => p[1]), ...pts.map((p) => p.weight)]; const lo = Math.min(...all), hi = Math.max(...all);
  const x = (d) => 8 + (d / total) * 284, y = (w) => 10 + ((hi - w) / (hi - lo || 1)) * 80;
  const own = pts.map((p) => [x(mDays(MISSION.start, p.date)), y(p.weight)]);
  return `<svg viewBox="0 0 300 100" class="w-full" style="max-height:130px" role="img" aria-label="Pesées et trajectoire prévue jusqu’à ${fr(plannedWeight(end))} kg"><polyline points="${plan.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--text-secondary)" stroke-width="1.8" stroke-dasharray="5 5"/>
    ${own.length > 1 ? `<polyline points="${own.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="#ff5b23" stroke-width="2.5" stroke-linejoin="round"/>` : ''}${own.length ? `<circle cx="${own.at(-1)[0]}" cy="${own.at(-1)[1]}" r="5" fill="#ff5b23"/>` : ''}<circle cx="292" cy="90" r="4.5" fill="var(--text-primary)"/></svg>
    <div class="flex justify-between gap-2 mut">${compact ? '' : `<span>${pts.length} pesée${pts.length > 1 ? 's' : ''}</span>`}<b class="text-theme-primary">Cible ${fr(plannedWeight(end))} kg le ${dm(end)}</b></div>`;
}
const fieldHtml = (id, label, value, { step = '1', ph = '', max = '', extra = '' } = {}) => `<div class="field"><label for="${id}">${label}</label><input type="number" inputmode="${step === '1' ? 'numeric' : 'decimal'}" min="0" step="${step}" ${max !== '' ? `max="${max}"` : ''} id="${id}" value="${valOrEmpty(value)}" placeholder="${ph}" class="inp" ${extra}/></div>`;
const textHtml = (id, label, value, extra = '') => `<div class="field"><label for="${id}">${label}</label><input type="text" dir="auto" id="${id}" value="${esc(value)}" class="inp" ${extra}/></div>`;

function pageHead(title, sub, right = '', ds = todayISO()) {
  return `<header class="page-head"><div class="min-w-0"><div class="text-sm font-semibold">${ds === todayISO() ? dayLong(ds) : `Tu modifies : ${dayLong(ds).toLowerCase()}`}</div><h1>${title}</h1><p class="text-sm text-theme-secondary">${sub}</p></div>${right ? `<div class="flex flex-wrap items-center gap-2.5">${right}</div>` : ''}</header>`;
}
// Choix du jour, propre à Santé et Foi ; changer de page ramène à aujourd'hui
function setViewDay(ds) { if (!ds || ds > todayISO()) { refresh(); return; } selectedDailyDate = ds === todayISO() ? null : ds; refresh(); }
function dayPicker(ds) {
  const today = todayISO();
  return `<button type="button" onclick="setViewDay('${fAdd(ds, -1)}')" class="btn-ghost" style="padding:0 13px" aria-label="Jour précédent"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
    <input type="date" aria-label="Jour à remplir" value="${ds}" max="${today}" onchange="setViewDay(this.value)" class="inp" style="width:auto;border-radius:999px"/>
    <button type="button" onclick="setViewDay('${fAdd(ds, 1)}')" ${ds >= today ? 'disabled' : ''} class="btn-ghost" style="padding:0 13px" aria-label="Jour suivant"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
    ${ds !== today ? `<button type="button" onclick="setViewDay('${today}')" class="btn-ghost">Aujourd’hui</button>` : ''}`;
}

// ---------- Menu et affichage ----------
function renderNav() {
  const btn = (n, active) => `<button type="button" onclick="navigate('${n.id}')" class="nav-btn ${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''}><i data-lucide="${n.icon}"></i><span>${n.label}</span></button>`;
  const is = (n) => currentView === n.id;
  document.getElementById('desktop-nav').innerHTML = NAV_MAIN.map((n) => btn(n, is(n))).join('') + '<div class="sep" role="separator"></div>' + NAV_MORE.map((n) => btn(n, is(n))).join('');
  document.getElementById('mobile-nav').innerHTML = NAV_MAIN.map((n) => btn(n, is(n))).join('') + btn({ id: 'more', label: 'Plus', icon: 'ellipsis' }, !NAV_MAIN.some(is));
}
function navigate(view, ds = null) {
  currentView = view; selectedDailyDate = ds && ds < todayISO() ? ds : null;
  window.quickEditing = null;
  renderNav(); refresh(); window.scrollTo(0, 0);
}
function openDay(view, ds) { closeDayDrawer(); if (view === 'sport') planWeek = weekStart(ds); navigate(view, ds); }

const VIEWS = { home: renderHome, sport: renderSport, health: renderHealth, faith: renderFaith, tasks: (c) => renderTasks(c), history: renderHistory, settings: renderSettings, periods: renderPeriods, more: renderMore };
function renderView() {
  const c = document.getElementById('app-content');
  if (window.activeChart) { window.activeChart.destroy(); window.activeChart = null; }
  if (!currentUser) {
    c.innerHTML = `<section class="card mx-auto text-center" style="max-width:420px;margin-top:12vh;padding:28px"><h1 class="text-xl font-bold">Connexion requise</h1>
      <p class="mut">Connecte-toi pour charger tes données FORGE.</p><button type="button" onclick="openLockModal()" class="btn">Ouvrir la connexion</button></section>`;
    return;
  }
  renderedDay = viewDay();
  (VIEWS[currentView] || renderHome)(c);
  restoreDrafts(renderedDay);
}
// Redessine sans perdre le défilement ni le champ en cours
function refresh() {
  const same = renderedView === currentView; const y = window.scrollY; const a = document.activeElement;
  const id = same && a?.closest?.('#app-content') ? a.id : ''; let range = null;
  try { if (id && a.selectionStart != null) range = [a.selectionStart, a.selectionEnd]; } catch {}
  renderView(); lucide.createIcons(); renderedView = currentView;
  if (same) window.scrollTo(0, y);
  const el = id && document.getElementById(id);
  if (el) { el.focus({ preventScroll: true }); if (range) try { el.setSelectionRange(...range); } catch {} }
}

// Brouillons : d- journée, c- sommeil, w- séance hors plan, q- pesée
document.getElementById('app-content').addEventListener('input', (e) => {
  const el = e.target; const key = el.name === 'w-type' ? 'w-type' : el.id;
  if (renderedDay && /^[cdwq]-/.test(key)) setDraft(renderedDay, key, el.value);
});
document.getElementById('app-content').addEventListener('invalid', (e) => { // un champ replié et invalide bloquerait l'envoi sans message
  for (let d = e.target.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
}, true);
function restoreDrafts(ds) {
  Object.entries(dailyDrafts[ds] || {}).forEach(([k, v]) => {
    if (k === 'w-type') { const r = document.querySelector(`input[name="w-type"][value="${v}"]`); if (r) r.checked = true; return; }
    const el = document.getElementById(k); if (!el) return;
    el.value = v; for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
    if (k === 'c-sleep_min') sleepHint(v);
  });
}

// ---------- Enregistrement de la journée, champ par champ ----------
function queueDay(ds, change, { kcal, done } = {}) {
  spiritQueue = spiritQueue.then(async () => {
    try { await patchDayNotes(ds, change, kcal); if (done) done(); } catch (err) { showToast(`Non enregistré : ${esc(err.message)}`); }
    refresh();
  });
  return spiritQueue;
}
const TEXT_KEYS = ['quran_verse', 'gratitude'];
function saveDay(e, keys, okMessage) {
  e.preventDefault(); if (spiritBlocked()) return;
  const ds = renderedDay; const sent = {};
  keys.forEach((k) => { const v = dailyDrafts[ds]?.[`d-${k}`]; if (v !== undefined) sent[k] = v; });
  if (!Object.keys(sent).length) { showToast('Rien de nouveau à enregistrer'); return; }
  const g = (id) => document.getElementById(id)?.value;
  if (keys.includes('quran_ayah') && g('d-quran_ayah') && !g('d-quran_surah')) { showToast('Choisis la sourate du verset où tu t’es arrêté.'); return; }
  const val = (k) => (TEXT_KEYS.includes(k) ? sent[k].trim() : sent[k] === '' ? null : Number(sent[k]));
  queueDay(ds, (m) => Object.keys(sent).forEach((k) => { if (k !== 'kcal') m[k] = val(k); }), {
    kcal: 'kcal' in sent ? val('kcal') : undefined,
    done: () => { keys.forEach((k) => { if (k in sent && dailyDrafts[ds]?.[`d-${k}`] === sent[k]) clearDraft(ds, `d-${k}`); }); showToast(okMessage); },
  });
}
function toggleDay(key) {
  if (spiritBlocked()) return;
  const ds = renderedDay; const next = !dailyLogs[ds]?.raw?.[key];
  queueDay(ds, (m) => { if (next) m[key] = true; else delete m[key]; });
}
const CHECKIN_KEYS = ['sleep_min', 'sleep_score', 'rhr', 'itb_pain', 'notes'];
let savingCheckin = false;
async function saveCheckin(e) {
  e.preventDefault(); if (!currentUser || savingCheckin) return;
  if (!checkinsAvailable) { showToast('Sommeil non chargé : enregistrement bloqué. Réessaie.'); return; }
  const ds = renderedDay; const vals = {}; const sent = {};
  CHECKIN_KEYS.forEach((k) => { const v = dailyDrafts[ds]?.[`c-${k}`]; if (v !== undefined) { sent[k] = v; vals[k] = v.trim() === '' ? null : k === 'notes' ? v.trim() : parseInt(v, 10); } });
  if (!Object.keys(vals).length) { showToast('Rien de nouveau à enregistrer'); return; }
  savingCheckin = true;
  try {
    const { error } = await sb.from('checkins').upsert({ user_id: currentUser.id, check_date: ds, ...vals }, { onConflict: 'user_id,check_date' });
    if (error) { showToast(`Sommeil non enregistré : ${esc(error.message)}`); return; }
    checkins[ds] = { check_date: ds, ...(checkins[ds] || {}), ...vals };
    Object.keys(sent).forEach((k) => { if (dailyDrafts[ds]?.[`c-${k}`] === sent[k]) clearDraft(ds, `c-${k}`); });
    showToast('Sommeil et récupération enregistrés');
  } catch (err) { showToast(`Sommeil non enregistré : ${esc(err.message)}`); } finally { savingCheckin = false; }
  refresh();
}
function sleepHint(v) { const el = document.getElementById('sleep-hint'); if (el) el.textContent = Number(v) > 0 ? `= ${fmtSleep(Number(v))}` : ''; }

// ---------- ACCUEIL ----------
const workoutShort = (w) => [w.km ? `${fr(w.km, 2)} km` : '', w.duration ? fmtMin(w.duration) : ''].filter(Boolean).join(' · ') || 'Faite';
// État d'un jour du plan, en un mot
function dayState(ds) {
  const st = dayStatus(ds), today = todayISO(), sport = workouts.filter((w) => w.date === ds); const items = st.items.filter((i) => i.status !== 'moved');
  if (!items.length) return sport.length ? { title: sportLabel(sport[0].type), text: 'Faite', done: true } : { title: 'Repos', text: '', rest: true };
  const title = items.map((i) => i.title).join(' + ');
  if (items.every((i) => i.done)) return { title, text: 'Faite', done: true };
  if (ds >= today) return { title, text: 'À faire', todo: items.filter((i) => !i.done && i.status === 'planned').length };
  return { title, text: isNeutralDay(ds) || sport.length ? 'Non faite' : 'Manquée' };
}
function nextPlanned(from) { return plannedSessions.find((p) => p.date >= from && p.status === 'planned' && !dayStatus(p.date).items.find((i) => i.id === p.id)?.done) || null; }
function whenText(ds) { const n = mDays(todayISO(), ds); return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n < 7 ? new Date(`${ds}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long' }) : dayLabel(ds); }
function weekCount(ds) {
  let goal = 0, done = 0;
  weekDays(ds).forEach((d) => dayStatus(d).items.forEach((i) => { if (i.status !== 'moved') { goal++; if (i.done) done++; } }));
  return { goal, done };
}
function todaySessionHtml() {
  const today = todayISO(); const items = dayStatus(today).items; const linked = new Set(items.map((i) => i.workout?.id)); const mode = isNeutralDay(today) ? periodMode(periodsOn(today)[0]) : null;
  const extra = workouts.filter((w) => w.date === today && !linked.has(w.id));
  const doneHtml = (w, title) => `<div><div class="flex items-baseline flex-wrap gap-x-2"><span class="big">${w.km ? fr(w.km, 2) : w.duration || '✓'}</span><span class="mut">${w.km ? `km${w.duration ? ` en ${fmtMin(w.duration)}` : ''}` : w.duration ? 'min' : ''}</span></div><div class="text-[15px] font-semibold mt-1">${esc(title)}</div></div>`;
  let html = items.map((i) => (i.done ? doneHtml(i.workout || {}, i.title)
    : i.status !== 'planned' ? row(esc(i.title), PLAN_STATUS[i.status])
    : `<div><div class="text-lg font-bold leading-snug">${esc(i.title)}</div><div class="mut">${i.when}${planTargets(i) ? ` · ${esc(planTargets(i))}` : ''}</div></div>${window.quickEditing === i.id ? quickDoneForm(i) : `<div class="flex gap-2"><button type="button" onclick="openQuickDone('${i.id}')" class="btn flex-1">Séance faite</button><button type="button" onclick="openDay('sport', '${today}')" class="btn-ghost">Détail</button></div>`}`)).join('');
  html += extra.map((w) => doneHtml(w, `${sportLabel(w.type)}, hors plan`)).join('');
  if (!html) html = `<div><div class="text-lg font-bold">${!plannedAvailable ? 'Plan indisponible' : weekHasPlan(today) ? 'Repos' : 'Pas de plan cette semaine'}</div><p class="mut">${!plannedAvailable ? esc(plannedError) : mode ? mode.sport : 'Mobilité 10 min, sommeil et protéines.'}</p></div>`;
  const next = nextPlanned(fAdd(today, 1));
  if (next) html += `<button type="button" onclick="openDay('sport', '${next.date}')" class="row mt-auto"><span class="text-theme-secondary">${cap(whenText(next.date))}${next.slot !== 'libre' ? `, ${next.when.toLowerCase()}` : ''}</span><b>${esc(next.title)}${next.duration ? `, ${next.duration} min` : ''}</b></button>`;
  const planned = items.filter((i) => i.status === 'planned' || i.done);
  return { html, chip: planned.length ? (planned.every((i) => i.done) ? 'Faite' : 'À faire') : extra.length ? 'Faite' : 'Repos' };
}
function renderHome(container) {
  const today = todayISO(), xp = computeXP(), ses = todaySessionHtml(), lw = lastWeighIn(today), ci = checkins[today] || {}, raw = dailyLogs[today]?.raw || {}, t = dayTargets(today), prayers = dayPrayers(today);
  const days = weekDays(today), wc = weekCount(today), alerts = coachAlerts(), next = nextPlanned(today), intention = weekIntentions[days[0]];
  const xpPct = xp.next ? ((xp.xp - xp.floor) / (xp.next[0] - xp.floor)) * 100 : 100;
  const nut = (l, v, unit, goal) => row(l, v > 0 ? `${fr(v, 0)} / ${fr(goal, 0)}${unit}` : `<span class="text-theme-secondary font-medium">À saisir, cible ${fr(goal, 0)}${unit}</span>`);
  const legacy = legacyPrayers(raw);
  const body = [
    card('Niveau', pill(xp.rank), `<div class="flex flex-1 flex-col items-center justify-center gap-3 text-center">${ringSvg(xpPct, pcMedia.matches ? 150 : 104, `<span class="big" style="font-size:${pcMedia.matches ? 36 : 26}px">${xp.xp}</span><span class="mut">XP</span>`)}<p class="mut">${xp.next ? `Encore ${xp.next[0] - xp.xp} XP avant « ${xp.next[1]} »` : 'Rang maximal'}</p></div>`, { style: '--o:2;--p:1' }),
    card('Séance du jour', pill(ses.chip), ses.html, { cls: 'wide', style: '--o:1;--p:2' }),
    card('Poids', lw ? pill(cap(dayLabel(lw.date))) : '', `<div class="flex items-baseline gap-2"><span class="big">${lw ? fr(lw.weight) : '—'}</span><span class="mut">${lw ? 'kg' : 'aucune pesée'}</span></div><div class="mt-auto">${weightLine(true)}</div>`, { style: '--o:5;--p:3' }),
    card('Sommeil', ci.sleep_score != null ? pill(pcMedia.matches ? `Score ${ci.sleep_score}` : ci.sleep_score) : '', `<div class="flex items-baseline flex-wrap gap-x-2"><span class="big">${ci.sleep_min ? fmtSleep(ci.sleep_min) : '—'}</span><span class="mut">${ci.sleep_min ? 'cette nuit' : 'à saisir'}</span></div>
      <div class="mt-auto pc-only">${sleepBars(today)}</div>${ci.sleep_min ? '' : `<button type="button" onclick="navigate('health')" class="btn-ghost">Saisir</button>`}`, { style: '--o:4;--p:4' }),
    card('Prières', `<button type="button" onclick="navigate('faith')" class="pill">Ouvrir Foi</button>`, `<div class="pc-only flex-col gap-2.5">${PRAYERS.map(([k, l]) => { const st = PRAYER_STATES[prayers[k]];
      return `<button type="button" id="hp-${k}" onclick="tapPrayer('${today}', '${k}')" class="row" aria-label="${l} : ${st ? st.label : 'à noter'}"><span>${l}</span><b class="${st ? (prayers[k] === 'late' ? 'text-violet-500' : 'text-emerald-500') : 'text-theme-secondary'}">${st ? `${st.mark} ${st.label}` : 'À noter'}</b></button>`; }).join('')}</div>
      <div class="phone-only">${prayerButtons(today)}</div>${legacy !== null ? `<p class="mut">Déjà saisi : ${legacyPrayersText(legacy)}.</p>` : ''}`, { cls: 'wide', style: '--o:6;--p:5' }),
    card('Ma semaine', pill(wc.goal ? `${wc.done} séance${wc.done > 1 ? 's' : ''} sur ${wc.goal}` : 'Aucun plan'), `<div class="week-tiles">${days.map((d, i) => { const s = dayState(d);
      return `<button type="button" onclick="openDayDrawer('${d}')" class="week-tile ${d === today ? 'today' : ''}" aria-label="${dayLabel(d)} : ${esc(s.title)}${s.text ? `, ${s.text}` : ''}"><span class="font-semibold"><span class="phone-only">${DAY_LETTERS[i]}</span><span class="pc-only">${dayShort(d)}</span></span><span class="t">${esc(s.title)}</span><span class="s"><span class="phone-only text-base leading-5 font-bold">${s.done ? '✓' : s.rest ? '·' : s.todo || '–'}</span><span class="pc-only">${s.text}</span></span></button>`; }).join('')}</div>
      ${alerts.length ? alerts.map((a) => `<p class="text-sm font-medium text-amber-500 flex gap-2"><span aria-hidden="true">⚠</span><span>${esc(a)}</span></p>`).join('') : `<p class="mut">Aucun signal d’alerte${ci.rhr ? `. FC de repos à ${ci.rhr} bpm ce matin` : ''}.</p>`}`, { cls: 'wide mid', style: '--o:7;--p:6' }),
    card('Nutrition', pill(`${t.kcal} kcal`, 'pc-only'), `<div class="flex flex-col gap-2.5 pc-only">${nut('Calories', raw.kcal, '', t.kcal)}${nut('Protéines', raw.protein, ' g', t.protein)}${nut('Pas', raw.steps, '', t.steps)}</div>
      <p class="mut phone-only">${raw.kcal > 0 ? `${fr(raw.kcal, 0)} kcal notées${raw.protein > 0 ? `, ${fr(raw.protein, 0)} g de protéines` : ''}` : `Cible : ${t.kcal} kcal et ${t.protein} g de protéines`}</p><button type="button" onclick="navigate('health')" class="btn mt-auto">${raw.kcal > 0 ? 'Compléter' : 'Saisir'}</button>`, { style: '--o:3;--p:7' }),
  ].join('');
  container.innerHTML = pageHead(phraseFor('home', today), intention ? `Cette semaine : <span dir="auto">${esc(intention)}</span>` : 'Un pas de plus aujourd’hui',
    `<span class="pc-only gap-2.5"><button type="button" onclick="openPeriodForm()" class="btn-ghost">Période spéciale</button>${next ? `<button type="button" onclick="openDay('sport', '${next.date}')" class="btn">Prochaine séance : ${whenText(next.date)}</button>` : ''}</span>`)
    + `<div class="stack">${loadBanner()}${periodBanner(today)}<div class="home-grid">${body}</div></div>`;
}
function sleepBars(ds) {
  return barsHtml(weekDays(ds).filter((d) => d <= todayISO()).map((d) => { const m = checkins[d]?.sleep_min; return { label: DAY_LETTERS[(new Date(`${d}T12:00:00`).getDay() + 6) % 7], value: m || null, text: m ? fmtSleep(m) : '—', on: d === ds }; }));
}

// ---------- SPORT ----------
function planRow(i, ds, open) {
  const t = planTargets(i); const today = todayISO();
  const status = i.done ? `<b class="text-emerald-500">✓ Faite</b>` : i.status === 'skipped' ? '<b>Sautée</b>' : i.status === 'moved' ? '<b>Déplacée</b>' : ds < today ? `<b>${isNeutralDay(ds) ? 'Non faite' : 'Manquée'}</b>` : '<b>À faire</b>';
  const editing = window.quickEditing === i.id;
  return `<details id="fold-p-${i.id}" class="fold" style="background:var(--bg-subtle);border-radius:14px;padding:0 12px" ${editing || (foldState[`p-${i.id}`] ?? open) ? 'open' : ''}><summary onclick="foldState['p-${i.id}'] = !this.parentElement.open" style="padding:8px 0;font-size:14px">
      <span class="flex flex-1 min-w-0 items-center gap-2.5"><span class="text-theme-secondary shrink-0" style="width:50px">${dayShort(ds)}</span><span class="font-semibold min-w-0">${esc(i.title)}</span></span><span class="text-xs shrink-0">${status}</span></summary>
    <div class="space-y-2 pb-3"><p class="mut">${i.when}${t ? ` · ${esc(t)}` : ''}</p>
      ${i.details ? detailsHtml(i.details) : ''}${i.note ? `<p class="mut">${esc(i.note)}</p>` : ''}
      ${i.workout ? `<p class="text-sm">Réalisé : ${workoutMeta(i.workout)}${i.workout.comment && i.workout.comment !== i.title ? `. ${esc(i.workout.comment)}` : ''}</p>` : ''}
      ${!i.done && i.status === 'planned' && editing ? quickDoneForm(i) : ''}
      <div class="flex flex-wrap items-center gap-2">${planActions(i, ds)}${editing ? '' : `<span class="ml-auto flex"><button type="button" onclick="editPlanned('${i.id}')" class="w-11 h-11 inline-flex items-center justify-center rounded-lg text-theme-secondary" aria-label="Modifier ${esc(i.title)}"><i data-lucide="pencil" class="w-4 h-4"></i></button><button type="button" onclick="deletePlanned('${i.id}')" class="w-11 h-11 inline-flex items-center justify-center rounded-lg text-theme-secondary" aria-label="Retirer ${esc(i.title)} du plan"><i data-lucide="trash-2" class="w-4 h-4"></i></button></span>`}</div>
    </div></details>`;
}
function weekPlanHtml(monday) {
  const today = todayISO(); let opened = false;
  return weekDays(monday).map((ds) => {
    const st = dayStatus(ds); const linked = new Set(st.items.map((i) => i.workout?.id));
    const rows = st.items.map((i) => { const open = !opened && !i.done && i.status === 'planned' && ds >= today; if (open) opened = true; return planRow(i, ds, open); });
    workouts.filter((w) => w.date === ds && !linked.has(w.id)).forEach((w) => rows.push(`<div class="row"><span class="flex min-w-0 items-center gap-2.5"><span class="text-theme-secondary shrink-0" style="width:50px">${dayShort(ds)}</span><span class="min-w-0"><span class="font-semibold">${sportLabel(w.type)}</span> <span class="mut">hors plan · ${workoutShort(w)}</span></span></span>
      <button type="button" onclick="deleteWorkout('${w.id}', event)" class="w-11 h-11 -mr-2 inline-flex items-center justify-center text-theme-secondary" aria-label="Supprimer cette séance"><i data-lucide="trash-2" class="w-4 h-4"></i></button></div>`));
    return rows.join('') || (!weekHasPlan(monday) ? '' : `<div class="row"><span class="flex items-center gap-2.5"><span class="text-theme-secondary" style="width:50px">${dayShort(ds)}</span><span>Repos</span></span></div>`);
  }).join('');
}
function planFormHtml(monday) {
  const today = todayISO(), ed = planEditId ? plannedSessions.find((p) => p.id === planEditId) : null;
  const date = ed ? ed.date : today >= monday && today <= fAdd(monday, 6) ? today : monday;
  const sel = (id, l, opts, v) => `<div class="field"><label for="${id}">${l}</label><select id="${id}" class="inp">${Object.entries(opts).map(([k, x]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`;
  return `<section id="plan-form" class="card" style="--o:0;scroll-margin-top:16px"><div class="card-head"><h2>${ed ? 'Modifier la séance prévue' : 'Ajouter une séance au plan'}</h2><button type="button" onclick="cancelPlanEdit()" class="min-h-[44px] px-2 mut">Fermer</button></div>
    <form onsubmit="savePlanForm(event)" class="g2">
      <div class="field"><label for="pf-date">Date</label><input type="date" id="pf-date" value="${date}" class="inp"/></div>${sel('pf-slot', 'Créneau', PLAN_SLOTS, ed ? ed.slot : 'matin')}
      ${sel('pf-type', 'Type', { Course: 'Course', Renfo: 'Musculation', 'Mobilité': 'Cardio, mobilité' }, ed ? ed.type : 'Course')}${textHtml('pf-zone', 'Zone ou allure', ed?.zone || '')}
      <div class="col-span-2">${textHtml('pf-title', 'Titre', ed?.title || '')}</div>${fieldHtml('pf-duration', 'Durée (min)', ed?.duration)}${fieldHtml('pf-km', 'Distance (km)', ed?.km, { step: '0.01' })}
      <div class="col-span-2 field"><label for="pf-details">Contenu, une étape par ligne avec un tiret</label><textarea id="pf-details" rows="4" class="inp">${esc(ed?.details)}</textarea></div>
      <button type="submit" class="btn col-span-2">${ed ? 'Enregistrer' : 'Ajouter au plan'}</button></form>
    ${!ed && weekHasPlan(monday) ? '<button type="button" onclick="clearPlanWeek()" class="min-h-[44px] text-sm font-semibold text-rose-400">Vider le plan de cette semaine</button>' : ''}</section>`;
}
function openPlanForm() { planEditId = null; planFormOpen = true; refresh(); document.getElementById('plan-form')?.scrollIntoView({ block: 'start' }); }

// Séance hors plan : rattachée à une séance prévue du même type et du même jour s'il y en a une
let savingWorkout = false;
async function addWorkout(e) {
  e.preventDefault(); if (!currentUser || savingWorkout) return;
  const ds = renderedDay, g = (id) => document.getElementById(id), date = g('w-date').value; const type = document.querySelector('input[name="w-type"]:checked').value;
  const duration = readNum('w-duration', true), km = readNum('w-km');
  if (!date || date > todayISO()) { showToast('Choisis une date passée ou aujourd’hui.'); return; }
  if (!duration && !km) { showToast('Indique la durée ou la distance.'); return; }
  savingWorkout = true;
  try {
    const { data, error } = await sb.from('workout_sessions').insert({ user_id: currentUser.id, session_date: date, sport_type: PLAN_TYPE_TO_DB[type], feeling: Number(g('w-feeling').value), comment: g('w-comment').value.trim() || null, duration_min: duration, distance_km: km }).select('id').single();
    if (error) { showToast(`Séance non enregistrée : ${esc(error.message)}`); return; }
    await linkWorkoutToPlan(date, PLAN_TYPE_TO_DB[type], data.id);
    clearDraft(ds, 'w-'); showToast('Séance ajoutée'); await syncFromSupabase();
  } catch (err) { showToast(`Séance non enregistrée : ${esc(err.message)}`); } finally { savingWorkout = false; }
}
function renderSport(container) {
  const today = todayISO(), cur = weekStart(today), monday = planWeek = planWeek || cur, sunday = fAdd(monday, 6);
  const week = workouts.filter((w) => w.date >= cur && w.date <= today), wc = weekCount(cur); const planned = { Course: 0, Renfo: 0, 'Mobilité': 0 };
  weekDays(cur).forEach((d) => sessionPlan(d).forEach((p) => { if (p.status !== 'moved') planned[p.type]++; }));
  const km = week.reduce((s, w) => s + w.km, 0), min = week.reduce((s, w) => s + w.duration, 0);
  const ring = (type, l) => { const d = week.filter((w) => w.type === type).length, goal = planned[type]; return `<div class="flex flex-col items-center gap-2 text-sm font-semibold">${ringSvg(goal ? (d / goal) * 100 : d ? 100 : 0, 80, `<span class="font-display font-bold" style="font-size:15px">${goal ? `${d} / ${goal}` : d}</span>`, 10)}${l}</div>`; };
  const from = sunday < today ? today : fAdd(sunday, 1);
  const coming = plannedSessions.filter((p) => p.date >= from && p.status === 'planned').slice(0, 3);
  const weeks = Array.from({ length: 6 }, (_, i) => { const s = fAdd(cur, -7 * (5 - i)), e = fAdd(s, 6); const n = workouts.filter((w) => w.date >= s && w.date <= e).length; return { label: dm(s), value: n, text: n, on: s === cur }; });
  const title = monday === cur ? 'Plan de la semaine' : monday === fAdd(cur, 7) ? 'Semaine prochaine' : 'Plan de la semaine';
  const next = nextPlanned(today), pc = pcMedia.matches;
  const body = !plannedAvailable ? `<p class="text-sm text-amber-500">Plan indisponible : ${esc(plannedError)}</p>` : `${weekHasPlan(monday) ? '' : '<p class="mut">Aucun plan saisi pour cette semaine.</p>'}${weekPlanHtml(monday)}`;
  const addForm = `<form id="workout-form" onsubmit="addWorkout(event)" class="space-y-3">
    <div class="g3" role="radiogroup" aria-label="Type de séance">${[['Course', 'Course'], ['Renfo', 'Muscu'], ['Mobilité', 'Cardio']].map(([k, l], i) => `<label class="choice"><input type="radio" name="w-type" value="${k}" ${i ? '' : 'checked'}/><span>${l}</span></label>`).join('')}</div>
    <div class="g2"><div class="field"><label for="w-date">Date</label><input type="date" id="w-date" value="${renderedDay}" max="${today}" required class="inp"/></div>${fieldHtml('w-duration', 'Durée (min)', '', { max: 600 })}${fieldHtml('w-km', 'Distance (km)', '', { step: '0.01', max: 100 })}
      <div class="field"><label for="w-feeling">Ressenti</label><select id="w-feeling" class="inp">${[5, 4, 3, 2, 1].map((x) => `<option value="${x}" ${x === 4 ? 'selected' : ''}>${x} / 5</option>`).join('')}</select></div></div>
    ${textHtml('w-comment', 'Commentaire (facultatif)', '')}<button type="submit" class="btn-ghost w-full">Ajouter</button></form>`;
  container.innerHTML = pageHead(phraseFor('sport', today), `Avec Matthieu et L’Ours${next ? ` · prochaine séance ${whenText(next.date)}` : ''}`, `<button type="button" onclick="openPlanForm()" class="btn-ghost">Ajouter au plan</button>`)
    + `<div class="stack">${loadBanner()}${periodBanner(today)}<div class="cols">
      <div class="col" style="--f:1.45">${planFormOpen || planEditId ? planFormHtml(monday) : ''}${card(title, `<span class="flex items-center gap-1"><button type="button" onclick="shiftPlanWeek(-1)" class="w-11 h-11 inline-flex items-center justify-center" aria-label="Semaine précédente"><i data-lucide="chevron-left" class="w-4 h-4"></i></button><button type="button" onclick="planWeek = null; refresh()" class="pill" ${monday === cur ? '' : 'aria-label="Revenir à cette semaine"'}>${dm(monday)} au ${dm(sunday)}</button><button type="button" onclick="shiftPlanWeek(1)" class="w-11 h-11 inline-flex items-center justify-center" aria-label="Semaine suivante"><i data-lucide="chevron-right" class="w-4 h-4"></i></button></span>`, `<div class="flex flex-col gap-2.5">${body}</div>`, { style: '--o:2' })}</div>
      <div class="col" style="--f:1.1">${card('Cette semaine', pill(wc.goal ? `${wc.done} sur ${wc.goal}` : 'Aucun plan'), `<div class="grid grid-cols-3">${ring('Course', 'Course')}${ring('Renfo', 'Muscu')}${ring('Mobilité', 'Cardio')}</div><p class="mut">${km ? `${fr(km)} km courus` : 'Aucune course'} · ${min ? fmtMin(min) : '0 min'} d’entraînement</p>`, { style: '--o:1' })}
        ${coming.length ? card('Prochaines séances', '', coming.map((p) => `<button type="button" onclick="openDay('sport', '${p.date}')" class="row"><span>${dayShort(p.date)}${p.slot !== 'libre' ? `, ${p.when.toLowerCase()}` : ''}</span><b>${esc(p.title)}${p.duration ? `, ${p.duration} min` : ''}</b></button>`).join(''), { style: '--o:3' }) : ''}
        ${fold('add-workout', 'Ajouter une séance hors plan', addForm, { open: pc, cls: 'card', style: '--o:4' })}</div>
      <div class="col" style="--f:.9">${fold('countdown', 'Compte à rebours', `<div class="g2">${[...MISSION.events].sort((a, b) => (a.date < b.date ? -1 : 1)).map((ev) => `<div class="rounded-xl p-3" style="background:var(--bg-subtle)"><div class="font-display font-bold text-2xl">${Math.max(0, mDays(today, ev.date))} j</div><div class="mut">${ev.label}</div></div>`).join('')}</div>`, { open: pc, cls: 'card', style: '--o:5' })}
        ${fold('weeks', 'Séances par semaine', barsHtml(weeks, 70), { open: pc, cls: 'card', style: '--o:6' })}
        ${fold('recent', 'Dernières séances', `<div class="flex flex-col gap-2">${workouts.slice(0, 10).map((w) => `<button type="button" onclick="openDayDrawer('${w.date}')" class="row"><span>${dayShort(w.date)}/${w.date.slice(5, 7)} · ${sportLabel(w.type)}</span><b>${workoutShort(w)}</b></button>`).join('') || '<p class="mut">Aucune séance.</p>'}</div>`, { cls: 'card', style: '--o:7' })}</div>
    </div></div>`;
}

// ---------- SANTÉ ET NUTRITION ----------
const NUTRITION_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'water', 'steps'];
function renderHealth(container) {
  const ds = renderedDay, today = todayISO(), raw = dailyLogs[ds]?.raw || {}, t = dayTargets(ds), ci = checkins[ds] || {}, pc = pcMedia.matches;
  const mode = periodsOn(ds).length ? periodMode(periodsOn(ds)[0]) : null; const free = mode && !mode.show.includes('nutrition'); // période : rien d'obligatoire
  const weighed = bodyComp.find((b) => b.date === ds && b.weight > 0), lw = lastWeighIn(ds), since = lw && bodyComp.find((b) => b.weight > 0 && b.date >= weekStart(ds) && b.date < lw.date);
  const lastOf = (k) => bodyComp.filter((b) => b[k] > 0 && b.date <= ds).at(-1);
  const kcalBars = weekDays(ds).map((d, i) => { const v = dailyLogs[d]?.raw?.kcal; return { label: DAY_LETTERS[i], value: v || null, text: v ? fr(v, 0).replace(/\s/g, '') : '—', on: d === ds }; });
  const sleepB = weekDays(ds).map((d, i) => { const v = checkins[d]?.sleep_min; return { label: DAY_LETTERS[i], value: v || null, text: v ? fmtSleep(v) : '—', on: d === ds }; });
  const meta = BODY_METRICS.find((m) => m.key === selectedMetric) || BODY_METRICS[0]; const showCurves = foldState.curves ?? false;
  const nutrition = `<form id="nutrition-form" onsubmit="saveDay(event, NUTRITION_KEYS, 'Nutrition enregistrée')" class="space-y-3"><div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
      ${fieldHtml('d-kcal', 'Calories (kcal)', raw.kcal, { ph: `cible ${t.kcal}` })}${fieldHtml('d-protein', 'Protéines (g)', raw.protein, { step: 'any', ph: `cible ${t.protein}` })}${fieldHtml('d-carbs', 'Glucides (g)', raw.carbs, { step: 'any', ph: `cible ${t.carbs}` })}
      ${fieldHtml('d-fat', 'Lipides (g)', raw.fat, { step: 'any', ph: `cible ${t.fat}` })}${fieldHtml('d-water', 'Eau (L)', raw.water, { step: 'any', ph: `cible ${fr(t.water)}` })}${fieldHtml('d-steps', 'Pas', raw.steps, { ph: `cible ${t.steps}`, max: 100000 })}</div>
      <p class="mut">${mode ? mode.meals : `${isFuelDay(ds) ? `Jour de sport : ${t.kcal} kcal, le supplément va aux glucides.` : `Jour sans sport : ${t.kcal} kcal.`} Protéines validées dès ${PROTEIN_MIN} g.`}</p><button type="submit" class="btn w-full">Enregistrer la nutrition</button></form>`;
  const sleep = `<form id="checkin-form" onsubmit="saveCheckin(event)" class="space-y-3"><div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
      <div>${fieldHtml('c-sleep_min', 'Sommeil (min)', ci.sleep_min, { max: 960, ph: 'ex. 450', extra: 'oninput="sleepHint(this.value)"' })}<div id="sleep-hint" class="mut">${ci.sleep_min ? `= ${fmtSleep(ci.sleep_min)}` : ''}</div></div>${fieldHtml('c-sleep_score', 'Score', ci.sleep_score, { max: 100, ph: '0 à 100' })}${fieldHtml('c-rhr', 'FC de repos', ci.rhr, { max: 150, ph: 'bpm' })}${fieldHtml('c-itb_pain', 'Genou / 10', ci.itb_pain, { max: 10, ph: '0 à 10' })}</div>
      ${textHtml('c-notes', 'Note : énergie, contexte (facultatif)', ci.notes || '')}<button type="submit" class="btn-ghost w-full">${checkins[ds] ? 'Mettre à jour' : 'Enregistrer le sommeil'}</button></form>`;
  const weight = `<div class="flex items-baseline flex-wrap gap-x-2"><span class="big">${lw ? fr(lw.weight) : '—'}</span><span class="mut">${lw ? 'kg' : 'aucune pesée'}${since ? ` · ${lw.weight - since.weight > 0 ? '+' : ''}${fr(lw.weight - since.weight).replace('-', '−')} depuis ${new Date(`${since.date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long' })}` : ''}</span></div>${weightLine()}
      ${fold('weigh', weighed ? 'Modifier la pesée' : 'Ajouter une pesée', `<div class="g2">${weighFields('q-', ds)}</div><button type="button" onclick="saveWeighIn('q-', '${ds}')" class="btn w-full mt-3">Enregistrer la pesée du ${dm(ds)}</button>`)}`;
  const tile = (k, l, u) => { const b = lastOf(k); return `<button type="button" onclick="showCurve('${k}')" class="rounded-xl p-3 text-left" style="background:var(--bg-subtle)"><div class="mut">${l}</div><div class="font-display font-bold text-lg">${b ? `${fr(b[k])}${u}` : '—'}</div></button>`; };
  const metrics = BODY_METRICS.map((m) => { const v = bodyComp.map((b) => b[m.key]).filter((x) => x > 0), last = v.at(-1), prev = v.at(-2), d = last && prev ? last - prev : null;
    return `<button type="button" onclick="showCurve('${m.key}')" aria-pressed="${m.key === selectedMetric}" class="rounded-xl p-3 text-left" style="background:var(--bg-subtle);border:2px solid ${m.key === selectedMetric ? '#ff5b23' : 'transparent'}"><div class="mut">${m.label}</div><div class="font-bold">${last ? fr(last) : '—'} ${m.unit}</div><div class="mut">${d != null ? `${d > 0 ? '+' : ''}${fr(d)}` : '&nbsp;'}</div></button>`; }).join('');
  container.innerHTML = pageHead(phraseFor('health', today), 'Santé et nutrition, avec Salim et Ziyad', dayPicker(ds), ds)
    + `<div class="stack">${loadBanner()}${periodBanner(ds)}<div class="cols">
      <div class="col" style="--f:1.5">${card('Nutrition', pill(free ? 'Facultatif' : `Cible ${t.kcal} kcal`), nutrition, { style: '--o:2' })}${card('Sommeil et récupération', checkins[ds] ? pill('Enregistré') : '', sleep, { style: '--o:1' })}</div>
      <div class="col">${fold('kcal-week', 'Calories de la semaine', barsHtml(kcalBars, 74), { open: pc, cls: 'card', style: '--o:4' })}${fold('sleep-week', 'Sommeil de la semaine', barsHtml(sleepB, 74), { open: pc, cls: 'card', style: '--o:5' })}</div>
      <div class="col">${card('Poids', lw ? pill(cap(dayLabel(lw.date))) : '', weight, { style: '--o:3' })}${card('Composition', lastOf('fat') ? pill(dm(lastOf('fat').date)) : '', `<div class="g2">${tile('fat', 'Masse grasse', ' %')}${tile('muscle', 'Muscle', ' kg')}${tile('visceral', 'Graisse viscérale', '')}${tile('water', 'Eau', ' %')}</div>`, { style: '--o:6' })}</div>
    </div>
    <details id="curves" class="fold card" ${showCurves ? 'open' : ''}><summary onclick="event.preventDefault(); foldState.curves = !${showCurves}; refresh()"><span class="fold-title">Courbes et composition</span></summary>${showCurves ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">${metrics}</div><h3 class="font-semibold mt-4 mb-2">${meta.label}${meta.unit ? ` (${meta.unit})` : ''}</h3><div class="relative h-64 sm:h-80"><canvas id="bodyChart"></canvas></div>` : ''}</details></div>`;
  if (showCurves) renderBodyChart();
}
function showCurve(k) { selectedMetric = k; const was = foldState.curves; foldState.curves = true; refresh(); if (!was) document.getElementById('curves').scrollIntoView({ block: 'start' }); }

// ---------- FOI ----------
// Ni score, ni XP, ni jour manqué compté.
function faithWeekHtml(ds) {
  const today = todayISO(), days = weekDays(ds); const late = {};
  const at = (r, c) => `style="grid-row:${r};grid-column:${c}"`;
  let cells = [...PRAYERS.map(([, l]) => l), 'Dhikr', 'Tasbih'].map((l, i) => `<span ${at(i + 2, 1)} class="self-center" >${l}</span>`).join('');
  days.forEach((d, i) => {
    const c = i + 2, raw = dailyLogs[d]?.raw, detail = dayPrayers(d), legacy = legacyPrayers(raw), future = d > today;
    cells += `<button type="button" ${at(1, c)} ${future ? 'disabled' : `onclick="setViewDay('${d}')"`} aria-label="Ouvrir ${dayLabel(d)}" class="week-day rounded-xl font-semibold ${d === ds ? 'underline underline-offset-4' : ''}">${DAY_LETTERS[i]}</button>`;
    if (legacy !== null && !prayerCount(detail)) cells += `<span style="grid-row:2 / span 5;grid-column:${c};writing-mode:vertical-rl;background:var(--track)" class="rounded-lg flex items-center justify-center">${legacy === 5 ? '5/5' : 'Pas toutes'}</span>`;
    else PRAYERS.forEach(([k, l], r) => { const st = PRAYER_STATES[detail[k]]; if (detail[k] === 'late') late[l] = (late[l] || 0) + 1;
      cells += `<span ${at(r + 2, c)} role="img" aria-label="${l}, ${dayLabel(d)} : ${st ? st.label : 'non renseigné'}" class="prayer-cell ${detail[k] || ''}">${st ? st.mark : ''}</span>`; });
    [['adhkar', 'Dhikr'], ['tasbih', 'Tasbih']].forEach(([k, l], r) => { cells += `<span ${at(r + 7, c)} role="img" aria-label="${l}, ${dayLabel(d)} : ${raw?.[k] ? 'fait' : 'non renseigné'}" class="prayer-cell ${raw?.[k] ? 'ontime' : ''}">${raw?.[k] ? '✓' : ''}</span>`; });
  });
  const top = Object.entries(late).sort((a, b) => b[1] - a[1])[0];
  return `<div class="grid gap-[5px] text-[13px]" style="grid-template-columns:58px repeat(7,minmax(0,1fr))">${cells}</div><p class="mut">Orange-rose ✓ : à l’heure · violet ↻ : plus tard · gris : non noté</p>
    ${top && top[1] >= 2 ? `<p class="text-sm">${top[0]} demande un coup de pouce cette semaine : prévois un rappel avant l’heure.</p>` : ''}`;
}
function suggestSurah(last) {
  const sel = document.getElementById('d-quran_surah'); if (!last || sel.value || !document.getElementById('d-quran_ayah').value) return;
  sel.value = last; setDraft(renderedDay, 'd-quran_surah', sel.value);
}
function markQuranRead() {
  if (spiritBlocked()) return;
  const ds = renderedDay;
  queueDay(ds, (m) => { if (!(m.reading > 0)) m.reading = targets.quranDaily; }, { done: () => { clearDraft(ds, 'd-reading'); showToast('Lecture notée'); } });
}
// Carte hadith d'avant Forge 2.0 : réapparaît si HADITHS_ENABLED repasse à true
function hadithCard() {
  const h = HADITHS_ENABLED && dailyHadiths[hadithIndex % (dailyHadiths.length || 1)]; if (!h) return '';
  return card('Hadith du jour', `<span class="flex gap-1"><button type="button" onclick="cycleHadith(-1)" class="btn-ghost" aria-label="Hadith précédent">‹</button><button type="button" onclick="cycleHadith(1)" class="btn-ghost" aria-label="Hadith suivant">›</button></span>`, `<p dir="rtl" class="font-arabic text-2xl">« ${esc(h.arabic)} »</p><p class="mut">${esc(h.topic)} · <span dir="rtl">${esc(h.source)}</span></p>`);
}
function renderFaith(container) {
  const ds = renderedDay, today = todayISO(), isToday = ds === today, monday = weekStart(ds), raw = dailyLogs[ds]?.raw || {}, d = dhikrFor(ds), pc = pcMedia.matches;
  const legacy = legacyPrayers(raw), stop = lastQuranStop(fAdd(ds, 1)), stopRaw = stop ? dailyLogs[stop].raw : null, prevStop = lastQuranStop(ds);
  const read = weekDays(ds).reduce((s, x) => s + Number(dailyLogs[x]?.raw?.reading || 0), 0), goal = targets.quranDaily;
  const intention = intentionDraft?.monday === monday ? intentionDraft.text : weekIntentions[monday] || '';
  const history = (key) => Object.keys(dailyLogs).filter((x) => dailyLogs[x].raw[key]).sort().reverse().slice(0, 6).map((x) => `<button type="button" onclick="setViewDay('${x}')" class="row" style="display:block"><span class="mut block">${cap(dayLabel(x))}</span><span dir="auto" class="block ${key === 'quran_verse' ? 'font-arabic text-lg' : ''}">${esc(dailyLogs[x].raw[key])}</span></button>`).join('');
  const verses = history('quran_verse'), thanks = history('gratitude');
  const toggle = (key, todo, done) => (raw[key] ? `<button type="button" id="t-${key}" onclick="toggleDay('${key}')" aria-pressed="true" class="btn-ghost">✓ ${done} <span class="mut font-normal">· annuler</span></button>` : `<button type="button" id="t-${key}" onclick="toggleDay('${key}')" aria-pressed="false" class="btn" style="min-width:180px">${todo}</button>`);
  const review = isToday && today >= SPIRIT_GOALS.reviewOn && goal < SPIRIT_GOALS.nextQuranMin;
  const dhikr = card('Dhikr du jour', pill(isToday ? 'Le même toute la journée' : cap(dayLabel(ds))), `<p dir="rtl" lang="ar" class="font-arabic text-center" style="font-size:${d.ar.length > 90 ? (pc ? 30 : 24) : pc ? 44 : 32}px;line-height:1.75">${d.ar}</p><p class="text-center font-semibold ${pc ? 'text-lg' : ''}">${d.fr}</p>
      <p class="mut text-center">${d.ref ? `<a href="https://sunnah.com/${d.ref}" target="_blank" rel="noopener" class="underline">${d.source}</a>` : d.source}${d.count ? ` · ${d.count}` : ''}</p><div class="flex flex-col sm:items-center">${toggle('adhkar', 'Lu', 'Lu')}</div>`, { style: '--o:2;flex:1.66 1 0' });
  const tasbih = card('Tasbih après la prière', '', `<div class="grid grid-cols-3 gap-2 lg:grid-cols-1">${TASBIH.map((a) => `<div class="row justify-center lg:justify-between flex-col lg:flex-row" style="gap:0 12px"><span dir="rtl" lang="ar" class="font-arabic text-lg" style="line-height:1.7">${a}</span><b>33 fois</b></div>`).join('')}</div>
      <p class="mut">Puis une fois : lā ilāha illa-llāh, waḥdahu lā sharīka lah, lahu-l-mulku wa lahu-l-ḥamd, wa huwa ʿalā kulli shay’in qadīr. <a href="https://sunnah.com/muslim:597a" target="_blank" rel="noopener" class="underline">Muslim 597</a></p>${toggle('tasbih', isToday ? 'Fait aujourd’hui' : 'Fait ce jour-là', 'Fait')}`, { style: '--o:3;flex:1 1 0' });
  const prayers = card(isToday ? 'Prières d’aujourd’hui' : `Prières du ${dayLabel(ds)}`, '', `${prayerButtons(ds)}${legacy !== null ? `<p class="mut">Déjà saisi : ${legacyPrayersText(legacy)}.</p>` : ''}
      <p class="mut">Une touche : à l’heure. Deux : plus tard. Trois : effacer. Objectif avec Tariq : l’Asr à l’heure, avant de t’entraîner.</p>
      ${fold('faith-week', 'Ma semaine', `<div class="space-y-2">${faithWeekHtml(ds)}</div>`, { open: pc })}`, { style: '--o:1' });
  const quran = card('Coran', pill(`${goal} min par jour`), `${stopRaw ? `<div class="row"><span>Je me suis arrêté à</span><b>${esc(quranStopText(stopRaw))}</b></div>` : '<p class="mut">Commence par Al-Fatihah, puis Al-Baqarah.</p>'}
      <div class="row"><span>${isToday ? 'Lecture du jour' : 'Lecture ce jour-là'}</span>${raw.reading > 0 ? `<b class="text-emerald-500">✓ ${raw.reading} min</b>` : `<button type="button" onclick="markQuranRead()" class="btn" style="margin-right:-8px">C’est lu, ${goal} min</button>`}</div>
      <div><div class="flex justify-between mut mb-1.5"><span>Cette semaine</span><span>${read} / ${goal * 7} min</span></div><div class="track"><i style="width:${Math.min(100, (read / (goal * 7)) * 100)}%"></i></div></div>
      ${review ? `<p class="text-sm">Si ${goal} min te semblent faciles, passe à ${SPIRIT_GOALS.nextQuranMin}. Sinon, garde ce rythme.</p><button type="button" onclick="raiseQuranGoal()" class="btn-ghost">Passer à ${SPIRIT_GOALS.nextQuranMin} min</button>` : ''}
      ${fold('quran-form', 'Noter ma lecture', `<form id="quran-form" onsubmit="saveDay(event, ['reading', 'quran_surah', 'quran_ayah', 'quran_verse'], 'Lecture enregistrée')" class="space-y-3">
        <div class="field"><label for="d-quran_surah">Sourate</label><select id="d-quran_surah" class="inp"><option value="">Non renseigné</option>${SURAHS.map(([l, ar], i) => `<option value="${i + 1}" ${raw.quran_surah === i + 1 ? 'selected' : ''}>${i + 1}. ${l} · ${ar}</option>`).join('')}</select></div>
        <div class="g2">${fieldHtml('d-quran_ayah', 'Verset', raw.quran_ayah, { max: 286, extra: `oninput="suggestSurah('${prevStop ? dailyLogs[prevStop].raw.quran_surah : ''}')"` })}${fieldHtml('d-reading', 'Minutes', raw.reading, { max: 600 })}</div>
        ${textHtml('d-quran_verse', 'Verset retenu : texte, sens ou référence', raw.quran_verse || '')}<button type="submit" class="btn w-full">Enregistrer ma lecture</button></form>`)}
      ${verses ? fold('verses', 'Versets retenus', `<div class="flex flex-col gap-2">${verses}</div>`) : ''}`, { style: '--o:4' });
  const intent = card('Intention de la semaine', '', `<form onsubmit="saveWeekIntention(event, '${monday}')" class="space-y-3"><input type="text" id="week-intention" aria-label="Intention de la semaine" maxlength="140" dir="auto" value="${esc(intention)}" placeholder="Une seule, petite et tenable" oninput="intentionDraft = { monday: '${monday}', text: this.value }" class="inp"/><button type="submit" class="btn-ghost w-full">Enregistrer</button></form>`, { style: '--o:5' });
  const grat = card('Gratitude', '', `<form onsubmit="saveDay(event, ['gratitude'], 'Gratitude enregistrée')" class="space-y-3">${`<input type="text" id="d-gratitude" aria-label="Gratitude" dir="auto" value="${esc(raw.gratitude)}" placeholder="Une ligne, pas plus" class="inp"/>`}<button type="submit" class="btn-ghost w-full">Enregistrer</button></form>${thanks ? fold('thanks', 'Lignes précédentes', `<div class="flex flex-col gap-2">${thanks}</div>`) : ''}`, { style: '--o:6' });
  container.innerHTML = pageHead(phraseFor('faith', today), 'Avec Tariq, une prière après l’autre', dayPicker(ds), ds)
    + `<div class="stack">${loadBanner()}<div class="faith"><div class="cols faith-top">${dhikr}${tasbih}</div><div class="cols"><div class="col" style="--f:1.7">${prayers}</div><div class="col" style="--f:1.05">${quran}</div><div class="col">${intent}${grat}</div></div></div>${hadithCard()}</div>`;
}

// ---------- HISTORIQUE ----------
function renderHistory(container) {
  const today = todayISO(), y = calendarMonth.getFullYear(), mo = calendarMonth.getMonth(), days = new Date(y, mo + 1, 0).getDate(), pc = pcMedia.matches;
  let cells = '<span></span>'.repeat((new Date(y, mo, 1).getDay() + 6) % 7), logged = 0, ok = 0, counted = 0, sessions = 0, km = 0;
  for (let d = 1; d <= days; d++) {
    const ds = `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, f = dayFlags(ds), past = ds <= today;
    if (f.log) logged++; if (f.log && kcalStatus(ds) !== 'none' && kcalStatus(ds) !== 'paused') counted++; if (f.kcalOk) ok++;
    sessions += f.sport.length; km += f.sport.reduce((s, w) => s + w.km, 0);
    const mode = f.neutral ? periodMode(f.periods[0]) : null; const isOn = ds === today;
    const sport = f.sport.length ? f.sport.map((w) => ({ Course: 'Course', Renfo: 'Muscu', 'Mobilité': 'Cardio' }[w.type])).join(', ') + ' ✓' : (f.plan?.items || []).filter((i) => i.status === 'planned' && !past).map((i) => ({ Course: 'Course', Renfo: 'Muscu', 'Mobilité': 'Cardio' }[i.type])).join(', ');
    cells += `<button type="button" onclick="openDayDrawer('${ds}')" aria-label="Voir le ${d}${mode ? `, ${mode.label}` : ''}${sport ? `, ${sport}` : ''}" class="min-w-0 rounded-xl text-left flex flex-col justify-between overflow-hidden ${isOn ? 'btn-primary' : mode ? 'is-late' : ''}" style="min-height:${pc ? 84 : 52}px;padding:${pc ? 9 : 6}px;${isOn || mode ? '' : 'background:var(--bg-subtle)'}">
      <span class="text-sm font-bold flex justify-between">${d}${pc ? '' : `<span aria-hidden="true">${f.sport.length ? '✓' : ''}</span>`}</span>
      ${pc ? `<span class="text-xs leading-snug">${mode ? `${mode.label.split(/[ ,]/)[0]}<br>` : ''}${sport}</span>` : `<span class="flex gap-1" aria-hidden="true">${f.log ? '<i class="w-1.5 h-1.5 rounded-full" style="background:currentColor"></i>' : ''}${!past && sport ? '<i class="w-1.5 h-1.5 rounded-full" style="border:1px solid currentColor"></i>' : ''}</span>`}</button>`;
  }
  const month = cap(calendarMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })); const near = (n) => cap(new Date(y, mo + n, 1).toLocaleDateString('fr-FR', { month: 'long' }));
  const week = weekDays(today).filter((d) => d <= today), ws = workouts.filter((w) => w.date >= week[0] && w.date <= today), xp = computeXP(), badges = computeBadges(computeStreak());
  const going = badges.filter((b) => b.need && !b.ok && b.shown), won = badges.filter((b) => b.ok), kg = badges.filter((b) => !b.need && !b.ok && b.shown);
  container.innerHTML = pageHead('Jour après jour.', 'Calendrier, badges et périodes', `<button type="button" onclick="changeMonth(-1)" class="btn-ghost">${near(-1)}</button>${y === new Date().getFullYear() && mo === new Date().getMonth() ? '' : '<button type="button" onclick="resetToTodayMonth()" class="btn-ghost">Ce mois-ci</button>'}<button type="button" onclick="changeMonth(1)" class="btn-ghost">${near(1)}</button>`)
    + `<div class="stack">${loadBanner()}<div class="cols"><div class="col" style="--f:2.2">${card(month, '', `<div class="grid grid-cols-7 gap-1.5"><span class="contents">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((x) => `<span class="mut text-center font-semibold">${x}</span>`).join('')}</span>${cells}</div>
      <p class="text-sm">${logged} jour${logged > 1 ? 's' : ''} noté${logged > 1 ? 's' : ''} · ${sessions} séance${sessions > 1 ? 's' : ''}${km ? ` · ${fr(km)} km` : ''}${counted ? ` · calories dans la cible ${ok} jour${ok > 1 ? 's' : ''} sur ${counted}` : ''}</p>
      <p class="mut">Violet : période spéciale, jour neutre. Touche un jour pour voir tout ce qui a été noté.</p>`)}</div>
      <div class="col">${card('Depuis lundi', '', row('Jours notés', `${week.filter((d) => dailyLogs[d]).length} sur ${week.length}`) + row('Séances faites', ws.length) + row('Course', `${fr(ws.filter((w) => w.type === 'Course').reduce((s, w) => s + w.km, 0))} km`))}
        ${card('Badges en cours', pill(`${xp.xp} XP`), going.map((b) => `<div class="rounded-xl px-3 py-2.5" style="background:var(--bg-subtle)"><div class="flex justify-between gap-2 text-sm font-semibold"><span>${b.label}</span><span>${b.have} / ${b.need}</span></div><div class="track mt-2"><i style="width:${(b.have / b.need) * 100}%"></i></div></div>`).join('') + (kg.length ? `<p class="mut">Prochains paliers de poids : ${kg.map((b) => b.label.toLowerCase()).join(', ')}.</p>` : ''))}
        ${won.length ? card('Badges obtenus', '', `<div class="flex flex-wrap gap-2">${won.map((b) => pill(`🏅 ${b.label}`)).join('')}</div>`) : ''}</div></div></div>`;
}

// ---------- RÉGLAGES ----------
const SETTINGS_FIELDS = [['kcal', 'Calories, repos'], ['kcalSport', 'Calories, sport'], ['protein', 'Protéines (g)'], ['carbs', 'Glucides, repos (g)'], ['fat', 'Lipides (g)'], ['water', 'Eau (L)', '0.1'], ['steps', 'Pas'], ['quranDaily', 'Coran (min par jour)']];
function renderSettings(container) {
  container.innerHTML = pageHead('Réglages', 'Thème, cibles et sauvegarde') + `<div class="cols"><div class="col">
    ${card('Thème', '', `<div class="g3">${[['system', 'Appareil'], ['light', 'Clair'], ['dark', 'Sombre']].map(([k, l]) => `<button type="button" id="th-${k}" onclick="applyTheme('${k}')" aria-pressed="${currentThemePref === k}" class="${currentThemePref === k ? 'btn' : 'btn-ghost'}" style="padding:0 6px">${l}</button>`).join('')}</div><p class="mut">« Appareil » suit le réglage clair ou sombre de ton téléphone ou de ton PC.</p>`)}
    ${card('Compte et sauvegarde', '', `<button type="button" onclick="exportBackupJSON()" class="btn-ghost">Exporter une sauvegarde</button><button type="button" onclick="openLockModal()" class="btn-ghost">Session et déconnexion</button>`)}</div>
    <div class="col" style="--f:1.6">${card('Cibles', '', `<form onsubmit="saveSettingsForm(event)" class="space-y-3"><div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">${SETTINGS_FIELDS.map(([k, l, step]) => `<div class="field"><label for="s-${k}">${l}</label><input type="number" inputmode="decimal" required min="${k === 'water' ? 0.1 : 1}" step="${step || 1}" id="s-${k}" value="${targets[k]}" class="inp"/></div>`).join('')}</div>
      <p class="mut">Les jours de sport, les calories en plus vont aux glucides. Ces cibles sont enregistrées sur cet appareil.</p><button type="submit" class="btn w-full">Enregistrer</button></form>`)}</div></div>`;
}
function saveSettingsForm(e) {
  e.preventDefault(); const next = { ...targets };
  SETTINGS_FIELDS.forEach(([k]) => { const n = readNum(`s-${k}`); if (n > 0) next[k] = n; });
  if (next.kcalSport < next.kcal) { showToast('Les calories de sport doivent être au moins égales à celles de repos.'); return; }
  targets = next; saveTargets(); showToast('Cibles enregistrées, à partir des prochaines journées');
}

// ---------- PÉRIODES ET PLUS ----------
function renderPeriods(container) {
  container.innerHTML = pageHead('Périodes spéciales', 'Un mode différent, pas un échec', `<button type="button" onclick="navigate(pcMedia.matches ? 'home' : 'more')" class="btn-ghost">Retour</button>`)
    + `<div class="stack">${loadBanner()}<div class="cols"><div class="col">${periodForm ? periodPanel() : `<button type="button" onclick="openPeriodForm()" class="btn">Ajouter une période</button>`}</div><div class="col">${card('Récentes et à venir', '', periodList())}</div></div></div>`;
}
function renderMore(container) {
  const coming = specialPeriods.filter((p) => periodMode(p) && p.end_date >= todayISO()).sort((a, b) => (a.start_date < b.start_date ? -1 : 1)).slice(0, 4);
  container.innerHTML = pageHead('Le reste', 'Tâches, historique, réglages et périodes') + `<div class="stack">${card('', '', NAV_MORE.map((n) => `<button type="button" onclick="navigate('${n.id}')" class="row"><span class="flex items-center gap-3"><i data-lucide="${n.icon}" class="w-5 h-5"></i><span><span class="block font-semibold">${n.label}</span><span class="mut">${n.sub}</span></span></span><span aria-hidden="true">›</span></button>`).join(''))}
    ${card('Périodes spéciales', '', `${coming.map((p) => row(esc(p.title || periodMode(p).label), p.start_date === p.end_date ? dm(p.start_date) : `${dm(p.start_date)} au ${dm(p.end_date)}`)).join('') || '<p class="mut">Aucune période à venir.</p>'}<button type="button" onclick="openPeriodForm()" class="btn-ghost">Ajouter une période</button><button type="button" onclick="navigate('periods')" class="min-h-[44px] text-sm font-semibold">Modifier mes périodes</button>`)}</div>`;
}
