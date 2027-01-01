// =====================================================
// FORGE — Textes : phrases de motivation et dhikr (v20)
// Tirages calculés à partir de la date : le même jour donne le même texte sur tous les appareils.
// =====================================================
// Phrases écrites par les coachs le 01/01/2027. Ce ne sont ni des versets ni des hadiths.
const PHRASES = {
  'Ensemble': [
    'Un peu meilleur qu’hier.',
    'Corps solide, cœur tranquille.',
    'Aujourd’hui suffit.',
    'Fais simple, fais-le bien.',
    'Reprendre, c’est déjà gagner.',
    'Tu construis quelqu’un de solide.',
    'Petit pas, vraie direction.',
    'Le plan est prêt, à toi de jouer.',
  ],
  'Matthieu': [
    'Cours lentement pour durer longtemps.',
    'La ligne d’arrivée se prépare en semaine.',
    'Aisance aujourd’hui, vitesse demain.',
    'Une sortie facile n’est jamais perdue.',
    'Écoute ton souffle, pas ton ego.',
    'Le semi se gagne un kilomètre à la fois.',
    'Pars doucement, finis fier.',
    'Ton souffle donne l’allure.',
    'La régularité a de bonnes jambes.',
  ],
  'L’Ours': [
    'La barre ne triche pas, toi non plus.',
    'Une répétition propre vaut mieux qu’une lourde.',
    'Repars de la salle avec encore de l’envie.',
    'La force se construit sans bruit.',
    'Bien placé, bien gainé, bien parti.',
    'Muscle gardé, graisse en moins.',
    'Solide aujourd’hui, solide dans dix ans.',
    'La technique d’abord, les kilos ensuite.',
    'Le repos fait partie de la séance.',
  ],
  'Salim': [
    'Une bonne nuit, c’est déjà une séance.',
    'Dors bien, le reste suivra.',
    'Ralentis ce soir, tu iras plus loin demain.',
    'Un jour calme est aussi un jour utile.',
    'Écoute ton corps avant qu’il hausse le ton.',
    'Respire, tu n’es pas en retard.',
    'Ta récupération travaille pour toi.',
    'Prends soin des tiens, et de toi.',
  ],
  'Ziyad': [
    'Mange assez pour avancer.',
    'Des protéines à chaque repas, de la simplicité partout.',
    'Une assiette à la fois.',
    'Un repas ne fait pas une semaine.',
    'Nourris la séance, pas la fatigue.',
    'Un verre d’eau, et on repart.',
    'Bien manger sans s’empêcher de vivre.',
    'La balance donne un chiffre, pas ta valeur.',
  ],
  'Tariq': [
    'Le cœur aussi s’entraîne.',
    'Une prière après l’autre.',
    'Commence par l’intention.',
    'Un verset aujourd’hui, un autre demain.',
    'Reviens, même après une pause.',
    'Peu, mais chaque jour.',
    'La paix du cœur avant la course du jour.',
    'Remercier, c’est déjà avancer.',
  ],
  // Phrases d'avant Forge 2.0, toujours dans le tirage de l'Accueil
  Forge: [
    'La discipline construit ce que la motivation commence.',
    'Chaque kilo perdu est une foulée gagnée.',
    'Le corps suit là où la régularité mène.',
    'Pas besoin d’être parfait. Juste présent, chaque jour.',
    'Les séances faciles bien faites préparent les jours difficiles.',
    'Aujourd’hui compte. Demain s’appuiera dessus.',
    'Force et endurance ne s’opposent pas : elles se complètent.',
    'Tu ne cours pas contre les autres. Tu cours contre ta version d’hier.',
    'Le progrès se mesure en semaines, pas en matins.',
    'Fais le travail. Les chiffres suivront.',
    'Sub 2h00 commence par une sortie en Zone 2.',
    'La constance bat l’intensité.',
  ],
};
// Coachs dont les phrases s'affichent en haut de chaque page (Accueil : toutes)
const PAGE_COACHES = { home: Object.keys(PHRASES), sport: ['Matthieu', 'L’Ours'], health: ['Salim', 'Ziyad'], faith: ['Tariq'] };

// Mélange reproductible (mulberry32 + Fisher-Yates) : même graine, même ordre
function seededOrder(n, seed) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
// Ordre d'un cycle ; si son premier élément répète le dernier du cycle d'avant, il échange sa place avec le suivant
function cycleOrder(n, seed, prevUsed = n) {
  const order = seededOrder(n, seed);
  if (order[0] === seededOrder(n, seed - 1)[prevUsed - 1]) [order[0], order[1]] = [order[1], order[0]];
  return order;
}
// Une phrase par jour ; toute la liste passe avant qu'une phrase revienne
function phraseFor(page, ds) {
  const day = Math.round(Date.parse(`${ds}T00:00:00Z`) / 86400000);
  const pick = (coaches) => { const list = coaches.flatMap((c) => PHRASES[c]); return list[cycleOrder(list.length, Math.floor(day / list.length))[day % list.length]]; };
  const home = pick(PAGE_COACHES.home);
  if (page === 'home') return home;
  const own = pick(PAGE_COACHES[page]);
  return own !== home ? own : PAGE_COACHES[page].flatMap((c) => PHRASES[c]).find((p) => p !== home); // pas la même sur deux pages
}

// Les 31 dhikr de Tariq. Le français donne le sens, ce n'est pas une traduction exacte.
// Sources vérifiées le 01/01/2027 (sunnah.com ; texte du Coran : paquet quran-json).
const DHIKR = [
  { ar: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ', fr: 'Gloire et louange à Allah', source: 'Bukhari 6405', ref: 'bukhari:6405', count: '100 fois' },
  { ar: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ', fr: 'Gloire et louange à Allah, gloire à Allah l’Immense', source: 'Bukhari 7563', ref: 'bukhari:7563', count: '' },
  { ar: 'سُبْحَانَ اللَّهِ وَالْحَمْدُ لِلَّهِ وَلَا إِلَهَ إِلَّا اللَّهُ وَاللَّهُ أَكْبَرُ', fr: 'Gloire à Allah, louange à Allah, nul dieu sauf Allah, Allah est le plus grand', source: 'Muslim 2695', ref: 'muslim:2695', count: '' },
  { ar: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ', fr: 'Nul dieu sauf Allah, seul et sans associé. À Lui la royauté et la louange, Il est capable de tout', source: 'Muslim 2691', ref: 'muslim:2691', count: '100 fois' },
  { ar: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ', fr: 'Il n’y a de force ni de puissance que par Allah', source: 'Bukhari 6384', ref: 'bukhari:6384', count: '' },
  { ar: 'أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ', fr: 'Je demande pardon à Allah et je reviens vers Lui', source: 'Bukhari 6307', ref: 'bukhari:6307', count: 'plus de 70 fois' },
  { ar: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ عَدَدَ خَلْقِهِ وَرِضَا نَفْسِهِ وَزِنَةَ عَرْشِهِ وَمِدَادَ كَلِمَاتِهِ', fr: 'Gloire et louange à Allah, autant que Ses créatures, Sa satisfaction, le poids de Son Trône et l’encre de Ses paroles', source: 'Muslim 2726', ref: 'muslim:2726a', count: '3 fois' },
  { ar: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ', fr: 'Ô Allah, prie sur Muhammad et sur sa famille (début de la formule)', source: 'Bukhari 6357', ref: 'bukhari:6357', count: '' },
  { ar: 'يَا مُقَلِّبَ الْقُلُوبِ ثَبِّتْ قَلْبِي عَلَى دِينِكَ', fr: 'Toi qui retournes les cœurs, affermis le mien dans Ta religion', source: 'Tirmidhi 2140, hasan selon lui', ref: 'tirmidhi:2140', count: '' },
  { ar: 'اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ', fr: 'Ô Allah, aide-moi à T’évoquer, à Te remercier et à bien T’adorer', source: 'Abu Dawud 1522, sahih selon al-Albani', ref: 'abudawud:1522', count: 'après chaque prière obligatoire' },
  { ar: 'اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي', fr: 'Ô Allah, Tu es Celui qui pardonne et Tu aimes pardonner, pardonne-moi', source: 'Ibn Majah 3850, sahih selon Darussalam', ref: 'ibnmajah:3850', count: '' },
  { ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَافِيَةَ فِي الدُّنْيَا وَالْآخِرَةِ', fr: 'Ô Allah, je Te demande le bien-être ici-bas et dans l’au-delà', source: 'Abu Dawud 5074, sahih selon al-Albani', ref: 'abudawud:5074', count: '' },
  { ar: 'اللَّهُمَّ اغْفِرْ لِي وَارْحَمْنِي وَاهْدِنِي وَارْزُقْنِي', fr: 'Ô Allah, pardonne-moi, fais-moi miséricorde, guide-moi et accorde-moi ma subsistance', source: 'Muslim 2697', ref: 'muslim:2697a', count: '' },
  { ar: 'رَضِيتُ بِاللَّهِ رَبًّا وَبِالْإِسْلَامِ دِينًا وَبِمُحَمَّدٍ رَسُولًا', fr: 'J’agrée Allah comme Seigneur, l’islam comme religion et Muhammad comme messager', source: 'Abu Dawud 1529, sahih selon al-Albani', ref: 'abudawud:1529', count: '' },
  { ar: 'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ', fr: 'Au nom d’Allah : avec Son nom, rien ne peut nuire sur terre ni au ciel. Il entend tout et sait tout', source: 'Tirmidhi 3388, hasan selon Darussalam', ref: 'tirmidhi:3388', count: '3 fois, matin et soir' },
  { ar: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ', fr: 'Je cherche protection par les paroles parfaites d’Allah contre le mal de ce qu’Il a créé', source: 'Muslim 2708', ref: 'muslim:2708a', count: '' },
  { ar: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا', fr: 'Ô Allah, je Te demande un savoir utile, une subsistance pure et une œuvre acceptée', source: 'Ibn Majah 925, sahih selon Darussalam', ref: 'ibnmajah:925', count: 'après Fajr' },
  { ar: 'اللَّهُمَّ مُصَرِّفَ الْقُلُوبِ صَرِّفْ قُلُوبَنَا عَلَى طَاعَتِكَ', fr: 'Ô Allah, Toi qui diriges les cœurs, dirige les nôtres vers Ton obéissance', source: 'Muslim 2655 (numérotation de sunnah.com)', ref: 'muslim:2655', count: '' },
  { ar: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْهَمِّ وَالْحَزَنِ', fr: 'Ô Allah, je cherche protection auprès de Toi contre le souci et la tristesse (début de l’invocation)', source: 'Bukhari 6369', ref: 'bukhari:6369', count: '' },
  { ar: 'حَسۡبُنَا ٱللَّهُ وَنِعۡمَ ٱلۡوَكِيلُ', fr: 'Allah nous suffit, Il est le meilleur garant', source: 'Coran 3:173', ref: '', count: '' },
  { ar: 'رَبَّنَآ ءَاتِنَا فِي ٱلدُّنۡيَا حَسَنَةٗ وَفِي ٱلۡأٓخِرَةِ حَسَنَةٗ وَقِنَا عَذَابَ ٱلنَّارِ', fr: 'Seigneur, accorde-nous un bien ici-bas et un bien dans l’au-delà, et préserve-nous du châtiment du Feu', source: 'Coran 2:201', ref: '', count: '' },
  { ar: 'رَبَّنَا لَا تُزِغۡ قُلُوبَنَا بَعۡدَ إِذۡ هَدَيۡتَنَا وَهَبۡ لَنَا مِن لَّدُنكَ رَحۡمَةًۚ إِنَّكَ أَنتَ ٱلۡوَهَّابُ', fr: 'Seigneur, ne laisse pas dévier nos cœurs après nous avoir guidés, et accorde-nous Ta miséricorde. Tu es le Donateur', source: 'Coran 3:8', ref: '', count: '' },
  { ar: 'رَبَّنَا ظَلَمۡنَآ أَنفُسَنَا وَإِن لَّمۡ تَغۡفِرۡ لَنَا وَتَرۡحَمۡنَا لَنَكُونَنَّ مِنَ ٱلۡخَٰسِرِينَ', fr: 'Seigneur, nous nous sommes fait du tort. Sans Ton pardon et Ta miséricorde, nous serons parmi les perdants', source: 'Coran 7:23', ref: '', count: '' },
  { ar: 'رَبِّ ٱجۡعَلۡنِي مُقِيمَ ٱلصَّلَوٰةِ وَمِن ذُرِّيَّتِيۚ رَبَّنَا وَتَقَبَّلۡ دُعَآءِ', fr: 'Seigneur, fais que j’accomplisse la prière, ainsi que ma descendance. Seigneur, accepte ma demande', source: 'Coran 14:40', ref: '', count: '' },
  { ar: 'رَّبِّ ٱرۡحَمۡهُمَا كَمَا رَبَّيَانِي صَغِيرٗا', fr: 'Seigneur, fais miséricorde à mes parents comme ils m’ont élevé tout petit', source: 'Coran 17:24', ref: '', count: '' },
  { ar: 'رَبِّ ٱشۡرَحۡ لِي صَدۡرِي وَيَسِّرۡ لِيٓ أَمۡرِي', fr: 'Seigneur, ouvre ma poitrine et facilite ma tâche', source: 'Coran 20:25-26', ref: '', count: '' },
  { ar: 'رَّبِّ زِدۡنِي عِلۡمٗا', fr: 'Seigneur, augmente mon savoir', source: 'Coran 20:114', ref: '', count: '' },
  { ar: 'لَّآ إِلَٰهَ إِلَّآ أَنتَ سُبۡحَٰنَكَ إِنِّي كُنتُ مِنَ ٱلظَّـٰلِمِينَ', fr: 'Nul dieu sauf Toi, gloire à Toi. J’étais parmi les injustes', source: 'Coran 21:87', ref: '', count: '' },
  { ar: 'رَّبِّ ٱغۡفِرۡ وَٱرۡحَمۡ وَأَنتَ خَيۡرُ ٱلرَّـٰحِمِينَ', fr: 'Seigneur, pardonne et fais miséricorde. Tu es le meilleur des miséricordieux', source: 'Coran 23:118', ref: '', count: '' },
  { ar: 'رَبَّنَا هَبۡ لَنَا مِنۡ أَزۡوَٰجِنَا وَذُرِّيَّـٰتِنَا قُرَّةَ أَعۡيُنٖ وَٱجۡعَلۡنَا لِلۡمُتَّقِينَ إِمَامًا', fr: 'Seigneur, fais de nos épouses et de nos descendants la joie de nos yeux, et fais de nous un guide pour les pieux', source: 'Coran 25:74', ref: '', count: '' },
  { ar: 'رَبِّ إِنِّي لِمَآ أَنزَلۡتَ إِلَيَّ مِنۡ خَيۡرٖ فَقِيرٞ', fr: 'Seigneur, j’ai grand besoin du bien que Tu feras descendre vers moi', source: 'Coran 28:24', ref: '', count: '' },
];
// Un dhikr différent chaque jour du mois, ordre remélangé chaque mois
function dhikrFor(ds) {
  const [y, m, d] = ds.split('-').map(Number);
  return DHIKR[cycleOrder(31, y * 12 + m, Number(fAdd(`${ds.slice(0, 8)}01`, -1).slice(8)))[d - 1]];
}
const TASBIH = ['سُبْحَانَ اللَّهِ', 'الْحَمْدُ لِلَّهِ', 'اللَّهُ أَكْبَرُ']; // 33 fois chacun, puis une fois DHIKR[3] (Muslim 597)
