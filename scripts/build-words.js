#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const BASE = 'https://raw.githubusercontent.com/evanclan/OpenJLPT/main/data/json/vocab';
const LEVELS = ['n5', 'n4', 'n3', 'n2', 'n1'];

const ROMAJI = {
  'あ':'a','い':'i','う':'u','え':'e','お':'o',
  'か':'ka','き':'ki','く':'ku','け':'ke','こ':'ko',
  'さ':'sa','し':'shi','す':'su','せ':'se','そ':'so',
  'た':'ta','ち':'chi','つ':'tsu','て':'te','と':'to',
  'な':'na','に':'ni','ぬ':'nu','ね':'ne','の':'no',
  'は':'ha','ひ':'hi','ふ':'fu','へ':'he','ほ':'ho',
  'ま':'ma','み':'mi','む':'mu','め':'me','も':'mo',
  'や':'ya','ゆ':'yu','よ':'yo',
  'ら':'ra','り':'ri','る':'ru','れ':'re','ろ':'ro',
  'わ':'wa','を':'wo','ん':'n',
  'が':'ga','ぎ':'gi','ぐ':'gu','げ':'ge','ご':'go',
  'ざ':'za','じ':'ji','ず':'zu','ぜ':'ze','ぞ':'zo',
  'だ':'da','ぢ':'dji','づ':'dzu','で':'de','ど':'do',
  'ば':'ba','び':'bi','ぶ':'bu','べ':'be','ぼ':'bo',
  'ぱ':'pa','ぴ':'pi','ぷ':'pu','ぺ':'pe','ぽ':'po',
  'ア':'a','イ':'i','ウ':'u','エ':'e','オ':'o',
  'カ':'ka','キ':'ki','ク':'ku','ケ':'ke','コ':'ko',
  'サ':'sa','シ':'shi','ス':'su','セ':'se','ソ':'so',
  'タ':'ta','チ':'chi','ツ':'tsu','テ':'te','ト':'to',
  'ナ':'na','ニ':'ni','ヌ':'nu','ネ':'ne','ノ':'no',
  'ハ':'ha','ヒ':'hi','フ':'fu','ヘ':'he','ホ':'ho',
  'マ':'ma','ミ':'mi','ム':'mu','メ':'me','モ':'mo',
  'ヤ':'ya','ユ':'yu','ヨ':'yo',
  'ラ':'ra','リ':'ri','ル':'ru','レ':'re','ロ':'ro',
  'ワ':'wa','ヲ':'wo','ン':'n',
  'ガ':'ga','ギ':'gi','グ':'gu','ゲ':'ge','ゴ':'go',
  'ザ':'za','ジ':'ji','ズ':'zu','ゼ':'ze','ゾ':'zo',
  'ダ':'da','ヂ':'dji','ヅ':'dzu','デ':'de','ド':'do',
  'バ':'ba','ビ':'bi','ブ':'bu','ベ':'be','ボ':'bo',
  'パ':'pa','ピ':'pi','プ':'pu','ペ':'pe','ポ':'po',
};

const YOON_BASE = {
  'し':'sh','ち':'ch','じ':'j','ぢ':'j',
  'に':'n','ひ':'h','み':'m','り':'r',
  'ぎ':'g','び':'b','ぴ':'p',
  'シ':'sh','チ':'ch','ジ':'j','ヂ':'j',
  'ニ':'n','ヒ':'h','ミ':'m','リ':'r',
  'ギ':'g','ビ':'b','ピ':'p',
};

const SMALL_YOON = { 'ゃ':'a','ゅ':'u','ょ':'o','ャ':'a','ュ':'u','ョ':'o' };
const SMALL_VOWEL = { 'ぁ':'a','ぃ':'i','ぅ':'u','ぇ':'e','ぉ':'o','ァ':'a','ィ':'i','ゥ':'u','ェ':'e','ォ':'o' };

const isHiragana = c => c >= '\u3040' && c <= '\u309F';
const isKatakana = c => c >= '\u30A0' && c <= '\u30FF';
const isKana = c => isHiragana(c) || isKatakana(c);

function toRomaji(kanaStr) {
  const chars = [...kanaStr];
  let romaji = '';
  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    const next = chars[i + 1];

    // Sokuon っ/ッ — double next consonant
    if ((c === 'っ' || c === 'ッ') && next && ROMAJI[next]) {
      romaji += ROMAJI[next][0];
      i++;
      continue;
    }

    // Yōon combination: base + small ya/yu/yo
    if (next && SMALL_YOON[next] && YOON_BASE[c]) {
      romaji += YOON_BASE[c] + SMALL_YOON[next];
      i += 2;
      continue;
    }

    // Small vowel (for katakana extensions like ファ, ティ)
    if (next && SMALL_VOWEL[next] && YOON_BASE[c]) {
      romaji += YOON_BASE[c] + SMALL_VOWEL[next];
      i += 2;
      continue;
    }

    // Regular kana
    if (ROMAJI[c]) {
      romaji += ROMAJI[c];
      i++;
      continue;
    }

    // Skip unknown chars (small tsu at end, prolonged sound mark, etc.)
    if (c === 'ー' || c === '〜') {
      i++;
      continue;
    }

    // Unknown — skip
    i++;
  }
  return romaji;
}

function wordToEntry(word, reading, meaning, level) {
  // Determine the kana string to use
  let kana;
  if (reading && reading.length > 0) {
    kana = reading;
  } else if ([...word].every(isKana)) {
    kana = word;
  } else {
    return null; // kanji word with no reading
  }

  // Only keep words where ALL characters are kana we can display
  // (skip words with kanji mixed in even if reading exists — we want kana-only display)
  const chars = [...kana];
  if (!chars.every(isKana)) return null;

  // Skip very long words (>8 chars)
  if (chars.length > 8) return null;

  // Skip single-character words that are just particles/common (too easy/confusing)
  if (chars.length === 1) return null;

  const romaji = toRomaji(kana);
  if (!romaji) return null;

  return { k: chars, r: romaji, e: meaning, level };
}

async function fetchJSON(url) {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp.json();
}

async function main() {
  const allWords = [];
  const seen = new Set();

  for (const level of LEVELS) {
    console.log(`Fetching ${level}...`);
    const data = await fetchJSON(`${BASE}/${level}.json`);
    let count = 0;

    for (const item of data) {
      const meaning = item.meanings && item.meanings[0];
      if (!meaning) continue;

      const entry = wordToEntry(item.word, item.reading, meaning, level.toUpperCase());
      if (!entry) continue;

      // Deduplicate by kana+romaji
      const key = entry.k.join('') + '|' + entry.r;
      if (seen.has(key)) continue;
      seen.add(key);

      allWords.push(entry);
      count++;
    }

    console.log(`  ${level}: ${count} words added`);
  }

  console.log(`\nTotal: ${allWords.length} words`);

  // Write output
  const outPath = path.join(__dirname, '..', 'data', 'words.js');
  const lines = allWords.map(w =>
    `  { k: ${JSON.stringify(w.k)}, r: '${w.r}', e: '${w.e.replace(/'/g, "\\'")}', level: '${w.level}' }`
  );
  const output = `export const WORD_LIST_OPEN = [\n${lines.join(',\n')}\n];\n`;

  fs.writeFileSync(outPath, output, 'utf8');
  console.log(`Written to ${outPath} (${(output.length / 1024).toFixed(0)} KB)`);
}

main().catch(err => {
  console.error('Build failed:', err);
  process.exit(1);
});
