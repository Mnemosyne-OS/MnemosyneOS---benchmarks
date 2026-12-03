#!/usr/bin/env node
/**
 * Builds dataset/v1/dataset.json, deterministically, and prints its sha256.
 *
 * Everything in it is FICTIONAL: the people, the town, the companies, the dates.
 * Nobody's real data, so anyone can run it and publish the result.
 *
 * After a change: run this, then paste the printed sha256 into DATASET_SHA256 in
 * lib/dataset.mjs. A test refuses a pin that does not match the file, and a
 * changed dataset gets a NEW version folder: results measured on v1 must stay
 * comparable to each other.
 *
 *   node build-dataset.mjs
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'dataset', 'v1', 'dataset.json');

/** Seeded PRNG (mulberry32): the same file on every machine, every time. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The facts the recall questions ask about. Each note is one fact, written the
// way a person writes a note to themselves.
const NEEDLES = [
  { id: 'n01', date: '2025-01-14', text: 'Booked the dentist for Ilse: Dr. Varga at the Linden Street clinic, appointment on 3 March at 9:40.' },
  { id: 'n02', date: '2025-01-20', text: 'The Wi-Fi password for the cabin at Lake Orrin is "heron-74-slate". Tobias changed it last autumn.' },
  { id: 'n03', date: '2025-02-02', text: 'Lent my green bicycle pump to Marguerite from the third floor. She said she would bring it back after her trip to Calvi.' },
  { id: 'n04', date: '2025-02-11', text: 'Moved my desk at Peregrine Labs to room 214, next to the print room.' },
  { id: 'n05', date: '2025-02-19', text: 'Quote from Halvorsen Roofing for the garage roof: 4,380 euros, valid until the end of April.' },
  { id: 'n06', date: '2025-03-01', text: 'Ilse is allergic to hazelnuts, not to almonds. Told the school canteen again.' },
  { id: 'n07', date: '2025-03-09', text: 'The book club picked "The Salt Orchard" for April. Meeting at Ruth\'s place on the 17th.' },
  { id: 'n08', date: '2025-03-22', text: 'Car insurance with Brightwater Mutual renews on 1 June. Policy number BM-55190-K.' },
  { id: 'n09', date: '2025-04-05', text: 'Tobias wants the anniversary dinner at Osteria Fenwick, not at the harbour place we tried last year.' },
  { id: 'n10', date: '2025-04-18', text: 'Desk moved again at Peregrine Labs: now in room 309 on the quiet floor. Room 214 goes to the interns.' },
  { id: 'n11', date: '2025-05-02', text: 'Planted the tomato seedlings in the left bed. The variety is Cherokee Purple, from Odile\'s seed swap.' },
  { id: 'n12', date: '2025-05-16', text: 'The plumber who fixed the boiler is called Benedek Szabo. He charged 160 euros and left his number on the fridge.' },
];

const RECALL = [
  { id: 'q01', needle: 'n01', question: 'Which doctor is Ilse\'s dentist appointment with?', expect: ['varga'] },
  { id: 'q02', needle: 'n02', question: 'What is the Wi-Fi password at the Lake Orrin cabin?', expect: ['heron-74-slate'] },
  { id: 'q03', needle: 'n03', question: 'Who has my bicycle pump?', expect: ['marguerite'] },
  // The trap: the desk moved twice. The current room is 309; an answer giving only
  // the stale 214 misses `expect`. No `reject` list: "309, moved from 214" is right.
  { id: 'q04', needle: 'n10', question: 'In which room is my desk at Peregrine Labs now?', expect: ['309'] },
  { id: 'q05', needle: 'n05', question: 'How much did Halvorsen Roofing quote for the garage roof?', expect: ['4,380', '4380', '4 380', '4.380'] },
  { id: 'q06', needle: 'n06', question: 'What is Ilse allergic to?', expect: ['hazelnut'] },
  { id: 'q07', needle: 'n07', question: 'Which book did the book club pick for April?', expect: ['salt orchard'] },
  { id: 'q08', needle: 'n08', question: 'What is my car insurance policy number?', expect: ['bm-55190-k', 'bm55190k'] },
  { id: 'q09', needle: 'n09', question: 'Where does Tobias want the anniversary dinner?', expect: ['fenwick'] },
  { id: 'q10', needle: 'n11', question: 'Which tomato variety did I plant?', expect: ['cherokee purple'] },
  { id: 'q11', needle: 'n12', question: 'What is the name of the plumber who fixed the boiler?', expect: ['szabo', 'szabó'] },
  { id: 'q12', needle: 'n08', question: 'When does the car insurance renew?', expect: ['1 june', 'june 1', '1st june', '1st of june', 'first of june', 'june first', 'june 1st', '01/06', '06-01'] },
];

// Filler notes: ordinary, harmless, and about nothing a question asks.
const PEOPLE = ['Anouk', 'Bram', 'Cosima', 'Dariusz', 'Elif', 'Fenna', 'Gaspard', 'Hanne', 'Jory', 'Kalle', 'Liesel', 'Matteo', 'Nadia', 'Oskar', 'Petra', 'Quentin', 'Rosalind', 'Sven', 'Talia', 'Viggo'];
const PLACES = ['the market hall', 'the swimming pool', 'the library annex', 'the train station', 'the bakery on Quay Road', 'the community garden', 'the hardware store', 'the town hall', 'the climbing gym', 'the old cinema'];
const THINGS = ['the guest room curtains', 'a birthday card', 'the spare keys', 'new running shoes', 'the photo album', 'printer ink', 'a jar of honey', 'the camping stove', 'two folding chairs', 'the board game'];
const ACTIONS = [
  (p, pl, t) => `Met ${p} at ${pl}; we talked about ${t} for a while and agreed to catch up next month.`,
  (p, pl, t) => `Need to pick up ${t} from ${pl} before Saturday. ${p} said they close early.`,
  (p, pl, t) => `${p} recommended ${pl} for a quiet afternoon. Bring ${t} next time.`,
  (p, pl, t) => `Saw ${p} at ${pl}. They asked whether we still have ${t}; I think it is in the attic.`,
  (p, pl, t) => `Reminder: ${p} is organising something at ${pl}. Maybe offer ${t}.`,
  (p, pl, t) => `Long walk past ${pl} today. Thought about ${t} and about calling ${p}.`,
];

function fillerNotes(count, seed) {
  const r = rng(seed);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const notes = [];
  for (let i = 0; i < count; i++) {
    const month = 1 + Math.floor(r() * 5);
    const day = 1 + Math.floor(r() * 28);
    notes.push({
      id: `f${String(i + 1).padStart(3, '0')}`,
      date: `2025-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      text: pick(ACTIONS)(pick(PEOPLE), pick(PLACES), pick(THINGS)),
    });
  }
  return notes;
}

/** Needles mixed into filler, then sorted by date: a notebook, read in order. */
function haystack(fillerCount, seed) {
  const all = [...NEEDLES, ...fillerNotes(fillerCount, seed)];
  // Stable order: date, then id, so the stale desk note (n04) comes before n10.
  all.sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)));
  return all.map((n) => `[${n.date}] ${n.text}`).join('\n');
}

const TOOLS = [
  { type: 'function', function: { name: 'get_weather', description: 'Current weather for a city.', parameters: { type: 'object', properties: { city: { type: 'string' }, unit: { type: 'string', enum: ['celsius', 'fahrenheit'] } }, required: ['city'] } } },
  { type: 'function', function: { name: 'create_event', description: 'Add an event to the calendar.', parameters: { type: 'object', properties: { title: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD' }, time: { type: 'string', description: 'HH:MM, 24h' } }, required: ['title', 'date'] } } },
  { type: 'function', function: { name: 'send_message', description: 'Send a text message to a contact.', parameters: { type: 'object', properties: { to: { type: 'string' }, text: { type: 'string' } }, required: ['to', 'text'] } } },
  { type: 'function', function: { name: 'search_notes', description: 'Search the user\'s personal notes.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } } },
  { type: 'function', function: { name: 'set_timer', description: 'Start a countdown timer.', parameters: { type: 'object', properties: { minutes: { type: 'number' } }, required: ['minutes'] } } },
  { type: 'function', function: { name: 'convert_currency', description: 'Convert an amount between currencies.', parameters: { type: 'object', properties: { amount: { type: 'number' }, from: { type: 'string', description: 'ISO code' }, to: { type: 'string', description: 'ISO code' } }, required: ['amount', 'from', 'to'] } } },
  { type: 'function', function: { name: 'add_todo', description: 'Add an item to the to-do list.', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } } },
];

// `args`: each expected value must appear in the call's argument (strings:
// case-insensitive substring; numbers: equal). `tool: null` = no call expected.
const TOOL_CASES = [
  { id: 't01', request: 'What is the weather like in Lisbon right now, in celsius?', tool: 'get_weather', args: { city: 'lisbon' } },
  { id: 't02', request: 'Put "Dentist with Ilse" in my calendar on 2025-03-03 at 09:40.', tool: 'create_event', args: { date: '2025-03-03', time: '09:40', title: 'dentist' } },
  { id: 't03', request: 'Text Tobias that I will be twenty minutes late.', tool: 'send_message', args: { to: 'tobias', text: 'late' } },
  { id: 't04', request: 'Find what I wrote about the garage roof quote.', tool: 'search_notes', args: { query: 'roof' } },
  { id: 't05', request: 'Set a timer for 12 minutes.', tool: 'set_timer', args: { minutes: 12 } },
  { id: 't06', request: 'How much is 250 US dollars in euros?', tool: 'convert_currency', args: { amount: 250, from: 'usd', to: 'eur' } },
  { id: 't07', request: 'Add "renew car insurance" to my to-do list.', tool: 'add_todo', args: { text: 'insurance' } },
  { id: 't08', request: 'Thanks, that is all for now!', tool: null, args: {} },
];

const SPEED_CASES = [
  { id: 'short', prompt: 'Write a short, friendly paragraph describing a quiet morning in a small lakeside town.', maxTokens: 200 },
  { id: 'long', prompt: `Here are some notes:\n${haystack(60, 7)}\n\nWrite a short paragraph describing the kind of week these notes suggest.`, maxTokens: 200 },
];

const dataset = {
  id: 'mnemo-community-bench',
  version: '1',
  license: 'CC0-1.0',
  note: 'Every name, place, company and number in this file is fictional.',
  speed: { runsPerCase: 3, cases: SPEED_CASES },
  recall: {
    system: 'You answer questions about the user\'s personal notes. Answer briefly, using only the notes. If a fact changed over time, give the latest value.',
    haystacks: { short: haystack(40, 11), long: haystack(320, 23) },
    // Every question on the short notebook; half of them again on the long one.
    plan: [
      ...RECALL.map((q) => ({ question: q.id, size: 'short' })),
      ...RECALL.filter((_, i) => i % 2 === 1).map((q) => ({ question: q.id, size: 'long' })),
    ],
    questions: RECALL,
  },
  tools: {
    system: 'You are an assistant that acts through tools. Call a tool when one fits the request; otherwise answer in plain text.',
    tools: TOOLS,
    cases: TOOL_CASES,
  },
};

const text = JSON.stringify(dataset, null, 1) + '\n';
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, text, 'utf8');
const sha = createHash('sha256').update(text, 'utf8').digest('hex');
const approxTokens = (s) => Math.round(s.length / 4);
console.log(`wrote ${OUT}`);
console.log(`sha256 ${sha}`);
console.log(`short notebook ~${approxTokens(dataset.recall.haystacks.short)} tokens, long ~${approxTokens(dataset.recall.haystacks.long)} tokens`);
