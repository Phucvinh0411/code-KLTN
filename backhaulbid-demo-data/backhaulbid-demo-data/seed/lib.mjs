// Shared helpers for the demo-data generator: stable ids, time offsets, SQL literals and AES-GCM.
import { createHash, createCipheriv, randomBytes } from 'node:crypto';

/** A UUID (v4 layout) derived from a name, so a re-run keeps the same ids. */
export function uid(name) {
  const h = createHash('sha256').update('backhaulbid-demo:' + name).digest('hex');
  const v = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${v}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const hex64 = (name) => createHash('sha256').update('hex:' + name).digest('hex');

/** Reference time: SEED_NOW override or the moment the generator runs, rounded down to the minute. */
const _baseNow = process.env.SEED_NOW ? Date.parse(process.env.SEED_NOW) : Date.now();
if (!Number.isFinite(_baseNow)) throw new Error(`Invalid SEED_NOW: ${process.env.SEED_NOW}`);
export const NOW = new Date(Math.floor(_baseNow / 60000) * 60000);
export const H = (hours) => new Date(NOW.getTime() + Math.round(hours * 3600000));
export const D = (days, hourOfDay = null) => {
  const d = new Date(NOW.getTime() + days * 86400000);
  if (hourOfDay !== null) {
    // hourOfDay is Vietnam local time (UTC+7).
    const local = new Date(d.getTime() + 7 * 3600000);
    local.setUTCHours(Math.floor(hourOfDay), Math.round((hourOfDay % 1) * 60), 0, 0);
    return new Date(local.getTime() - 7 * 3600000);
  }
  return d;
};
export const addH = (date, hours) => new Date(date.getTime() + Math.round(hours * 3600000));
export const addM = (date, minutes) => new Date(date.getTime() + Math.round(minutes * 60000));

export function sqlLit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (v instanceof Date) return `'${v.toISOString()}'`;
  if (Buffer.isBuffer(v)) return `'\\x${v.toString('hex')}'::bytea`;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'object' && v.__raw) return v.__raw;
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'`;
  return `'${String(v).replace(/'/g, "''")}'`;
}
export const raw = (s) => ({ __raw: s });

/** Multi-row INSERT; columns are taken from the union of row keys in first-seen order. */
export function insert(table, rows) {
  if (!rows.length) return `-- ${table}: no rows\n`;
  const cols = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  const quoted = cols.map((c) => (c === 'position' ? '"position"' : c));
  const values = rows.map((r) => '  (' + cols.map((c) => sqlLit(r[c])).join(', ') + ')');
  return `INSERT INTO ${table} (${quoted.join(', ')}) VALUES\n${values.join(',\n')};\n`;
}

/** Same envelope as identity-service EkycEvidenceCipher: [1][12-byte nonce][ciphertext||tag]. */
export function ekycEncrypt(keyB64, plain, context) {
  const key = Buffer.from(keyB64, 'base64');
  if (key.length !== 32) throw new Error('EKYC_EVIDENCE_ENCRYPTION_KEY must be 32 bytes');
  const nonce = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, nonce);
  c.setAAD(Buffer.from(context, 'utf8'));
  const body = Buffer.concat([c.update(Buffer.isBuffer(plain) ? plain : Buffer.from(plain, 'utf8')), c.final(), c.getAuthTag()]);
  return Buffer.concat([Buffer.from([1]), nonce, body]);
}

export const money = (n) => Math.round(n);
export const fmtVnd = (n) => Math.round(n).toLocaleString('vi-VN') + ' đ';
export const pick = (arr, i) => arr[((i % arr.length) + arr.length) % arr.length];

/** Mongo shell literal helpers. */
export const mDate = (d) => (d ? `ISODate("${d.toISOString()}")` : 'null');
export const mDec = (n) => (n === null || n === undefined ? 'null' : `NumberDecimal("${n}")`);
export function mongoLit(v) {
  if (v === null || v === undefined) return 'null';
  if (v instanceof Date) return mDate(v);
  if (Array.isArray(v)) return '[' + v.map(mongoLit).join(', ') + ']';
  if (typeof v === 'object' && v.__dec !== undefined) return mDec(v.__dec);
  if (typeof v === 'object' && v.__oid !== undefined) return `ObjectId("${v.__oid}")`;
  if (typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${mongoLit(x)}`).join(', ') + '}';
  return JSON.stringify(v);
}
export const dec = (n, scale = null) => ({ __dec: scale === null ? String(n) : Number(n).toFixed(scale) });
