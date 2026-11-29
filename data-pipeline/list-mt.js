// list-mt.js — dump all entries whose prompt is MT-sourced (no usable WikDict row)
// to data-pipeline/mt-fallbacks.txt, non-verbs first then verbs by frequency.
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
const cleanList = list => list.split('|').map(s => stripQ(s.trim())).filter(s => s && s.length <= 30);
const isVerb = it => /^(VER|AUX)\b/.test(it.pos);

function hasWikdict(it) {
  const rows = byWord.get(it.fr) || [];
  if (!rows.length) return false;
  if (!isVerb(it)) return rows.some(r => cleanList(r.trans_list || '').length > 0);
  for (const r of rows) {
    const g = (r.sense || '').trim();
    const list = cleanList(r.trans_list || '');
    if (!list.length) continue;
    if (g && isVerbGloss(g)) return true;
    if (!g) return true; // root link row
  }
  return false;
}

function main() {
  const src = fs.readFileSync(DATA, 'utf8');
  const words = JSON.parse(src.slice(src.indexOf('=') + 1).replace(/;\s*$/, ''));
  const mt = words.filter(it => !hasWikdict(it));
  const nonVerbs = mt.filter(it => !isVerb(it)).sort((a, b) => b.freq - a.freq);
  const verbs = mt.filter(isVerb).sort((a, b) => b.freq - a.freq);
  const lines = [
    '# MT-fallback prompts (no usable WikDict row): ' + mt.length,
    '# non-verbs: ' + nonVerbs.length + ', verbs: ' + verbs.length, '',
    '## NON-VERBS', ...nonVerbs.map(x => x.fr + ' => ' + x.en + '  [' + x.pos + ' ' + x.freq + ']'),
    '', '## VERBS', ...verbs.map(x => x.fr + ' => ' + x.en + '  [' + x.freq + ']'),
  ];
  fs.writeFileSync(path.join(__dirname, 'mt-fallbacks.txt'), lines.join('\n'));
  console.log('MT fallbacks:', mt.length, '(non-verbs', nonVerbs.length + ', verbs', verbs.length + ')');
  console.log('wrote data-pipeline/mt-fallbacks.txt');
}
main();
