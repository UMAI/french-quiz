French Spelling Quiz
====================

A self-contained (no build, no server) web app that quizzes you on the
spelling of frequent French words: it shows an English word, you type the
French word, correct entries lock instantly, and accents are optional
(repete is accepted for répété, and the correctly accented spelling is shown
back to you when you lock the cell).

- Word list: the most frequent French lemmas (Lexique383) with translations
  from WikDict/Wiktionary, ~2,800 verbs (always shown/expected as "to <verb>",
  including the most common reflexive verbs). When several French words share
  one English prompt (e.g. "shoe"), all of them are accepted answers.
- Configurable word count, duration, word type (All / Verbs / Nouns /
  Adjectives / Adverbs), frequency level (top 1k–10k) and topic (animals,
  food, … — populated when `data-pipeline/topics.json` exists).
- Timer with extend-a-minute or give-up modals; explicit Finish button;
  progress shows solved count; results table highlights correct / wrong /
  unanswered rows and shows all accepted spellings.

Run: open `index.html` in a browser (or `python3 -m http.server`).

Data licensing: the word list is derived from CC BY-SA datasets — see
`CREDITS.md`. Code is MIT (see `LICENSE`).

The scripts in `data-pipeline/` regenerate `data.js` (see `data-pipeline/README.md`).
Tests: `node test-core.js`.
