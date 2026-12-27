/* How the sender writes: a few named tones, each with instructions and an example or
 * two, set in the admin and read by an agent over MCP before it drafts a message
 * (ADR-0034, ADR-0035). The server itself never writes text.
 */
import path from 'node:path';
import { DATA, readJSON, write } from './cards.js';

const FILE = path.join(DATA, 'writing-style.json');
const LIMIT = 4000;           // characters per field
const MOST = 12;              // tones

const clean = (s, limit = LIMIT) => (typeof s === 'string' ? s.trim().slice(0, limit) : '');

function shape(o) {
  // before ADR-0035 the file held a single, unnamed one
  const list = Array.isArray(o?.tones) ? o.tones : o ? [{ ...o, name: 'Default' }] : [];
  return list.map((t) => ({
    name: clean(t?.name, 60),
    tone: clean(t?.tone),
    instructions: clean(t?.instructions),
    examples: (Array.isArray(t?.examples) ? t.examples : []).map((e) => clean(e)).filter(Boolean).slice(0, 2),
  })).filter((t) => t.tone || t.instructions || t.examples.length)
    .slice(0, MOST)
    .map((t, i) => ({ ...t, name: t.name || `Tone ${i + 1}` }));
}

export const readTones = () => shape(readJSON(FILE));

export function saveTones(tones) {
  const out = shape({ tones });
  write(FILE, JSON.stringify({ tones: out }, null, 2) + '\n');
  return out;
}
