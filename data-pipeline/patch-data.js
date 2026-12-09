// patch-data.js — one-shot data-quality pass over data.js.
// Run: node data-pipeline/patch-data.js
// Reads ../data.js, applies overrides / drops / twin-merging, writes it back.
// Idempotent: safe to re-run.
'use strict';
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data.js');

// Hand-checked closed-class / function-word primaries (WikDict score ranking
// picks a wrong sense for these high-frequency words).
const OVERRIDE = {
  de: 'of', du: 'of the', des: 'of the', pas: 'not', ne: 'not',
  en: 'in', dans: 'in', sur: 'on', avec: 'with', sans: 'without',
  ou: 'or', mais: 'but', et: 'and', car: 'because', donc: 'so', ni: 'nor', or: 'or',
  que: 'that', qui: 'who', quoi: 'what', dont: 'whose', où: 'where',
  quand: 'when', comment: 'how', pourquoi: 'why', combien: 'how much',
  ça: 'it', est: 'is', a: 'has', pouvoir: 'to be able', plus: 'more', moins: 'less',
  très: 'very', bien: 'well', mal: 'badly', ici: 'here', voilà: 'here is',
  alors: 'then', ainsi: 'thus', tout: 'all', tous: 'all', rien: 'nothing',
  quelque: 'some', chaque: 'each', même: 'same', autre: 'other',
  autour: 'around', 'sécu': 'security (slang)', info: 'information (slang)', renseignement: 'information (intelligence)', rejoindre: 'to rejoin', virer: 'to transfer',
  dîner: 'to dine', fier: 'to rely on', parvenu: 'upstart (nouveau riche)', sauf: 'except',
  protocole: 'protocol', élire: 'to elect', composer: 'to compose', reporter: 'to postpone',
  reconduire: 'to renew', rassasier: 'to satiate', 'se ficher': 'to not care', débiter: 'to sell', voltiguer: 'to flutter',
  action: 'action', // not the financial "share" — that's the homograph trap
  sentir: 'to feel', ressentir: 'to feel', // merged: one "to feel" row, alts cover both
  retrouver: 'to find again', // redécouvrir isn't in the top-frequency list
};

// Entries that are pure noise (MT noun-junk with no usable sense).
const DROP = new Set(['dealer', 'ficher', 'coltiner', 'sataner', 'gaber', 'tringler', 'vouvoyer', 'gauler', 'banner']);

// MT-fallback review (data-pipeline/mt-fallbacks.txt): wrong MT prompts of real
// words get a hand-checked prompt; pure noise tokens are dropped.
const OVERRIDE_MT = {
  aux: 'to the', paré: 'dressed',
  bonnir: 'to improve', jaffer: 'to stuff oneself', river: 'to rivet',
  charrier: 'to cart', martiner: 'to hammer', fourguer: 'to flog', rafer: 'to grab',
  gourer: 'to fool', biler: 'to annoy', terrer: 'to bury', voiturer: 'to drive',
  minuter: 'to time', ferrer: 'to shoe', chopper: 'to nick', chambrer: 'to lodge',
  crécher: 'to board', fringuer: 'to dress (slang)', goinfrer: 'to stuff oneself',
  raquer: 'to pay up', urger: 'to urge', hutter: 'to hit', déjanter: 'to unhinge',
  tapiner: 'to solicit', canarder: 'to shoot', quadriller: 'to grid',
  endosser: 'to take on', piger: 'to get (slang)', coffrer: 'to nab',
  boumer: 'to succeed (slang)', 'se faire rouspéter': 'to get scolded',
  'se laisser faire': 'to be pushed around', 'se fier': 'to trust',
  'se casser': 'to leave (slang)', secours: 'help',
  'se formaliser': 'to take offense', éprendre: 'to fall in love with',
  aliter: 'to confine to bed', 'se bidonner': 'to laugh a lot', verser: 'to pour',
};
// specific alternates to strip from merged rows (slang clippings etc.)
const ALT_DROP = { stupide: ['stup'], eux: ['leu', 'leur'] };
const DROP_MT = new Set(['pissou', 'fra', 'mou,mol', 'est-ce-que', 'dine', 'tantouze', 'nique', 'gouin',
  'zozo', 'gnon', 'tain', 'ars', 'gon', 'sil', 'der', 'titi', 'papet', 'liston', 'collignon', 'daya',
  'ana', 'mino', 'anda', 'gugusse', 'derche', 'vioque', 'barjo', 'mariolle', 'fortiche', 'boniche',
  'taulier', 'ripoux', 'ducon', 'com', 'ya', 'cm', 'mm', 'pa', 'da', 'gi', 'cosmo', 'multi', 'let',
  'off', 'nada', 'pence', 'lei', 'gille', 'messer', 'amaro', 'escudo', 'doña', 'pongo']);

// articles/determiners removed on request
const DROP_ART = new Set(['le', 'la', 'les', 'un', 'une', 'du', 'des', 'au', 'aux']);

// conjugated verb forms (Lexique ortho != lemme, tagged VER/AUX) are not infinitives.
// Vendored list (committed); regenerate from Lexique383 TSV if it ever changes.
const CONJUGATED = new Set(
  fs.readFileSync(path.join(__dirname, 'conjugated.txt'), 'utf8').split('\n').filter(Boolean)
);



const STYLE = new Set(['dated', 'informal', 'slang', 'pejorative', 'literary', 'figurative', 'euphemism', 'ironic', 'vulgar', 'formal', 'colloquial']);
const stripHint = e => e.replace(/\s*\([^)]*\)\s*$/, '');
const hintOf = e => { const m = e.match(/\(([^)]*)\)\s*$/); return m ? m[1] : null; };

function main() {
  const src = fs.readFileSync(DATA, 'utf8');
  const words = JSON.parse(src.slice(src.indexOf('=') + 1).replace(/;\s*$/, ''));

  // 1. drop junk, 2. overrides, 3. strip internal vcands field
  let items = words.filter(x => !DROP.has(x.fr) && !DROP_MT.has(x.fr) && !DROP_ART.has(x.fr)
    && !(CONJUGATED.has(x.fr) && !OVERRIDE[x.fr] && !OVERRIDE_MT[x.fr]));
  // 2a. auto-derived prompts from review-translations.js (WikDict-based); hand OVERRIDE wins
  const autoPath = path.join(__dirname, 'auto-en.json');
  const AUTO = fs.existsSync(autoPath) ? JSON.parse(fs.readFileSync(autoPath, 'utf8')) : {};
  for (const it of items) {
    if (AUTO[it.fr]) it.en = AUTO[it.fr];
    if (OVERRIDE_MT[it.fr]) it.en = OVERRIDE_MT[it.fr];
    if (OVERRIDE[it.fr]) {
      it.en = OVERRIDE[it.fr];
      // re-prompted rows (e.g. "security (slang)") must not merge back into the plain prompt
      if (/\(/.test(it.en)) it.noMerge = true;
    }
    delete it.vcands;
  }

  // 3b. topic tags from fetch-topics.js output (if present)
  const topicsPath = path.join(__dirname, 'topics.json');
  if (fs.existsSync(topicsPath)) {
    const topicMap = JSON.parse(fs.readFileSync(topicsPath, 'utf8'));
    for (const it of items) {
      const t = topicMap[it.fr];
      if (t && t.length) it.topics = t;
      else delete it.topics;
    }
  }

  // 4. merge same-English twins into one row with multiple accepted French
  //    answers (alt). Style-qualified rows (informal/dated/…) stay separate.
  //    Existing alt members are re-expanded so re-running is idempotent.
  const expanded = [];
  for (const it of items) {
    const hint = hintOf(it.en);
    const base = stripHint(it.en).trim();
    expanded.push({ fr: it.fr, en: base, hint, freq: it.freq || 0, pos: it.pos, style: STYLE.has(hint), topics: it.topics, noMerge: it.noMerge });
    for (const a of (it.alt || [])) expanded.push({ fr: a, en: base, hint, freq: -1, pos: it.pos, style: STYLE.has(hint) });
    delete it.alt;
  }
  const groups = new Map();
  for (const it of expanded) {
    const key = it.noMerge ? '§' + it.fr
      : (it.style ? it.en + ' [' + it.hint + ']' : it.en).toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  const merged = [];
  let altCount = 0;
  for (const g of groups.values()) {
    g.sort((a, b) => (b.freq || 0) - (a.freq || 0));
    const head = g[0];
    const en = head.style || head.noMerge ? head.en + ' (' + head.hint + ')' : head.en;
    const row = { fr: head.fr, en, pos: head.pos, freq: head.freq };
    if (head.topics) row.topics = head.topics;
    if (g.length > 1) {
      const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[œæ]/g, c => c === 'œ' ? 'oe' : 'ae').replace(/[\s'’-]/g, '');
      // alternates must be real standalone words: not conjugated forms, junk, articles
      row.alt = g.slice(1).map(x => x.fr).filter(a => norm(a) !== norm(head.fr)
        && !CONJUGATED.has(a) && !DROP_MT.has(a) && !DROP_ART.has(a) && !DROP.has(a)
        && !(ALT_DROP[head.fr] || []).includes(a));
      if (!row.alt.length) delete row.alt;
      else altCount += row.alt.length;
    }
    merged.push(row);
  }
  merged.sort((a, b) => (b.freq || 0) - (a.freq || 0));

  // 5. hint polish: nothing left except style hints, which are already clean.

  const header =
    '// Word list based on Lexique383 (http://www.lexique.org) + WikDict/Wiktionary fr-en (http://www.wikdict.com),\n' +
    '// both CC BY-SA 4.0 — see CREDITS.md. Derived work, licensed CC BY-SA 4.0.\n' +
    '// Verbs as "to <verb>". Rows sharing an English prompt accept all listed French spellings\n' +
    '// (item.alt). Same-word pairs kept intentionally. Regenerate/patch via data-pipeline/patch-data.js.\n';
  fs.writeFileSync(DATA, header + 'window.QUIZ_WORDS = ' + JSON.stringify(merged) + ';\n');
  console.log('entries:', merged.length, '(was', words.length + ') | merged away:', altCount, '| alts on rows:', merged.filter(x => x.alt).length);
}
main();
