// =====================================================
// FORGE — Module PÉRIODES v12
// Périodes spéciales (table special_periods) : un mode différent, pas un échec.
// À charger APRÈS app.js et AVANT mission.js.
// Ajouter un mode = ajouter une entrée ici. Une catégorie sans mode est seulement affichée, sans effet sur les règles.
// =====================================================
const PERIOD_MODES = {
  work_trip: {
    label: 'Déplacement pro', icon: 'briefcase', away: true, weighPause: 3, show: ['sport'],
    meals: 'Sans calcul : une source de protéines et des légumes à chaque repas.',
    sport: '1 ou 2 séances courtes de 20 à 30 min, course facile ou salle.',
    track: 'Sommeil et séances.',
  },
  vacation: {
    label: 'Vacances, famille', icon: 'sun', away: true, weighPause: 3, show: [],
    meals: 'Sans calcul : mange à ta faim, une assiette, sans te resservir par habitude.',
    sport: 'Marche et plaisir, rien d’obligatoire.',
    track: 'Sommeil. Le reste est libre.',
  },
  fast: {
    label: 'Jeûne choisi', icon: 'hourglass', away: false, weighPause: 1, show: ['nutrition'],
    meals: 'Presque autant que d’habitude, entre l’iftar et le suhoor. Pense à boire.',
    sport: 'Repos ou séance facile. Jamais d’intensité ni de sortie longue.',
    track: 'Sommeil, énergie (note récup), eau, protéines si possible.',
    safety: 'En cas de malaise, romps le jeûne.',
  },
};
const PERIOD_ALIASES = { travel: 'vacation' }; // catégorie d'avant la v12
const PERIOD_MAX_DAYS = 60;   // au-delà, probable erreur de date : les alertes resteraient coupées
const EASY_RETURN = { minAbsence: 5, days: 3 }; // après 5 jours d'absence ou plus, 3 jours faciles

let periodForm = null; // { id, mode, start, end, title } : formulaire ouvert, conservé si la vue est recréée
let periodSaving = false;

// ---------- Règles ----------
const periodModeId = (p) => { const id = PERIOD_ALIASES[p.category] || p.category; return Object.hasOwn(PERIOD_MODES, id) ? id : null; };
const periodMode = (p) => PERIOD_MODES[periodModeId(p)] || null;
// Périodes actives ce jour-là. Le jeûne passe en premier : ses consignes de sécurité priment.
function periodsOn(ds) {
  return specialPeriods.filter((p) => periodMode(p) && p.start_date <= ds && p.end_date >= ds)
    .sort((a, b) => (periodModeId(b) === 'fast') - (periodModeId(a) === 'fast'));
}
const isNeutralDay = (ds) => periodsOn(ds).length > 0;
const isAwayDay = (ds) => periodsOn(ds).some((p) => periodMode(p).away);
// Pesée en pause : pendant la période, puis 3 jours après un retour ou le lendemain d'un jeûne
function weighPaused(ds) {
  return specialPeriods.some((p) => { const m = periodMode(p); return m && ds >= p.start_date && ds <= fAdd(p.end_date, m.weighPause); });
}
function nextWeighDate(ds) { let d = ds; while (weighPaused(d)) d = fAdd(d, 1); return d; }
// Reprise : null, ou { away, easyUntil }. Des périodes qui se suivent comptent comme une seule absence.
function periodReturn(ds) {
  if (isNeutralDay(ds)) return null;
  for (let i = 1; i <= EASY_RETURN.days; i++) {
    const end = fAdd(ds, -i);
    if (!isAwayDay(end)) continue;
    let n = 0; while (isAwayDay(fAdd(end, -n))) n++;
    return { away: true, easyUntil: n >= EASY_RETURN.minAbsence ? fAdd(end, EASY_RETURN.days) : null };
  }
  return isNeutralDay(fAdd(ds, -1)) ? { away: false, easyUntil: null } : null;
}

// ---------- Bandeau (Mission et Quotidien) ----------
const periodRange = (p) => (p.start_date === p.end_date ? formatShortDateFR(p.start_date) : `${formatShortDateFR(p.start_date)} → ${formatShortDateFR(p.end_date)}`);
function periodBanner(ds) {
  const active = periodsOn(ds);
  if (active.length) {
    const line = (l, t) => `<p class="text-sm text-theme-secondary"><span class="font-semibold text-theme-primary">${l} :</span> ${t}</p>`;
    return active.map((p) => { const m = periodMode(p);
      const todo = periodModeId(p) === 'fast' ? dayStatus(ds).items.filter((i) => !i.done && i.status === 'planned') : [];
      return `<section class="surface rounded-3xl p-5 space-y-2" data-period-banner>
        <div class="flex items-start gap-3"><i data-lucide="${m.icon}" class="w-5 h-5 mt-0.5 shrink-0 text-violet-500"></i>
          <div class="min-w-0"><h2 class="font-semibold text-theme-primary">${m.label}</h2><p class="text-xs text-theme-muted break-words">${p.title && p.title !== m.label ? `${esc(p.title)} · ` : ''}${periodRange(p)}</p></div></div>
        ${line('Repas', m.meals)}${line('Sport', m.sport)}${line('On suit', m.track)}
        ${m.safety ? `<p class="text-sm font-semibold text-theme-primary">${m.safety}</p>` : ''}
        ${todo.length ? `<div class="surface-subtle rounded-2xl p-3 space-y-2"><p class="text-sm text-theme-primary">Prévu ce jour : ${todo.map((i) => esc(i.label)).join(', ')}. Si c’est dur ou long, déplace la séance.</p>
          <button type="button" onclick="openPlanWeek('${ds}')" class="min-h-[44px] px-4 rounded-full surface-subtle text-sm font-semibold text-theme-primary">Voir le plan</button></div>` : ''}
        <p class="text-xs text-theme-muted">Jour neutre : aucun point perdu, série conservée.</p></section>`; }).join('');
  }
  const back = periodReturn(ds);
  if (!back) return '';
  const weigh = nextWeighDate(ds);
  return `<section class="surface rounded-3xl p-5 space-y-2" data-period-return>
    <h2 class="font-semibold text-theme-primary">${back.away ? 'Content de te retrouver' : 'Lendemain de jeûne'}</h2>
    <p class="text-sm text-theme-secondary">On reprend le plan normal. Rien à rattraper : ni séances en plus, ni calories réduites.</p>
    ${back.easyUntil ? `<p class="text-sm text-theme-primary font-semibold">Séances faciles jusqu’au ${dayLabel(back.easyUntil)} inclus.</p>` : ''}
    ${weigh !== ds ? `<p class="text-sm text-theme-secondary">Pesée à partir du ${dayLabel(weigh)}.</p>` : ''}</section>`;
}
function openPlanWeek(ds) { planWeek = weekStart(ds); navigate('sport'); }

// ---------- Déclaration (Quotidien) ----------
function openPeriodForm(id) {
  const p = id ? specialPeriods.find((x) => String(x.id) === String(id)) : null; const ds = selectedDailyDate || todayISO();
  periodForm = p ? { id: p.id, mode: periodModeId(p), start: p.start_date, end: p.end_date, title: p.title === periodMode(p).label ? '' : p.title }
    : { id: null, mode: 'work_trip', start: ds, end: ds, title: '' };
  refresh(); document.getElementById('period-panel')?.scrollIntoView({ block: 'start' });
}
function closePeriodForm() { periodForm = null; refresh(); }
function setPeriodField(key, value) {
  if (!periodForm) return;
  const f = periodForm; const single = f.start === f.end; f[key] = value;
  // La fin suit le début tant que la période dure un jour, ou si elle passerait avant le début
  if (key === 'start' && value && (single || f.end < value)) { f.end = value; document.getElementById('pp-end').value = value; }
}
function periodPanel() {
  if (!periodForm) return '';
  const f = periodForm; const today = todayISO(); const inp = 'w-full mt-1 px-3 min-h-[44px] rounded-xl surface-subtle text-theme-primary text-sm';
  const coming = specialPeriods.filter((p) => p.end_date >= fAdd(today, -30)).sort((a, b) => (a.start_date < b.start_date ? -1 : 1));
  const row = (p) => { const m = periodMode(p); const name = esc(p.title || m?.label);
    return `<div class="surface-subtle rounded-2xl p-3 flex items-center justify-between gap-2"><div class="min-w-0"><div class="text-sm font-semibold text-theme-primary break-words">${name}</div><div class="text-xs text-theme-secondary">${m ? (p.title !== m.label ? `${m.label} · ` : '') : 'Affichage seul · '}${periodRange(p)}</div></div>
      ${m ? `<div class="flex shrink-0"><button type="button" onclick="openPeriodForm('${p.id}')" class="w-11 h-11 flex items-center justify-center rounded-xl text-theme-secondary" aria-label="Modifier ${name}"><i data-lucide="pencil" class="w-4 h-4"></i></button>
      <button type="button" onclick="deletePeriod('${p.id}')" class="w-11 h-11 flex items-center justify-center rounded-xl text-theme-secondary" aria-label="Supprimer ${name}"><i data-lucide="trash-2" class="w-4 h-4"></i></button></div>` : ''}</div>`; };
  return `<section id="period-panel" class="surface rounded-3xl p-5 sm:p-6 space-y-4 scroll-mt-24">
    <div class="flex items-center justify-between gap-2"><h2 class="font-semibold text-theme-primary">${f.id ? 'Modifier la période' : 'Nouvelle période spéciale'}</h2><button type="button" onclick="closePeriodForm()" class="min-h-[44px] px-3 text-sm text-theme-secondary">Fermer</button></div>
    <form onsubmit="savePeriod(event)" class="space-y-3">
      <div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Mode">${Object.entries(PERIOD_MODES).map(([k, m]) => `<label class="cursor-pointer"><input type="radio" name="pp-mode" value="${k}" ${f.mode === k ? 'checked' : ''} onchange="setPeriodField('mode', this.value)" class="peer sr-only"/><span class="h-full min-h-[64px] flex flex-col items-center justify-center text-center gap-1 px-1 py-2 rounded-xl surface-subtle text-xs text-theme-secondary peer-checked:ring-2 peer-checked:ring-emerald-500 peer-checked:text-theme-primary peer-checked:font-semibold peer-focus-visible:ring-2"><i data-lucide="${m.icon}" class="w-4 h-4"></i>${m.label}</span></label>`).join('')}</div>
      <div class="grid grid-cols-2 gap-3">
        <div class="min-w-0"><label for="pp-start" class="text-xs text-theme-secondary">Premier jour</label><input type="date" required id="pp-start" value="${f.start}" onchange="setPeriodField('start', this.value)" class="${inp}"/></div>
        <div class="min-w-0"><label for="pp-end" class="text-xs text-theme-secondary">Dernier jour</label><input type="date" required id="pp-end" value="${f.end}" onchange="setPeriodField('end', this.value)" class="${inp}"/></div>
      </div>
      <div><label for="pp-title" class="text-xs text-theme-secondary">Nom (facultatif)</label><input type="text" maxlength="60" id="pp-title" value="${esc(f.title)}" oninput="setPeriodField('title', this.value)" class="${inp}"/></div>
      <button type="submit" class="w-full min-h-[44px] rounded-full btn-primary text-sm font-semibold">${f.id ? 'Enregistrer la période' : 'Ajouter la période'}</button>
    </form>
    ${coming.length ? `<div class="space-y-2"><h3 class="text-xs text-theme-secondary">Périodes récentes et à venir</h3>${coming.map(row).join('')}</div>` : ''}</section>`;
}
function periodError(f) {
  if (!PERIOD_MODES[f.mode] || !f.start || !f.end) return 'Mode et dates requis.';
  if (f.end < f.start) return 'Le dernier jour est avant le premier.';
  if (f.end > fAdd(f.start, PERIOD_MAX_DAYS - 1)) return `Période de plus de ${PERIOD_MAX_DAYS} jours : vérifie les dates.`;
  const clash = specialPeriods.find((p) => String(p.id) !== String(f.id) && periodModeId(p) === f.mode && p.start_date <= f.end && p.end_date >= f.start);
  return clash ? `Déjà noté : ${clash.title}, ${periodRange(clash)}. Modifie cette période.` : '';
}
function periodsBlocked() {
  if (!currentUser || periodSaving) return true;
  if (loadErrors.periods) { showToast('Périodes non chargées : enregistrement bloqué. Réessaie.'); return true; }
  return false;
}
async function savePeriod(e) {
  e.preventDefault(); if (!periodForm || periodsBlocked()) return;
  const f = { ...periodForm }; const err = periodError(f);
  if (err) { showToast(esc(err)); return; }
  const row = { title: f.title.trim() || PERIOD_MODES[f.mode].label, start_date: f.start, end_date: f.end, category: f.mode };
  periodSaving = true;
  try {
    const { error } = f.id ? await sb.from('special_periods').update(row).eq('id', f.id)
      : await sb.from('special_periods').insert({ user_id: currentUser.id, ...row });
    if (error) { showToast(`Période non enregistrée : ${esc(error.message)}`); return; }
    periodForm = null; showToast('Période enregistrée'); await syncFromSupabase();
  } finally { periodSaving = false; }
}
async function deletePeriod(id) {
  const p = specialPeriods.find((x) => String(x.id) === String(id));
  if (!p || periodsBlocked() || !confirm(`Supprimer la période « ${p.title} » ? Tes données de ces jours sont conservées.`)) return;
  periodSaving = true;
  try {
    const { error } = await sb.from('special_periods').delete().eq('id', p.id);
    if (error) { showToast(`Période non supprimée : ${esc(error.message)}`); return; }
    if (String(periodForm?.id) === String(id)) periodForm = null;
    showToast('Période supprimée'); await syncFromSupabase();
  } finally { periodSaving = false; }
}
