// review-translations.js — re-derive every English prompt from the WikDict
// SQLite dump (offline, no MT) and write data-pipeline/auto-en.json with the
// entries whose prompt should change. patch-data.js applies this map (its
// hand-written OVERRIDE still wins).
//
// Usage: node data-pipeline/review-translations.js [fr-en.sqlite3] [Lexique383.tsv]
'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB = process.argv[2] || '/tmp/fr-en.sqlite3';
const TSV = process.argv[3] || '/tmp/Lexique383/Lexique383/Lexique383.tsv';
const DATA = path.join(__dirname, '..', 'data.js');

const db = new DatabaseSync(DB, { readOnly: true });
const byWord = new Map();
for (const r of db.prepare('SELECT sense_num, sense, trans_list, is_good, written_rep, score FROM translation').all()) {
  if (!byWord.has(r.written_rep)) byWord.set(r.written_rep, []);
  byWord.get(r.written_rep).push(r);
}
for (const ws of byWord.values())
  ws.sort((a, b) => (b.score - a.score) || (b.is_good - a.is_good) || String(a.sense_num || '').localeCompare(String(b.sense_num || '')));

// French infinitives (Lexique lemmas tagged VER) for verb-sense detection
const frInf = new Set();
for (const line of fs.readFileSync(TSV, 'utf8').split('\n').slice(1)) {
  const c = line.split('\t');
  if (c[3] === 'VER' && c[2]) frInf.add(c[2].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
}
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const isVerbGloss = g => {
  const rest = g.replace(/^(?:se |s')/i, '').replace(/^[^a-zà-ÿ]+/i, '');
  const first = rest.split(/[\s,]/)[0].replace(/[’'].*$/, '');
  return !!first && frInf.has(norm(first));
};
const stripQ = t => t.replace(/^\([^)]{0,30}\)\s*/i, '').trim();
const cleanList = list => list.split('|').map(s => stripQ(s.trim())).filter(s => s && s.length <= 30 && !/^(the |a )?[0-9]+$/.test(s));
const isVerb = it => /^(VER|AUX)\b/.test(it.pos);

function wikEn(it) {
  const rows = byWord.get(it.fr) || [];
  const cands = [];
  for (const r of rows) for (const t of cleanList(r.trans_list || '')) if (!cands.includes(t)) cands.push(t);
  if (!isVerb(it)) {
    const lower = cands.filter(c => /^[a-z][a-z'À-ſ -]*$/.test(c));
    const single = lower.filter(c => !c.includes(' '));
    let en = single[0] || lower[0] || cands.find(c => !c.includes(it.fr)) || cands[0];
    if (!en || norm(en) === norm(it.fr)) return null; // no usable WikDict entry → keep MT
    return en;
  }
  // verb: prefer candidates from verb senses, then single-word root link
  const out = [], root = [];
  for (const r of rows) {
    const g = (r.sense || '').trim();
    for (const t of cleanList(r.trans_list || '')) {
      if (g && isVerbGloss(g)) { if (!out.includes(t)) out.push(t); }
      else if (!g) { if (!root.includes(t)) root.push(t); }
    }
  }
  const ok = c => c !== it.fr && !/[A-Z]/.test(c);
  const v = out.filter(ok);
  if (v.length) return 'to ' + v[0].replace(/^to /i, '');
  const single = root.filter(c => ok(c) && !c.includes(' '));
  if (single.length) return 'to ' + single[0].replace(/^to /i, '');
  return null; // keep MT fallback
}

function main() {
  const src = fs.readFileSync(DATA, 'utf8');
  const words = JSON.parse(src.slice(src.indexOf('=') + 1).replace(/;\s*$/, ''));
  const auto = {};
  let changed = 0, kept = 0;
  for (const it of words) {
    const en = wikEn(it);
    if (en && norm(en) !== norm(it.en.replace(/\s*\([^)]*\)\s*$/, ''))) {
      auto[it.fr] = en;
      changed++;
    } else kept++;
  }
  const out = path.join(__dirname, 'auto-en.json');
  fs.writeFileSync(out, JSON.stringify(auto, null, 1));
  console.log('entries:', words.length, '| would change:', changed, '| keep current/MT:', kept);
  console.log('wrote', out);
  // print a sample for eyeballing
  const sample = Object.entries(auto).slice(0, 60);
  for (const [fr, en] of sample) console.log(' ', fr, '=>', en);
}
main();
