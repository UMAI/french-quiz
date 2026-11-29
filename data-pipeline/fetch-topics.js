// fetch-topics.js — build data-pipeline/topics.json from en.wiktionary categories.
// Run where network is available:  node data-pipeline/fetch-topics.js
// Then re-run patch-data.js to merge topics into ../data.js.
'use strict';
const fs = require('fs');
const path = require('path');

const TOPICS = {
  animals: 'Category:fr:Animals',
  mammals: 'Category:fr:Mammals',
  birds: 'Category:fr:Birds',
  fish: 'Category:fr:Fish',
  insects: 'Category:fr:Insects',
  plants: 'Category:fr:Plants',
  trees: 'Category:fr:Trees',
  flowers: 'Category:fr:Flowers',
  fruits: 'Category:fr:Fruits',
  vegetables: 'Category:fr:Vegetables',
  food: 'Category:fr:Foods',
  drinks: 'Category:fr:Beverages',
  meat: 'Category:fr:Meats',
  'body parts': 'Category:fr:Body parts',
  clothing: 'Category:fr:Clothing',
  furniture: 'Category:fr:Furniture',
  transport: 'Category:fr:Transport',
  vehicles: 'Category:fr:Vehicles',
  weather: 'Category:fr:Weather',
  landforms: 'Category:fr:Landforms',
  emotions: 'Category:fr:Emotions',
  occupations: 'Category:fr:Occupations',
  family: 'Category:fr:Family',
  colors: 'Category:fr:Colors',
  numbers: 'Category:fr:Numbers',
  sports: 'Category:fr:Sports',
  music: 'Category:fr:Music',
  tools: 'Category:fr:Tools',
  buildings: 'Category:fr:Buildings',
  school: 'Category:fr:Education',
  medicine: 'Category:fr:Medicine',
  science: 'Category:fr:Sciences',
};

async function api(cat, type) {
  const url = 'https://en.wiktionary.org/w/api.php?action=query&list=categorymembers&cmtype=' + type +
    '&cmtitle=' + encodeURIComponent(cat) + '&cmlimit=500&format=json';
  let tries = 0;
  for (;;) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    let r;
    try {
      r = await fetch(url, { headers: { 'User-Agent': 'french-quiz-topic-fetch/1.0 (local quiz app)' }, signal: ctrl.signal });
    } catch (e) {
      clearTimeout(timer);
      if (tries < 5) { tries++; await new Promise(res => setTimeout(res, 3000)); continue; }
      throw new Error(cat + ': ' + e.message);
    }
    clearTimeout(timer);
    if (r.status === 429 && tries < 8) {
      const wait = Math.min(45, 2 * Math.pow(2, tries));
      await new Promise(res => setTimeout(res, wait * 1000));
      tries++;
      continue;
    }
    if (!r.ok) throw new Error(cat + ': HTTP ' + r.status);
    return (await r.json()).query.categorymembers || [];
  }
}

async function fetchCategory(cat) {
  // direct page members only (subcategory crawling gets rate-limited; keep it simple)
  const members = await api(cat, 'page');
  return members.filter(m => m.ns === 0).map(m => m.title);
}

async function main() {
  // resume: keep already-fetched topics and skip labels recorded as done
  const outPath = path.join(__dirname, 'topics.json');
  const progPath = path.join(__dirname, 'topics.progress.json');
  let map = {};
  if (fs.existsSync(outPath)) map = JSON.parse(fs.readFileSync(outPath, 'utf8'));
  const done = new Set(fs.existsSync(progPath) ? JSON.parse(fs.readFileSync(progPath, 'utf8')) : []);
  for (const [label, cat] of Object.entries(TOPICS)) {
    if (done.has(label)) { console.log(label.padEnd(12), 'cached'); continue; }
    try {
      const members = await Promise.race([
        fetchCategory(cat),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 60000)),
      ]);
      for (const w of members) {
        if (!map[w]) map[w] = [];
        if (!map[w].includes(label)) map[w].push(label);
      }
      done.add(label);
      fs.writeFileSync(progPath, JSON.stringify([...done]));
      fs.writeFileSync(outPath, JSON.stringify(map));
      console.log(label.padEnd(12), members.length, 'members');
    } catch (e) {
      console.log(label.padEnd(12), 'FAILED:', e.message);
    }
    await new Promise(r => setTimeout(r, 1200));
  }
  fs.writeFileSync(outPath, JSON.stringify(map));
  console.log('wrote', outPath, '—', Object.keys(map).length, 'words tagged,', done.size, '/', Object.keys(TOPICS).length, 'topics fetched');
}
main();
