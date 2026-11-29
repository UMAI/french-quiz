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
  drinks: 'Category:fr:Drinks',
  meat: 'Category:fr:Meat',
  'body parts': 'Category:fr:Body parts',
  clothing: 'Category:fr:Clothing',
  furniture: 'Category:fr:Furniture',
  household: 'Category:fr:Household items',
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
  school: 'Category:fr:School',
  medicine: 'Category:fr:Medicine',
  science: 'Category:fr:Science',
};

async function fetchCategory(cat) {
  const url = 'https://en.wiktionary.org/w/api.php?action=query&list=categorymembers&cmtype=page' +
    '&cmtitle=' + encodeURIComponent(cat) + '&cmlimit=500&format=json';
  const r = await fetch(url, { headers: { 'User-Agent': 'french-quiz-topic-fetch/1.0' } });
  if (!r.ok) throw new Error(cat + ': HTTP ' + r.status);
  const d = await r.json();
  return (d.query && d.query.categorymembers || []).map(m => m.title);
}

async function main() {
  const map = {}; // french word -> [topic labels]
  for (const [label, cat] of Object.entries(TOPICS)) {
    try {
      const members = await fetchCategory(cat);
      for (const w of members) {
        if (!map[w]) map[w] = [];
        map[w].push(label);
      }
      console.log(label.padEnd(12), members.length, 'members');
    } catch (e) {
      console.log(label.padEnd(12), 'FAILED:', e.message);
    }
    await new Promise(r => setTimeout(r, 200));
  }
  const out = path.join(__dirname, 'topics.json');
  fs.writeFileSync(out, JSON.stringify(map));
  console.log('wrote', out, '—', Object.keys(map).length, 'words tagged');
}
main();
