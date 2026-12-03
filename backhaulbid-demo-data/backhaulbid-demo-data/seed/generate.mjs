// Builds the whole demo dataset from master.mjs + scenarios.mjs.
//   node generate.mjs plan   -> writes media-requests.json only (files to render/upload)
//   node generate.mjs        -> writes out/*.sql and out/mongo.js (needs media-manifest.json)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { uid, hex64, NOW, H, D, addH, addM, insert, ekycEncrypt, mongoLit, dec, pick } from './lib.mjs';
import { ACCOUNTS, acct, PLACES, VEHICLES, vehicle, DRIVERS, driver, REPUTATION } from './master.mjs';
import { AUCTIONS } from './scenarios.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
mkdirSync(OUT, { recursive: true });
const MODE = process.argv[2] || 'build';
const ENV_PATH = process.env.ENV_FILE ? resolve(process.env.ENV_FILE) : join(HERE, '..', '..', 'backhaulbid-infrastructure', '.env');
const ENV = Object.fromEntries(readFileSync(ENV_PATH, 'utf8')
  .split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const BUCKET_URL = `https://${ENV.AWS_S3_BUCKET || 'backhaulbid-s3'}.s3.${ENV.AWS_REGION || 'ap-southeast-2'}.amazonaws.com/`;
// bcrypt($2a$, cost 12) of master.PASSWORD, produced with pgcrypto crypt(); Spring's BCryptPasswordEncoder accepts it.
const PASSWORD_HASH = '$2a$12$5PnifLy4UdbSubp5itUtTeLQombx0NoSeu3odW3I/kERmUBSBAEO2';
const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
const vnTime = (d) => new Date(d.getTime() + 7 * 3600000).toISOString().replace('T', ' ').slice(0, 16);
const vnShort = (d) => { const x = new Date(d.getTime() + 7 * 3600000); return `${String(x.getUTCHours()).padStart(2, '0')}:${String(x.getUTCMinutes()).padStart(2, '0')} ${x.getUTCDate()}/${x.getUTCMonth() + 1}/${String(x.getUTCFullYear()).slice(2)}`; };
const naive = (d) => d.toISOString().replace('T', ' ').replace('Z', '').slice(0, 23);
const hex = (name, n) => sha(name).slice(0, n);

// ───────────── media ─────────────
const MANIFEST_PATH = join(HERE, 'media-manifest.json');
const manifest = existsSync(MANIFEST_PATH) ? JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) : {};
const mediaRequests = new Map();
const missingMedia = [];
function media(slot, folder, ext, spec) {
  if (spec.type === 'photo') ext = 'jpg'; // camera photos are JPEG, like uploads from a phone
  if (!mediaRequests.has(slot)) mediaRequests.set(slot, { slot, folder, ext, spec });
  if (manifest[slot]) return manifest[slot];
  missingMedia.push(slot);
  const key = `${folder}/${uid('media:' + slot)}.${ext}`;
  return { key, url: BUCKET_URL + key };
}
function localMedia(slot, ext, spec) {
  if (!mediaRequests.has(slot)) mediaRequests.set(slot, { slot, local: true, ext, spec });
  const p = join(HERE, 'media', `${slot}.${ext}`);
  if (existsSync(p)) return readFileSync(p);
  missingMedia.push(slot);
  return Buffer.from('missing');
}
const keyUuid = (key) => key.slice(key.lastIndexOf('/') + 1, key.lastIndexOf('.'));

// ───────────── table accumulators ─────────────
const T = { identity: {}, fleet: {}, wallet: {}, contract: {} };
const add = (db, table, row) => { (T[db][table] ??= []).push(row); return row; };
const mongo = { auctions: [], auction_registrations: [], bids: [], notifications: [] };
const A = (k) => acct(k).id;

// ───────────── geography ─────────────
const rad = (x) => (x * Math.PI) / 180;
function km(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
const roadKm = (a, b) => km(a, b) * 1.3;
const travelHours = (a, b) => Math.max(1.5, Math.round((roadKm(a, b) / 42) * 2) / 2);
const WAYPOINTS = [
  ['Trạm dừng nghỉ Dầu Giây – Đồng Nai', 10.945, 107.140], ['TP. Biên Hòa – Đồng Nai', 10.957, 106.843], ['TP. Bảo Lộc – Lâm Đồng', 11.548, 107.807],
  ['Thị trấn Di Linh – Lâm Đồng', 11.582, 108.073], ['TP. Phan Thiết – Bình Thuận', 10.928, 108.102], ['TP. Phan Rang – Ninh Thuận', 11.565, 108.989],
  ['TP. Cam Ranh – Khánh Hòa', 11.921, 109.159], ['TP. Tuy Hòa – Phú Yên', 13.088, 109.297], ['TP. Quy Nhơn – Bình Định', 13.776, 109.224],
  ['TP. Quảng Ngãi', 15.120, 108.792], ['TP. Tam Kỳ – Quảng Nam', 15.573, 108.474], ['TP. Huế', 16.464, 107.585], ['TP. Đông Hà – Quảng Trị', 16.816, 107.100],
  ['TP. Đồng Hới – Quảng Bình', 17.468, 106.622], ['TP. Hà Tĩnh', 18.343, 105.906], ['TP. Vinh – Nghệ An', 18.679, 105.681],
  ['TP. Thanh Hóa', 19.807, 105.776], ['TP. Ninh Bình', 20.250, 105.975], ['TP. Phủ Lý – Hà Nam', 20.541, 105.913], ['TP. Hải Dương', 20.938, 106.331],
  ['Nút giao Trung Lương – Tiền Giang', 10.399, 106.360], ['Cầu Mỹ Thuận – Vĩnh Long', 10.275, 105.913], ['TP. Tân An – Long An', 10.535, 106.413],
  ['TP. Đồng Xoài – Bình Phước', 11.535, 106.883], ['TP. Buôn Ma Thuột – Đắk Lắk', 12.666, 108.038], ['TP. Bắc Ninh', 21.186, 106.076],
  ['Sân bay Liên Khương – Lâm Đồng', 11.750, 108.370], ['Trạm thu phí Long Phước – Cao tốc Long Thành', 10.806, 106.876],
].map(([name, lat, lng]) => ({ name, lat, lng }));
function milestonesFor(a, b) {
  const vx = b.lng - a.lng, vy = b.lat - a.lat, len2 = vx * vx + vy * vy, len = Math.sqrt(len2);
  const cands = WAYPOINTS.map((w) => {
    const t = ((w.lng - a.lng) * vx + (w.lat - a.lat) * vy) / len2;
    const px = a.lng + t * vx, py = a.lat + t * vy;
    return { ...w, t, off: Math.hypot(w.lng - px, w.lat - py) };
  }).filter((w) => w.t > 0.08 && w.t < 0.92 && w.off < Math.max(0.25, len * 0.28));
  const chosen = [];
  for (const target of [0.25, 0.5, 0.75]) {
    const best = cands.filter((c) => !chosen.includes(c)).sort((x, y) => Math.abs(x.t - target) - Math.abs(y.t - target))[0];
    if (best && Math.abs(best.t - target) < 0.2) chosen.push(best);
  }
  chosen.sort((x, y) => x.t - y.t);
  chosen.push({ name: 'Cổng kho nhận hàng – ' + b.name, lat: b.lat + 0.0021, lng: b.lng - 0.0017, t: 0.995 });
  return chosen;
}
function pathPoint(points, f) {
  // points: [{lat,lng,t}] ascending t from 0..1
  for (let i = 1; i < points.length; i++) {
    if (f <= points[i].t) {
      const p = points[i - 1], q = points[i], u = (f - p.t) / Math.max(1e-9, q.t - p.t);
      return { lat: p.lat + (q.lat - p.lat) * u, lng: p.lng + (q.lng - p.lng) * u };
    }
  }
  return points[points.length - 1];
}
const jitter = (seed, scale) => ((parseInt(hex(seed, 6), 16) / 0xffffff) - 0.5) * scale;

// ───────────── wallet ledger ─────────────
// Operations are scheduled with a timestamp, then executed in time order so balances never go negative.
const ops = [];
const sched = (at, fn, order = 0) => ops.push({ at, fn, order, seq: ops.length });
const wallets = {};
const txRows = [];
const orderRows = [];
let invoiceSeq = 0;
function wallet(k) {
  if (!wallets[k]) throw new Error('No wallet for ' + k);
  return wallets[k];
}
function txRow(k, type, amount, at, extra = {}) {
  const w = wallet(k);
  const row = { id: extra.id ?? uid(`tx:${k}:${type}:${txRows.length}:${extra.ref ?? ''}`), wallet_id: w.id, amount: amount.toFixed(2), type,
    status: extra.status ?? 'SUCCESS', payment_method: extra.method ?? null, reference_code: extra.ref ?? null, description: extra.desc ?? null,
    created_at: at, idempotency_key: extra.idem ?? null,
    remaining_hold_amount: extra.remaining === undefined ? null : extra.remaining.toFixed(2) };
  txRows.push(row);
  w.updated = at;
  return row;
}
const available = (k) => wallet(k).balance - wallet(k).frozen;
function topUp(k, amount, at, opts = {}) {
  const w = wallet(k);
  invoiceSeq++;
  const created = addM(at, -3);
  const invoice = `BBTOPUP_${Math.floor(created.getTime() / 1000)}_${hex('inv' + invoiceSeq + k, 8)}`;
  const providerTx = hex('sepay' + invoiceSeq + k, 13);
  orderRows.push({ id: uid('order:' + invoice), account_id: acct(k).id, invoice_number: invoice, amount: amount.toFixed(2), provider: 'SEPAY',
    status: 'PAID', provider_transaction_id: providerTx, checkout_url: 'https://pay-sandbox.sepay.vn/v1/checkout/init',
    expires_at: addM(created, 15), paid_at: at, created_at: created, updated_at: at });
  w.balance += amount;
  return txRow(k, 'DEPOSIT', amount, at, { method: 'BANK_TRANSFER', ref: `SEPAY:${providerTx}`, desc: `SePay top-up ${invoice}` });
}
function ensureFunds(k, need, at) {
  if (available(k) >= need) return;
  const shortfall = need - available(k);
  const amount = Math.ceil((shortfall + 5000000) / 5000000) * 5000000;
  topUp(k, amount, addM(at, -95));
}
const hold = (k, amount, at, ref, desc, id) => ({ k, amount, at, ref, desc, id: id ?? uid('hold:' + ref), remaining: 0, done: false, released: false });
function doFreeze(h, { autoFund = true } = {}) {
  if (autoFund) ensureFunds(h.k, h.amount, h.at);
  if (available(h.k) < h.amount) throw new Error(`Insufficient funds for hold ${h.ref}`);
  wallet(h.k).frozen += h.amount;
  h.remaining = h.amount; h.done = true;
  h.row = txRow(h.k, 'FREEZE', h.amount, h.at, { id: h.id, ref: h.ref, idem: h.ref, desc: h.desc, remaining: h.amount });
}
function doUnfreeze(h, at, idem, desc) {
  if (!h.done) throw new Error('Unfreeze before freeze: ' + h.ref);
  const amt = h.remaining;
  if (amt <= 0) return null;
  wallet(h.k).frozen -= amt;
  h.remaining = 0; h.released = true; h.row.remaining_hold_amount = '0.00';
  return txRow(h.k, 'UNFREEZE', amt, at, { ref: idem, idem, desc: desc ?? `Release auction deposit hold ${h.id}` });
}
function doForfeit(h, at, idem) {
  const amt = h.remaining;
  wallet(h.k).frozen -= amt;
  txRow(h.k, 'UNFREEZE', amt, at, {});
  wallet(h.k).balance -= amt;
  h.remaining = 0; h.row.remaining_hold_amount = '0.00';
  return txRow(h.k, 'PENALTY', amt, addM(at, 0.01), { ref: idem, idem, desc: `Forfeit auction deposit hold ${h.id}` });
}
function doCharge(k, amount, at, idem, desc) {
  ensureFunds(k, amount, at);
  wallet(k).balance -= amount;
  return txRow(k, 'AUCTION_FEE', amount, at, { ref: idem, idem, desc });
}
function doRefund(k, amount, at, idem, desc) {
  wallet(k).balance += amount;
  return txRow(k, 'REFUND', amount, at, { ref: idem, idem, desc });
}
function doTransferFromHold(h, toKey, amount, at, idem, tier, tripId) {
  if (h.remaining < amount - 0.001) throw new Error('Hold too small for transfer ' + idem);
  const from = wallet(h.k), to = wallet(toKey);
  from.balance -= amount; from.frozen -= amount; h.remaining -= amount; to.balance += amount;
  h.row.remaining_hold_amount = h.remaining.toFixed(2);
  txRow(h.k, 'TRANSFER', amount, at, { ref: idem, idem, desc: `Bồi thường giao hàng trễ bậc ${tier} chuyến ${tripId}` });
  txRow(toKey, 'TRANSFER', amount, addM(at, 0.01), { ref: idem + ':credit', idem: idem + ':credit', desc: `Nhận bồi thường giao hàng trễ bậc ${tier} chuyến ${tripId}` });
}

// ───────────── IDENTITY ─────────────
const accountKeys = Object.keys(ACCOUNTS);
const created = (k) => D(acct(k).createdDays, 9 + (k.charCodeAt(1) % 5) * 0.75);
for (const k of accountKeys) {
  const a = acct(k);
  const c = created(k);
  add('identity', 'accounts', { id: a.id, phone: a.phone, email: a.email, password_hash: PASSWORD_HASH, role: a.role, status: a.status,
    google_sub: null, auth_provider: 'LOCAL', email_verified: false,
    created_at: c, updated_at: a.status === 'ACTIVE' ? addH(c, 1) : D(-2, 10) });
  const avatar = ['A1', 'S1', 'C1', 'A2', 'S2', 'C2', 'S3', 'C3'].includes(k)
    ? media('avatar_' + k, 'avatars', 'png', { type: 'avatar', name: a.name, seed: k }).url : null;
  add('identity', 'user_profiles', { id: uid('profile:' + k), account_id: a.id, full_name: a.name, address: a.address, avatar_url: avatar,
    created_at: c, updated_at: addH(c, 2) });
}

// eKYC: capture sessions → review reports → audit → verification row.
const ekycReports = [];
for (const k of accountKeys) {
  const a = acct(k);
  if (!a.ekyc) continue;
  const c = created(k);
  const role = a.role;
  const verifiedAt = addH(c, 3);
  const attempts = [];
  if (k === 'C1') attempts.push({ status: 'SUPERSEDED', at: addH(c, 1), conclusion: 'INCOMPLETE' });
  if (k === 'S1' || k === 'C3') attempts.push({ cancelled: true, at: addH(c, 0.5) });
  if (k === 'S5') attempts.push({ expired: true, at: addH(c, 0.4) });
  const finalStatus = { VERIFIED: 'VERIFIED', PENDING: 'PENDING', REJECTED: 'REJECTED', EXPIRED: 'VERIFIED' }[a.ekyc];
  attempts.push({ status: finalStatus, at: a.ekyc === 'PENDING' ? H(-5) : verifiedAt, final: true,
    conclusion: finalStatus === 'REJECTED' ? 'INCOMPLETE' : a.ekycMethod === 'NFC_AUTO' ? 'NEEDS_REVIEW' : 'COMPLETED' });
  attempts.forEach((t, i) => {
    const id = uid(`ekyc-session:${k}:${i}`);
    const state = t.cancelled ? 'CANCELLED' : t.expired ? 'EXPIRED' : 'SUBMITTED';
    add('identity', 'ekyc_capture_sessions', { id, account_id: a.id, role, state,
      pairing_token_hash: hex64('pair' + id), device_nonce_hash: state === 'SUBMITTED' ? hex64('nonce' + id) : null,
      upload_grant_hash: state === 'SUBMITTED' ? hex64('grant' + id) : null,
      confirmation_code: String(100000 + (parseInt(hex(id, 5), 16) % 900000)), expires_at: addM(t.at, 10), created_at: addM(t.at, -6),
      attempt_id: state === 'SUBMITTED' ? uid('attempt' + id) : null, receipt_id: state === 'SUBMITTED' ? uid('receipt' + id) : null,
      evidence_digest: state === 'SUBMITTED' ? hex64('digest' + id) : null, version: state === 'SUBMITTED' ? 4 : 2 });
    if (state !== 'SUBMITTED') return;
    const reportStatus = t.status;
    const dob = `19${70 + (k.charCodeAt(1) * 7) % 25}-0${1 + (k.charCodeAt(0) % 9)}-1${k.charCodeAt(1) % 9}`;
    const citizen = `0${String(79 + (k.charCodeAt(1) % 10)).padStart(2, '0')}${(k.charCodeAt(0) % 2)}${String(parseInt(hex('cccd' + k, 8), 16)).slice(0, 8).padEnd(8, '3')}`;
    const summary = { fullName: a.name.toUpperCase(), documentNumber: citizen.slice(3), dateOfBirth: dob, dateOfExpiry: `20${40 + (k.charCodeAt(1) % 9)}-${dob.slice(5)}`,
      sex: /Thị|Thu|Trang|Hà|Mai|Ngọc/.test(a.name) ? 'F' : 'M', nationality: 'VNM', issuingCountry: 'VNM', source: 'NFC_DG1', citizenId: citizen };
    const pending = reportStatus === 'PENDING';
    const reviewedAt = pending ? null : addM(t.at, reportStatus === 'VERIFIED' && a.ekycMethod !== 'NFC_AUTO' ? 300 : 0.2);
    const images = pending ? {
      front: ekycEncrypt(ENV.EKYC_EVIDENCE_ENCRYPTION_KEY, localMedia('cccd_front_' + k, 'jpg', { type: 'idcard_front', name: a.name, citizen, dob, sex: summary.sex }), `${id}:front`),
      back: ekycEncrypt(ENV.EKYC_EVIDENCE_ENCRYPTION_KEY, localMedia('cccd_back_' + k, 'jpg', { type: 'idcard_back', citizen }), `${id}:back`),
      selfie: ekycEncrypt(ENV.EKYC_EVIDENCE_ENCRYPTION_KEY, localMedia('selfie_' + k, 'jpg', { type: 'selfie', name: a.name }), `${id}:selfie`),
    } : {};
    const checks = reportStatus === 'REJECTED' || t.conclusion === 'INCOMPLETE'
      ? { documentReadiness: 'PASS', nfcRead: 'FAIL', activeLiveness: 'NOT_RUN', passiveLiveness: 'NOT_RUN', faceMatch: 'NOT_RUN', documentComparison: 'NOT_RUN' }
      : a.ekycMethod === 'LOCAL_NFC_DEVELOPMENT'
        ? { documentReadiness: 'PASS', nfcRead: 'PASS', activeLiveness: 'PASS', passiveLiveness: 'DEVELOPMENT_PASS', faceMatch: 'DEVELOPMENT_PASS', documentComparison: 'PASS' }
        : { documentReadiness: 'PASS', nfcRead: 'PASS', activeLiveness: 'PASS', passiveLiveness: 'PASS', faceMatch: 'PASS', documentComparison: 'PASS' };
    const reviewReason = {
      VERIFIED: a.ekycMethod === 'MANUAL_DOCUMENT_REVIEW' ? 'Đã đối chiếu thủ công ảnh CCCD hai mặt và ảnh chân dung: khớp thông tin chip.'
        : 'Tự động chấp nhận: đạt toàn bộ bước kiểm tra NFC và sinh trắc trên thiết bị; dữ liệu chip khớp hash và chữ ký trong hồ sơ. Chưa đối chiếu chuỗi chứng chỉ nguồn cấp CCCD (CSCA).',
      REJECTED: 'Chưa đạt đủ bước kiểm tra trên thiết bị. Vui lòng quét lại căn cước gắn chip và làm theo hướng dẫn khuôn mặt.',
      SUPERSEDED: null, PENDING: null }[reportStatus];
    add('identity', 'ekyc_review_reports', { id, account_id: a.id, status: reportStatus, submitted_at: t.at,
      evidence_expires_at: pending ? addH(t.at, 24 * 7) : addH(reviewedAt ?? t.at, 24), reviewed_at: reviewedAt,
      reviewed_by: reportStatus === 'VERIFIED' && a.ekycMethod === 'MANUAL_DOCUMENT_REVIEW' ? A('A2') : null, review_reason: reviewReason,
      verification_method: reportStatus === 'VERIFIED' ? a.ekycMethod : 'NONE', capture_conclusion: t.conclusion, sdk_checks: JSON.stringify(checks),
      document_compared: a.ekycMethod === 'MANUAL_DOCUMENT_REVIEW', face_compared: a.ekycMethod === 'MANUAL_DOCUMENT_REVIEW',
      summary_encrypted: ekycEncrypt(ENV.EKYC_EVIDENCE_ENCRYPTION_KEY, JSON.stringify(summary), `${id}:summary`),
      front_encrypted: images.front ?? null, back_encrypted: images.back ?? null, selfie_encrypted: images.selfie ?? null,
      version: pending ? 0 : 2 });
    ekycReports.push({ id, k, status: reportStatus, at: t.at, reviewedAt, method: a.ekycMethod });
    const audit = (actor, action, at) => add('identity', 'ekyc_review_audit', { id: uid(`audit:${id}:${action}:${at.getTime()}`), report_id: id, actor_id: actor, action, occurred_at: at });
    audit(a.id, 'SUBMITTED', t.at);
    if (reportStatus === 'VERIFIED' && a.ekycMethod === 'NFC_AUTO') audit(a.id, 'AUTO_ACCEPTED', addM(t.at, 0.2));
    if (reportStatus === 'VERIFIED' && a.ekycMethod === 'LOCAL_NFC_DEVELOPMENT') audit(a.id, 'AUTO_LOCAL_ACCEPTED', addM(t.at, 0.2));
    if (reportStatus === 'REJECTED') audit(a.id, 'AUTO_REJECTED', addM(t.at, 0.2));
    if (a.ekycMethod === 'MANUAL_DOCUMENT_REVIEW' && reportStatus === 'VERIFIED') {
      audit(A('A2'), 'ADMIN_QUEUE', addM(t.at, 240)); audit(A('A2'), 'ADMIN_OVERVIEW', addM(t.at, 242));
      audit(A('A2'), 'ADMIN_EVIDENCE', addM(t.at, 244)); audit(A('A2'), 'APPROVED', addM(t.at, 300));
    }
    if (pending) { audit(A('A1'), 'ADMIN_QUEUE', H(-1)); audit(A('A1'), 'ADMIN_OVERVIEW', H(-0.9)); }
    if (t.final && reportStatus === 'VERIFIED') { audit(a.id, 'OWNER_OVERVIEW', addH(t.at, 1)); if (a.main) audit(a.id, 'OWNER_REVEAL', addH(t.at, 26)); }
  });
  const ver = attempts[attempts.length - 1];
  add('identity', 'ekyc_verifications', { id: uid('ekyc:' + k), account_id: a.id, status: a.ekyc, created_at: addM(c, 20),
    updated_at: a.ekyc === 'EXPIRED' ? D(-8, 0) : ver.at, failure_reason: a.ekyc === 'REJECTED'
      ? 'Chưa đạt đủ bước kiểm tra trên thiết bị. Vui lòng quét lại căn cước gắn chip và làm theo hướng dẫn khuôn mặt.'
      : a.ekyc === 'EXPIRED' ? 'Kết quả xác minh đã hết hiệu lực do tài khoản bị khóa; cần xác minh lại khi mở khóa.' : null,
    full_name: ['VERIFIED', 'EXPIRED'].includes(a.ekyc) ? 'enc:v1:' + ekycEncrypt(ENV.EKYC_EVIDENCE_ENCRYPTION_KEY, a.name.toUpperCase(), 'ekyc-representative-name').toString('base64') : null,
    verification_method: ['VERIFIED', 'EXPIRED'].includes(a.ekyc) ? a.ekycMethod : null });
}
// A capture started by S6 after the pending report is not allowed (one pending report); S7 still has an unfinished pairing.
add('identity', 'ekyc_capture_sessions', { id: uid('ekyc-session:S7:open'), account_id: A('S7'), role: 'SHIPPER', state: 'PAIRED',
  pairing_token_hash: hex64('pairS7open'), device_nonce_hash: hex64('nonceS7open'), upload_grant_hash: null, confirmation_code: '482915',
  expires_at: H(-30 * 24 + 0.2), created_at: H(-30 * 24), attempt_id: null, receipt_id: null, evidence_digest: null, version: 1 });

// Companies and cargo-liability certificates.
const companyIds = {};
for (const k of accountKeys) {
  const a = acct(k);
  if (!a.company) continue;
  const co = a.company;
  const c = created(k);
  companyIds[k] = uid('company:' + k);
  const lic = media('license_' + k, 'business-verifications/licenses', 'pdf', { type: 'doc', title: 'GIẤY CHỨNG NHẬN ĐĂNG KÝ DOANH NGHIỆP',
    subtitle: 'Công ty ' + (co.name.includes('Cổ phần') ? 'cổ phần' : co.name.includes('Hợp tác xã') ? 'hợp tác xã' : 'trách nhiệm hữu hạn'),
    fields: [['Mã số doanh nghiệp', co.tax], ['Tên doanh nghiệp', co.name], ['Địa chỉ trụ sở', co.address], ['Người đại diện theo pháp luật', co.legalRep ?? a.name],
      ['Đăng ký lần đầu', vnTime(addH(c, -24 * 900)).slice(0, 10)]] });
  const transport = a.role === 'CARRIER' ? media('transport_' + k, 'business-verifications/licenses', 'pdf', { type: 'doc', title: 'GIẤY PHÉP KINH DOANH VẬN TẢI BẰNG XE Ô TÔ',
    fields: [['Đơn vị kinh doanh', co.name], ['Mã số thuế', co.tax], ['Loại hình', 'Vận tải hàng hóa bằng xe ô tô'], ['Có giá trị đến', k === 'C6' ? '15/09/2026' : '31/12/2030']] }) : null;
  const auth = co.authorization ? media('authorization_' + k, 'business-verifications/authorization', 'pdf', { type: 'doc', title: 'GIẤY ỦY QUYỀN',
    fields: [['Bên ủy quyền', co.legalRep + ' – Tổng Giám đốc'], ['Bên được ủy quyền', a.name + ' – Trưởng phòng Logistics'],
      ['Nội dung', 'Đại diện công ty đăng ký, giao dịch và ký hợp đồng vận chuyển trên nền tảng BackHaulBid'], ['Thời hạn', '01/01/2026 – 31/12/2027']] }) : null;
  add('identity', 'companies', { id: companyIds[k], account_id: a.id, tax_code: co.tax, company_name: co.name, address: co.address,
    business_license_url: lic.url, transport_license_url: transport?.url ?? null, verification_status: co.verification, company_status: co.status,
    created_at: addH(c, 1), updated_at: co.verification === 'PENDING' ? addH(c, 1.2) : addH(c, 26), legal_representative: co.legalRep ?? a.name,
    business_license_filename: `GCN_DKDN_${co.tax}.pdf`, rejection_reason: co.rejection ?? null,
    ekyc_representative_name: ['VERIFIED', 'EXPIRED'].includes(a.ekyc) ? a.name : null,
    representative_matched: co.legalRep ? false : ['VERIFIED', 'EXPIRED'].includes(a.ekyc) ? true : null,
    requires_authorization: !!co.authorization, authorization_letter_url: auth?.url ?? null,
    authorization_letter_filename: auth ? `Giay_uy_quyen_${co.tax}.pdf` : null });
}
const INSURERS = ['Tổng Công ty Bảo hiểm PVI', 'Tổng Công ty Bảo hiểm Bảo Việt', 'Tổng Công ty Cổ phần Bảo Minh', 'Tổng Công ty Cổ phần Bảo hiểm Petrolimex (PJICO)', 'Tổng Công ty Bảo hiểm Quân đội (MIC)'];
const insurance = [
  ['C1', 'VERIFIED', 5000000000, 300, -100, 0], ['C1', 'EXPIRED', 3000000000, -110, -400, 1], ['C2', 'VERIFIED', 3000000000, 200, -90, 2],
  ['C3', 'VERIFIED', 5000000000, 260, -88, 3], ['C3', 'REJECTED', 5000000000, 200, -89, 4], ['C4', 'VERIFIED', 2000000000, 120, -100, 0],
  ['C4', 'PENDING', 4000000000, 365, -1, 1], ['C5', 'PENDING', 1000000000, 340, -2, 2], ['C6', 'EXPIRED', 2000000000, -20, -385, 3],
  ['C2', 'REJECTED', 3000000000, 180, -92, 4], ['S1', null, 2000000000, 200, -100, 1], ['S3', null, 10000000000, 300, -85, 0],
];
insurance.forEach(([k, status, limit, expDays, subDays, ins], i) => {
  const isCarrier = k.startsWith('C');
  const cert = isCarrier ? media(`insurance_${k}_${i}`, 'business-verifications/insurance', 'pdf', { type: 'doc', title: 'GIẤY CHỨNG NHẬN BẢO HIỂM TRÁCH NHIỆM DÂN SỰ CỦA NGƯỜI VẬN CHUYỂN HÀNG HÓA',
    fields: [['Doanh nghiệp bảo hiểm', INSURERS[ins]], ['Người được bảo hiểm', acct(k).company.name], ['Số hợp đồng', `HD-${2025 + (expDays > 0 ? 1 : 0)}-${hex('pol' + i, 6).toUpperCase()}`],
      ['Giới hạn trách nhiệm', limit.toLocaleString('vi-VN') + ' đồng/vụ'], ['Hiệu lực đến', vnTime(D(expDays)).slice(0, 10)]] }) : null;
  const submitted = D(subDays, 10);
  const verified = status === 'VERIFIED' || status === 'EXPIRED';
  add('identity', 'insurance_infos', { id: uid('ins:' + i), company_id: companyIds[k], provider_name: INSURERS[ins],
    policy_number: `${['PVI', 'BV', 'BMI', 'PJICO', 'MIC'][ins]}/${2025 + (expDays > 0 ? 1 : 0)}/TNDS-VC/${String(100000 + (parseInt(hex('p' + i, 5), 16) % 899999))}`,
    coverage_limit: limit.toFixed(2), expired_date: vnTime(D(expDays)).slice(0, 10), status: status ?? 'VERIFIED', created_at: submitted,
    updated_at: verified || status === 'REJECTED' ? addH(submitted, 20) : submitted, coverage_type: isCarrier ? 'CARGO_LIABILITY' : null,
    certificate_key: cert?.key ?? null, submitted_at: isCarrier ? submitted : null,
    verified_by: isCarrier && verified ? A(i % 2 ? 'A2' : 'A1') : null, verified_at: isCarrier && verified ? addH(submitted, 20) : null,
    rejection_reason: status === 'REJECTED' ? (k === 'C3' ? 'Ảnh chứng nhận bị mờ, không đọc được số hợp đồng và thời hạn hiệu lực.' : 'Giới hạn trách nhiệm trên chứng nhận không khớp với số đã khai báo.') : null });
});

// Admin settings (one row per scope), address book, refresh tokens.
const settings = {
  general: { platformName: 'BackHaulBid', systemEmail: 'noreply@backhaulbid.vn', supportPhone: '1900 8899', timezone: 'GMT+7', maintenanceMode: false },
  auction: { defaultAuctionTime: 30, autoExtend: true, minBidIncrement: '50,000', extendDuration: 5, paymentDeadline: 24 },
  payment: { commissionRate: 5, maxWithdrawLimit: '50,000,000', minDepositCarrier: '500,000', minDepositShipper: '1,000,000', paymentGateway: 'sepay' },
  notification: { emailNotifications: true, pushNotifications: true, smsNotifications: false },
};
Object.entries(settings).forEach(([scope, json], i) => add('identity', 'admin_settings', { id: uid('settings:' + scope), scope,
  settings_json: JSON.stringify(json), updated_by: A(i % 2 ? 'A2' : 'A1'), created_at: D(-120, 9), updated_at: D(-14 + i, 15) }));
const book = [
  ['S1', 'HCM_TANBINH', 'Kho tổng Tân Bình'], ['S1', 'HCM_BINHCHANH', 'Kho lạnh Bình Chánh'], ['S1', 'HN_LONGBIEN', 'Trung tâm phân phối Long Biên'],
  ['S1', 'CT_NINHKIEU', 'Siêu thị Ninh Kiều'], ['S1', 'NT_SUOIDAU', 'Trung tâm phân phối Nha Trang'], ['S1', 'DL_XUANTHO', 'Vùng trồng Xuân Thọ (đối tác)'],
  ['S2', 'BD_VSIP', 'Xưởng VSIP I'], ['S2', 'DN_HAICHAU', 'Showroom Đà Nẵng'], ['S3', 'HN_QUANGMINH', 'Kho tổng Quang Minh'],
  ['S3', 'HP_LECHAN', 'Kho Hải Phòng'], ['S3', 'CT_TRANOC', 'Kho Cần Thơ'], ['S4', 'DN_HOAKHANH', 'Kho Hòa Khánh'],
];
book.forEach(([k, p, label], i) => {
  const pl = PLACES[p];
  const at = addH(created(k), 30 + i * 5);
  add('identity', 'address_book_entries', { id: uid('book:' + i), account_id: A(k), label, contact_name: pl.contact, contact_phone: pl.phone,
    province: pl.province, detail: pl.address, created_at: at, updated_at: at, latitude: pl.lat, longitude: pl.lng,
    coordinate_source: 'USER_CONFIRMED', coordinate_confirmed_at: at });
});
['A1', 'S1', 'C1', 'A2', 'S2', 'S3', 'C2', 'C3', 'C4', 'S4', 'C5', 'S6'].forEach((k, i) => {
  add('identity', 'refresh_tokens', { id: uid('rt:' + k), token: uid('refresh-token:' + k), account_id: A(k), expiry_date: H(24 * 7 - i * 20) });
  if (i < 4) add('identity', 'refresh_tokens', { id: uid('rt-old:' + k), token: uid('refresh-token-old:' + k), account_id: A(k), expiry_date: H(-24 * (3 + i)) });
});

// ───────────── FLEET ─────────────
const ADMIN_REVIEWER = (i) => A(i % 3 ? 'A1' : 'A2');
VEHICLES.forEach((v, i) => {
  const c = D(v.days, 10);
  add('fleet', 'vehicles', { id: v.id, carrier_id: A(v.carrier), license_plate: v.plate, vehicle_type: v.type, body_type: v.body,
    payload_capacity: v.cap.toFixed(2), status: v.status, created_at: c, updated_at: v.status === 'INACTIVE' ? D(-8, 11) : addH(c, 20) });
  if (v.status === 'DRAFT') return;
  const reviewed = ['VERIFIED', 'REJECTED', 'INACTIVE'].includes(v.status);
  add('fleet', 'vehicle_verifications', { id: uid('vv:' + v.key), vehicle_id: v.id, verified_by: reviewed ? ADMIN_REVIEWER(i) : null,
    status: v.status === 'INACTIVE' ? 'EXPIRED' : v.status === 'REJECTED' ? 'REJECTED' : v.status,
    note: v.status === 'REJECTED' ? 'Giấy đăng ký xe đứng tên cá nhân khác, chưa có hợp đồng thuê xe kèm theo.'
      : v.status === 'INACTIVE' ? 'Giấy chứng nhận kiểm định đã hết hạn, xe tạm ngừng khai thác.' : v.status === 'VERIFIED' ? 'Hồ sơ hợp lệ, khớp biển số và tải trọng.' : null,
    verified_at: reviewed ? addH(c, 20) : null, created_at: addM(c, 30), updated_at: reviewed ? addH(c, 20) : addM(c, 30) });
  const docs = [['REGISTRATION', 'vehicles/registration', 'GIẤY CHỨNG NHẬN ĐĂNG KÝ XE Ô TÔ'], ['INSPECTION_CERTIFICATE', 'vehicles/inspection', 'GIẤY CHỨNG NHẬN KIỂM ĐỊNH AN TOÀN KỸ THUẬT VÀ BẢO VỆ MÔI TRƯỜNG']];
  if (['C1V1', 'C1V2', 'C1V3', 'C3V1', 'C4V1', 'C2V1'].includes(v.key)) docs.push(['LIABILITY_INSURANCE', 'vehicles/registration', 'GIẤY CHỨNG NHẬN BẢO HIỂM BẮT BUỘC TNDS CỦA CHỦ XE CƠ GIỚI']);
  docs.forEach(([type, folder, title], j) => {
    const exp = type === 'REGISTRATION' ? null : vnTime(D(v.status === 'INACTIVE' ? -12 : 150 + j * 60 + i * 7)).slice(0, 10);
    const m = media(`vdoc_${v.key}_${type}`, folder, 'png', { type: 'doc', title, fields: [['Biển số', v.plate], ['Chủ phương tiện', acct(v.carrier).company.name],
      ['Loại xe', v.body], ['Tải trọng cho phép', v.cap.toLocaleString('vi-VN') + ' tấn'], ...(exp ? [['Có hiệu lực đến', exp.split('-').reverse().join('/')]] : [])] });
    const status = v.status === 'VERIFIED' ? 'VERIFIED' : v.status === 'PENDING' ? 'PENDING' : v.status === 'INACTIVE' ? (type === 'REGISTRATION' ? 'VERIFIED' : 'EXPIRED')
      : type === 'REGISTRATION' ? 'REJECTED' : 'VERIFIED';
    add('fleet', 'vehicle_documents', { id: uid(`vdoc:${v.key}:${type}`), vehicle_id: v.id, document_type: type, document_url: m.url, expired_date: exp, status,
      rejection_reason: status === 'REJECTED' ? 'Giấy đăng ký xe đứng tên cá nhân khác, cần bổ sung hợp đồng thuê/mượn xe.' : null,
      created_at: addM(c, 10 + j), updated_at: status === 'PENDING' ? addM(c, 10 + j) : addH(c, 20) });
  });
});
DRIVERS.forEach((d, i) => {
  const c = D(d.days, 14);
  const m = media('license_' + d.key, 'drivers/license', 'png', { type: 'license', name: d.name, number: d.license, cls: d.cls, expired: d.status === 'EXPIRED' });
  const reviewed = d.status !== 'PENDING';
  add('fleet', 'driver_profiles', { id: d.id, carrier_id: A(d.carrier), full_name: d.name, phone: d.phone, license_number: d.license,
    license_image_url: m.url, status: d.status, rejection_reason: d.status === 'REJECTED' ? 'Ảnh giấy phép lái xe bị lóa, không đọc được hạng và ngày hết hạn.'
      : d.status === 'EXPIRED' ? 'Giấy phép lái xe hạng FC đã hết hạn ngày 02/10/2026.' : null,
    created_at: c, updated_at: reviewed ? addH(c, 18) : c, reviewed_at: reviewed ? naive(addH(c, 18)) : null, reviewed_by: reviewed ? ADMIN_REVIEWER(i) : null });
});
for (const [k, score] of Object.entries(REPUTATION)) {
  add('fleet', 'carrier_reputations', { carrier_id: A(k), score, version: Math.round((100 - score) / 5), created_at: created(k), updated_at: created(k) });
}

// ───────────── wallets (rows are written after the ledger runs) ─────────────
for (const k of accountKeys) {
  if (acct(k).role === 'ADMIN') continue;
  wallets[k] = { id: uid('wallet:' + k), balance: 0, frozen: 0, created: addM(created(k), 15), updated: addM(created(k), 15), version: 0 };
}
// Opening top-ups that a real business would make after onboarding.
const opening = { S1: [[-105, 80000000], [-50, 60000000], [-12, 50000000]], S2: [[-92, 40000000], [-30, 30000000]], S3: [[-88, 50000000], [-25, 30000000]],
  S4: [[-5, 5000000]], S5: [[-20, 2000000]], C1: [[-110, 20000000], [-45, 15000000], [-6, 10000000]], C2: [[-97, 15000000], [-35, 10000000]],
  C3: [[-95, 15000000], [-40, 10000000]], C4: [[-102, 20000000]], C6: [[-110, 15000000]], C5: [[-2, 3000000]] };
for (const [k, list] of Object.entries(opening)) for (const [d, amt] of list) sched(D(d, 9.3), () => topUp(k, amt, D(d, 9.3)), -1);

// ───────────── AUCTIONS ─────────────
const auctionByKey = {};
const tripSpecs = [];
const notifications = [];
const notify = (userKey, title, message, referenceId, type, at, dedupeKey = null, isRead = null) => {
  // dedupeKey has a unique sparse index: leave the field out instead of storing null.
  const doc = { _id: { __oid: hex(`notif:${userKey}:${type}:${referenceId}:${dedupeKey ?? at.getTime()}`, 24) }, userId: A(userKey), title, message, referenceId,
    ...(dedupeKey ? { dedupeKey } : {}), type, isRead: isRead ?? at < H(-30), createdAt: at, updatedAt: at, __v: 0 };
  notifications.push(doc);
};

function placeDetail(p, earliest, latest) {
  const pl = PLACES[p];
  return { locationName: pl.name, province: pl.province, address: pl.address, latitude: pl.lat, longitude: pl.lng, coordinateSource: 'USER_CONFIRMED',
    coordinateConfirmedAt: null, contactName: pl.contact, contactPhone: pl.phone, earliestTime: earliest, latestTime: latest };
}
const participationFee = (max) => max <= 2000000 ? ['LEVEL_1', 10000] : max <= 5000000 ? ['LEVEL_2', 20000] : max <= 15000000 ? ['LEVEL_3', 50000] : max <= 50000000 ? ['LEVEL_4', 100000] : ['LEVEL_5', 200000];
const creationFee = (max) => max < 10000000 ? ['LEVEL_1', 50000] : max < 50000000 ? ['LEVEL_2', 100000] : ['LEVEL_3', 150000];

for (const s of AUCTIONS) {
  const id = uid('auction:' + s.key);
  const from = PLACES[s.from], to = PLACES[s.to];
  const travel = travelHours(from, to);
  let regStart, regEnd, start, end, pickupE, pickupL, deliveryE, deliveryL;
  const sc = s.sched;
  if (sc.regStart !== undefined) {
    regStart = H(sc.regStart); regEnd = H(sc.regEnd); start = H(sc.start); end = H(sc.end);
    pickupE = H(sc.pickup[0]); pickupL = H(sc.pickup[1]); deliveryL = addH(pickupL, Math.max(sc.deliverAfter, travel + 2)); deliveryE = addH(deliveryL, -4);
  } else {
    end = sc.endHours !== undefined ? H(sc.endHours) : D(sc.endDays, 16);
    start = addH(end, -sc.roomHours); regEnd = start; regStart = addH(start, -72);
    const firstPickupDay = new Date(end.getTime() + 14 * 3600000);
    pickupE = sc.endHours !== undefined ? addH(end, sc.pickupAfterH ?? 8) : D(Math.round((firstPickupDay - NOW) / 86400000), 7);
    if (pickupE < addH(end, 6)) pickupE = addH(end, 8);
    pickupL = addH(pickupE, 4); deliveryL = addH(pickupL, travel + 3); deliveryE = addH(deliveryL, -4);
  }
  const createdAt = addH(regStart, -2);
  const [pTier, pFee] = participationFee(s.maxPrice);
  const [cTier, cFee] = creationFee(s.maxPrice);
  const shipper = s.shipper;
  // value documents (private goods-value-docs)
  const valueDocuments = (s.valueDocs ?? []).map((kind, i) => {
    const m = media(`gvd_${s.key}_${i}`, 'goods-value-docs', 'pdf', { type: 'doc', title: { INVOICE: 'HÓA ĐƠN GIÁ TRỊ GIA TĂNG', PAYMENT_PROOF: 'ỦY NHIỆM CHI', CONTRACT: 'HỢP ĐỒNG MUA BÁN HÀNG HÓA', RECEIPT: 'PHIẾU THU' }[kind],
      fields: [['Bên bán', acct(shipper).company.name], ['Hàng hóa', s.goods], ['Khối lượng', s.weight + ' tấn'], ['Tổng giá trị', s.goodsValue.toLocaleString('vi-VN') + ' đồng'], ['Ngày lập', vnTime(addH(createdAt, -30)).slice(0, 10)]] });
    return { documentId: keyUuid(m.key), kind, objectKey: m.key, uploadedBy: A(shipper), uploadedAt: addM(createdAt, -20 + i) };
  });
  const title = s.longRun ? `${s.title} – đợt ${vnTime(pickupE).slice(5, 7)}/${vnTime(pickupE).slice(0, 4)}` : s.title;
  const auction = { _id: id, shipperId: A(shipper), title, goodsType: s.goods, weight: s.weight, volume: s.volume ?? null,
    goodsValue: s.goodsValue ? dec(s.goodsValue, 2) : null, valueDocuments, valueDocumentKeys: [], requireCarrierCoverage: !!s.coverage,
    vehicleTypeRequired: s.vehicle, requiredTemp: s.temp ?? null, vehicleSpecs: s.specs ? { length: s.specs[0], width: s.specs[1], height: s.specs[2] } : null,
    origin: `${from.province} - ${from.name}`, destination: `${to.province} - ${to.name}`,
    pickupLocation: { ...placeDetail(s.from, pickupE, pickupL), coordinateConfirmedAt: addM(createdAt, -5) },
    deliveryLocation: { ...placeDetail(s.to, deliveryE, deliveryL), coordinateConfirmedAt: addM(createdAt, -5) },
    auctionType: s.type, maxPrice: dec(s.maxPrice, 2), priceStep: dec(s.step, 2), maxBids: s.maxBids, images: s.images ?? [],
    notes: s.notes ?? null, isDepositRequired: !!s.deposit, depositAmount: s.deposit ? dec(s.deposit, 2) : null,
    participationFeeTier: pTier, participationFeeAmount: dec(pFee), creationFeeTier: cTier, creationFeeAmount: dec(cFee),
    creationIdempotencyKey: `web-${hex('idem' + s.key, 12)}`, creationFeeStatus: 'SETTLED', creationFeeHoldId: uid('hold:creation:' + s.key),
    creationFeeTransactionId: null, registrationStartTime: regStart, registrationEndTime: regEnd, startTime: start, endTime: end,
    status: s.status ?? (sc.cancelled ? 'CANCELLED' : 'COMPLETED'), winningBidId: null, awardStatus: null, awardTripId: null, awardError: null,
    awardAttempts: [], awardCleanupCompleted: false, cancellationReason: s.cancelReason ?? null, fraudFlag: !!s.fraud, fraudReason: s.fraud ?? null,
    createdAt, updatedAt: createdAt };
  if (!s.vehicleSpecs && !s.specs) delete auction.vehicleSpecs;
  auctionByKey[s.key] = { spec: s, doc: auction, id, travel, pickupE, pickupL, deliveryE, deliveryL, start, end, regStart, regEnd, regs: {}, bids: [] };
  const ctx = auctionByKey[s.key];

  // creation fee: hold → forfeit (settled)
  const feeHold = hold(shipper, cFee, createdAt, `auction_creation_fee_${id}`, `AUCTION_CREATION_FEE for auction ${id}, registration null`, auction.creationFeeHoldId);
  ctx.feeHold = feeHold;
  sched(createdAt, () => doFreeze(feeHold));
  sched(addM(createdAt, 0.05), () => { const t = doForfeit(feeHold, addM(createdAt, 0.05), `auction_creation_fee_${id}:forfeit`); auction.creationFeeTransactionId = t.id; });

  // notify carriers with a matching empty route about new auctions (NEW_AUCTION)
  if (['O1', 'O2', 'O4', 'P1', 'P4', 'K13', 'K14'].includes(s.key)) {
    for (const ck of ['C1', 'C2', 'C3'].slice(0, s.key.startsWith('O') ? 3 : 2)) {
      notify(ck, title, 'Hệ thống vừa tìm thấy 1 lộ trình phù hợp với xe rỗng của bạn!', id, 'NEW_AUCTION', addM(createdAt, 3 + ck.charCodeAt(1)));
    }
  }

  // registrations
  const regList = (s.regs ?? []).map((r, i) => Array.isArray(r) ? { c: r[0], v: r[1], atDate: addH(regStart, 3 + i * 5) } : { ...r, atDate: H(r.at), cancelledDate: r.cancelledAt !== undefined ? H(r.cancelledAt) : null });
  regList.forEach((r) => {
    const regId = uid(`reg:${s.key}:${r.c}`);
    if (r.atDate >= regEnd && !r.failed) throw new Error(`Registration after close in ${s.key}`);
    const reg = { _id: regId, auctionId: id, carrierId: A(r.c), vehicleId: vehicle(r.v).id, status: 'REGISTERED', paymentStatus: 'COMPLETED',
      depositStatus: s.deposit ? 'LOCKED' : 'NOT_REQUIRED', participationFeeStatus: 'PAID', participationFeeAmount: dec(pFee),
      depositAmount: s.deposit ? dec(s.deposit, 2) : null, depositHoldId: null, participationFeeTransactionId: null,
      idempotencyKey: `reg-${hex(regId, 16)}`, paymentErrorCode: null, paymentAttempt: r.failed ? 1 : 0, registeredAt: r.atDate, createdAt: r.atDate, updatedAt: addM(r.atDate, 0.1) };
    ctx.regs[r.c] = { doc: reg, carrier: r.c, vehicle: r.v };
    mongo.auction_registrations.push(reg);
    if (r.failed) {
      reg.paymentStatus = 'FAILED'; reg.participationFeeStatus = 'FAILED'; reg.depositStatus = s.deposit ? 'PENDING' : 'NOT_REQUIRED';
      reg.paymentErrorCode = 'WALLET_422';
      // The carrier had moved most of its balance into a pending withdrawal shortly before.
      sched(addH(r.atDate, -2), () => scheduleBigWithdrawal(r.c, addH(r.atDate, -2), s.deposit ?? pFee), 1);
      sched(r.atDate, () => {
        if (available(r.c) >= (s.deposit ?? pFee)) throw new Error('Failed registration would have succeeded: ' + s.key);
        txRow(r.c, s.deposit ? 'FREEZE' : 'AUCTION_FEE', s.deposit ?? pFee, r.atDate, { status: 'FAILED', ref: `${regId}:deposit:hold`,
          desc: 'Insufficient available balance' });
      }, 2);
      return;
    }
    if (s.deposit) {
      const h = hold(r.c, s.deposit, r.atDate, `${regId}:deposit:hold`, `AUCTION_DEPOSIT for auction ${id}, registration ${regId}`);
      reg.depositHoldId = h.id; ctx.regs[r.c].hold = h;
      sched(r.atDate, () => doFreeze(h));
    }
    sched(addM(r.atDate, 0.05), () => { const t = doCharge(r.c, pFee, addM(r.atDate, 0.05), `${regId}:fee:charge`, `AUCTION_PARTICIPATION_FEE for auction ${id}, registration ${regId}`); reg.participationFeeTransactionId = t.id; });
    if (r.cancelledDate) {
      reg.status = 'CANCELLED'; reg.updatedAt = r.cancelledDate;
      if (ctx.regs[r.c].hold) { reg.depositStatus = 'REFUNDED'; sched(r.cancelledDate, () => doUnfreeze(ctx.regs[r.c].hold, r.cancelledDate, `${regId}:deposit:release`)); }
    }
  });

  // bids
  const bidRows = [];
  if (s.bids) {
    s.bids.forEach(([c, amt, at], i) => bidRows.push({ c, amt, at: H(at), i }));
  } else if (s.sealedBids) {
    Object.entries(s.sealedBids).forEach(([c, amt], i) => bidRows.push({ c, amt, at: addH(start, (sc.roomHours ?? 4) * (0.2 + i * 0.25)), i }));
  } else if (s.bidPath) {
    const all = Object.entries(s.bidPath).flatMap(([c, list]) => list.map((amt) => ({ c, amt }))).sort((x, y) => y.amt - x.amt);
    const room = (end - start);
    all.forEach((b, i) => bidRows.push({ ...b, at: new Date(start.getTime() + room * (0.08 + 0.84 * (i / Math.max(1, all.length - 1)))), i }));
  }
  let lowest = null;
  const perCarrier = {};
  bidRows.sort((x, y) => x.at - y.at).forEach((b, i) => {
    if (b.amt > s.maxPrice) throw new Error(`Bid above max in ${s.key}`);
    if (!ctx.regs[b.c] || ctx.regs[b.c].doc.paymentStatus !== 'COMPLETED') throw new Error(`Bid by unregistered ${b.c} in ${s.key}`);
    if (b.at < start || b.at >= end) throw new Error(`Bid outside room in ${s.key}`);
    if (s.type === 'PUBLIC' && lowest !== null && b.amt > lowest - s.step) throw new Error(`Bid ${b.amt} does not beat ${lowest} by step in ${s.key}`);
    perCarrier[b.c] = (perCarrier[b.c] ?? 0) + 1;
    if (perCarrier[b.c] > s.maxBids) throw new Error(`Too many bids by ${b.c} in ${s.key}`);
    lowest = lowest === null ? b.amt : Math.min(lowest, b.amt);
    const bid = { _id: uid(`bid:${s.key}:${i}`), auctionId: id, carrierId: A(b.c), bidAmount: dec(b.amt, 2), bidTime: b.at, idempotencyKey: `bid-${hex(s.key + i, 16)}` };
    mongo.bids.push(bid);
    ctx.bids.push({ ...b, id: bid._id });
  });

  if (auction.status === 'CANCELLED') {
    auction.updatedAt = H(sc.cancelAtH);
    mongo.auctions.push(auction);
    continue;
  }
  if (auction.status !== 'COMPLETED') { auction.updatedAt = auction.status === 'OPEN' ? start : createdAt; mongo.auctions.push(auction); continue; }

  // ── award flow ──
  const sortedBids = [...ctx.bids].sort((x, y) => x.amt - y.amt || x.at - y.at);
  auction.updatedAt = addM(end, 1);
  if (s.awardStatus === 'NO_WINNER' || (!s.attempts && s.type === 'PUBLIC')) {
    if (sortedBids.length) throw new Error('NO_WINNER auction has bids: ' + s.key);
    auction.awardStatus = 'NO_WINNER';
    mongo.auctions.push(auction);
    continue;
  }
  if (!s.attempts) { mongo.auctions.push(auction); continue; } // sealed, waiting for the shipper to pick a winner
  const firstBid = s.type === 'SEALED' ? ctx.bids.find((b) => b.c === s.sealedWinner) : sortedBids[0];
  if (firstBid.c !== s.attempts[0].c) throw new Error(`Attempt 1 in ${s.key} must go to ${firstBid.c}`);
  const backups = [];
  for (const b of sortedBids) if (b.c !== firstBid.c && !backups.find((x) => x.c === b.c) && backups.length < 3) backups.push(b);
  const chosen = [firstBid, ...backups].slice(0, s.attempts.length);
  s.attempts.forEach((at, i) => { if (!chosen[i] || chosen[i].c !== at.c) throw new Error(`Attempt ${i + 1} carrier mismatch in ${s.key}`); });
  let attemptStart = addM(end, 1);
  s.attempts.forEach((at, i) => {
    const bid = chosen[i];
    const attemptId = uid(`attempt:${s.key}:${i}`);
    const attempt = { attemptId, attemptNumber: i + 1, bidId: bid.id, carrierId: A(at.c), bidAmount: bid.amt.toFixed(2), status: at.status,
      signingDeadlineAt: null, tripId: null, contractId: null, failureReason: null };
    auction.awardAttempts.push(attempt);
    if (at.status === 'QUEUED') return;
    const t0 = at.trip?.startDelayH ? addH(end, at.trip.startDelayH) : attemptStart;
    auction.winningBidId = bid.id;
    const tripKey = at.trip.key;
    const tripId = uid('trip:' + tripKey);
    attempt.tripId = tripId; attempt.contractId = uid('contract:' + tripKey);
    auction.awardTripId = tripId;
    const deadline0 = addH(t0, 24);
    attempt.signingDeadlineAt = deadline0;
    const reg = ctx.regs[at.c];
    tripSpecs.push({ ...at.trip, tripId, auctionKey: s.key, attemptId, bidId: bid.id, carrier: at.c, shipper, price: bid.amt, reg, t0, deadline0, attemptStatus: at.status });
    const short = vnShort(deadline0);
    notify(at.c, 'Bạn được mời ký hợp đồng vận chuyển', `Bạn đang được xét cho phiên ${title}. Vui lòng ký hợp đồng trước ${short}.`, id,
      'AUCTION_AWARD_INVITATION', addM(t0, 0.2), `auction:${id}:attempt:${attemptId}:carrier-invited`);
    notify(shipper, 'Đang chờ nhà xe ký hợp đồng', `Nhà xe được xét cho phiên ${title} có 24 giờ để ký. Hệ thống sẽ mời nhà xe tiếp theo nếu quá hạn.`, id,
      'AUCTION_AWARD_PENDING', addM(t0, 0.2), `auction:${id}:attempt:${attemptId}:shipper-invited`);
    if (at.status === 'CARRIER_EXPIRED') {
      attempt.failureReason = 'Nhà xe không ký hợp đồng đúng hạn';
      const exp = addM(deadline0, 0.5);
      reg.doc.depositStatus = reg.hold ? 'REFUNDED' : reg.doc.depositStatus; reg.doc.updatedAt = exp;
      if (reg.hold) sched(exp, () => doUnfreeze(reg.hold, exp, `${reg.doc._id}:deposit:award-attempt:${attemptId}`));
      notify(at.c, 'Lượt nhận chuyến đã hết hạn', `Bạn chưa ký hợp đồng phiên ${title} trong thời hạn 24 giờ. Hệ thống đang xét nhà xe dự phòng tiếp theo nếu còn.`, id,
        'AUCTION_AWARD_EXPIRED', exp, `auction:${id}:attempt:${attemptId}:carrier-expired`);
      notify(shipper, 'Nhà xe được xét chưa ký đúng hạn', 'Nhà xe vừa được xét không ký đúng hạn. Hệ thống đang xử lý nhà xe dự phòng tiếp theo nếu còn; nếu không còn nhà xe nào ký, phí tạo phiên sẽ được hoàn.', id,
        'AUCTION_BACKUP_CARRIER_INVITED', exp, `auction:${id}:attempt:${attemptId}:shipper-expired`);
      attemptStart = addM(exp, 0.5);
      return;
    }
    const carrierSign = addH(t0, at.status === 'SHIPPER_EXPIRED' ? 3 : 1.5);
    if (at.status === 'AWAITING_CARRIER_SIGNATURE') { auction.awardStatus = 'AWAITING_CARRIER_SIGNATURE'; return; }
    attempt.signingDeadlineAt = addH(carrierSign, 24);
    notify(shipper, 'Nhà xe đã ký hợp đồng', `Nhà xe đã ký hợp đồng phiên ${title}. Vui lòng ký trong 24 giờ tiếp theo.`, id,
      'AUCTION_SHIPPER_SIGNATURE_REQUIRED', addM(carrierSign, 0.3), `auction:${id}:attempt:${attemptId}:shipper-sign`);
    if (at.status === 'AWAITING_SHIPPER_SIGNATURE') { auction.awardStatus = 'AWAITING_SHIPPER_SIGNATURE'; return; }
    if (at.status === 'SHIPPER_EXPIRED') {
      const exp = addM(attempt.signingDeadlineAt, 0.5);
      attempt.failureReason = 'Chủ hàng không ký hợp đồng đúng hạn';
      auction.awardStatus = 'SHIPPER_SIGNATURE_EXPIRED'; auction.awardError = attempt.failureReason; auction.awardCleanupCompleted = true;
      for (const r of Object.values(ctx.regs)) if (r.hold) { r.doc.depositStatus = 'REFUNDED'; r.doc.updatedAt = exp; sched(exp, () => doUnfreeze(r.hold, exp, `${r.doc._id}:deposit:award-unsuccessful`)); }
      notify(shipper, 'Hợp đồng đã hết hạn ký', `Bạn chưa ký hợp đồng phiên ${title} trong thời hạn 24 giờ. Hệ thống đã dừng việc mời nhà xe dự phòng.`, id,
        'AUCTION_SHIPPER_SIGNATURE_EXPIRED', exp, `auction:${id}:attempt:${attemptId}:shipper-expired`);
      notify(at.c, 'Phiên đấu giá đã dừng xét nhà xe', `Chủ hàng chưa ký hợp đồng phiên ${title} đúng hạn. Bạn không bị xem là bên vi phạm thời hạn ký.`, id,
        'AUCTION_AWARD_CLOSED', exp, `auction:${id}:attempt:${attemptId}:carrier-closed`);
      auction.updatedAt = exp;
      return;
    }
    // SIGNED
    const shipperSign = addH(carrierSign, 1);
    auction.awardStatus = 'SIGNED'; auction.awardCleanupCompleted = true; auction.updatedAt = addM(shipperSign, 1);
    for (const r of Object.values(ctx.regs)) {
      if (r.carrier === at.c || !r.hold || r.doc.depositStatus !== 'LOCKED') continue;
      r.doc.depositStatus = 'REFUNDED'; r.doc.updatedAt = addM(shipperSign, 1);
      sched(addM(shipperSign, 1), () => doUnfreeze(r.hold, addM(shipperSign, 1), `${r.doc._id}:deposit:award-loser`));
    }
    notify(shipper, 'Hợp đồng đã được ký đầy đủ', `Nhà xe và chủ hàng đã ký hợp đồng cho phiên ${title}.`, id, 'AUCTION_CONTRACT_SIGNED', addM(shipperSign, 1),
      `auction:${id}:attempt:${attemptId}:signed-shipper`);
    notify(at.c, 'Hợp đồng đã được ký đầy đủ', `Chủ hàng đã ký hợp đồng phiên ${title}. Chuyến xe đã sẵn sàng để phân công tài xế.`, id, 'AUCTION_CONTRACT_SIGNED', addM(shipperSign, 1),
      `auction:${id}:attempt:${attemptId}:signed-carrier`);
  });
  if (s.awardStatus === 'NO_CARRIER_SIGNED') {
    const last = auction.awardAttempts[auction.awardAttempts.length - 1];
    const fin = addM(last.signingDeadlineAt, 1);
    auction.awardStatus = 'NO_CARRIER_SIGNED'; auction.awardError = 'Người thắng và các nhà xe dự phòng đều không ký hợp đồng đúng hạn';
    auction.awardCleanupCompleted = true; auction.creationFeeStatus = 'REFUNDED'; auction.updatedAt = fin;
    sched(fin, () => { const t = doRefund(shipper, cFee, fin, `auction_creation_fee_${id}:refund`, `AUCTION_CREATION_FEE_REFUND for auction ${id}, registration null`); auction.creationFeeTransactionId = t.id; }, 5);
    notify(shipper, 'Phiên đấu giá không tìm được nhà xe', 'Người thắng và tối đa 3 nhà xe dự phòng đều không ký đúng hạn. Phí tạo phiên đã được hoàn vào ví.', id,
      'AUCTION_NO_CARRIER_SIGNED', fin, `auction:${id}:no-carrier-signed`);
  }
  mongo.auctions.push(auction);
}

// A carrier moves most of its balance into a withdrawal right before a registration that then fails.
const withdrawals = [];
function scheduleBigWithdrawal(k, at, need) {
  const amount = Math.floor((available(k) - need / 2) / 100000) * 100000;
  if (amount <= 0) return;
  const w = { k, amount, at, status: 'PENDING', bank: 'Techcombank', number: '19036847215012', holder: acct(k).company.name.toUpperCase() };
  withdrawals.push(w);
  runWithdrawal(w);
}
function runWithdrawal(w) {
  w.id = uid(`wd:${w.k}:${w.at.getTime()}`);
  const h = hold(w.k, w.amount, w.at, `WITHDRAWAL_HOLD:${w.id}`, `Hold for withdrawal request ${w.id}`, uid('wdhold:' + w.id));
  doFreeze(h, { autoFund: false });
  h.row.idempotency_key = null;
  w.hold = h;
}

// ───────────── TRIPS / CONTRACTS ─────────────
const tripRows = [];
const tripByKey = {};
const driverSessions = [];
for (const t of tripSpecs) {
  const ctx = auctionByKey[t.auctionKey];
  const s = ctx.spec;
  const from = PLACES[s.from], to = PLACES[s.to];
  const reg = t.reg;
  const contractId = uid('contract:' + t.key);
  const created = t.t0;
  const carrierSign = t.attemptStatus === 'AWAITING_CARRIER_SIGNATURE' || t.attemptStatus === 'CARRIER_EXPIRED' ? null : addH(created, t.attemptStatus === 'SHIPPER_EXPIRED' ? 3 : 1.5);
  const shipperSign = ['SIGNED'].includes(t.attemptStatus) ? addH(carrierSign, 1) : null;
  // Schedule. Active trips take their windows from "now" so progress makes sense.
  let pickupE = ctx.pickupE, pickupL = ctx.pickupL, deliveryE = ctx.deliveryE, deliveryL = ctx.deliveryL;
  if (t.startDelayH) { pickupE = addH(pickupE, 24); pickupL = addH(pickupL, 24); deliveryE = addH(deliveryE, 24); deliveryL = addH(deliveryL, 24); }
  const travel = ctx.travel;
  let pickedAt = null, departAt = null, deliveredAt = null, completedAt = null, cancelledAt = null;
  if (t.status === 'IN_TRANSIT') {
    departAt = H(-travel * t.progress); pickedAt = addM(departAt, -35);
    pickupE = addH(pickedAt, -1.5); pickupL = addH(pickupE, 4); deliveryL = addH(departAt, travel + 3); deliveryE = addH(deliveryL, -4);
  } else if (t.status === 'PICKED_UP') {
    pickedAt = H(-1); pickupE = addH(pickedAt, -1.2); pickupL = addH(pickupE, 4); deliveryL = addH(pickupL, travel + 3); deliveryE = addH(deliveryL, -4);
  } else if (t.status === 'WAITING_PICKUP' && t.key !== 'T19' && t.key !== 'T20') {
    pickupE = D(1, 7); pickupL = D(1, 11); deliveryL = addH(pickupL, travel + 3); deliveryE = addH(deliveryL, -4);
  } else if (['COMPLETED', 'DELIVERED'].includes(t.status) || t.cancelledLate) {
    pickedAt = addM(pickupE, 50); departAt = addM(pickedAt, 35);
    deliveredAt = addM(deliveryL, t.lateMin ?? -60);
    if (t.status === 'COMPLETED') completedAt = addM(deliveredAt, 95);
    if (t.cancelledLate) { deliveredAt = null; cancelledAt = addM(deliveryL, t.lateMin); }
  }
  if (t.status === 'CANCELLED' && !t.cancelledLate) {
    cancelledAt = t.contract === 'EXPIRED' ? addM(t.attemptStatus === 'SHIPPER_EXPIRED' ? addH(carrierSign, 24) : t.deadline0, 0.5) : addH(shipperSign, 20);
  }
  const hasDeposit = !!(reg.hold);
  const lateEnabled = hasDeposit;
  const tripIdx = tripRows.length;
  // driver assignment (V3.1 code grants)
  let driverId = null, sessionId = null, assignmentVersion = 0;
  const grants = [];
  const dkey = t.driver;
  if (dkey) {
    const assignAt = addH(shipperSign, 2);
    const versions = t.reissued ? 2 : 1;
    for (let v = 1; v <= versions; v++) {
      const issued = v === 1 ? assignAt : addH(assignAt, 3);
      const gid = uid(`grant:${t.key}:${v}`);
      const redeemed = t.grantOnly ? null : addM(issued, 12 + v * 3);
      const sid = redeemed ? uid(`dsession:${t.key}:${v}`) : null;
      const closedAt = completedAt ?? cancelledAt ?? deliveredAt;
      const revoked = v < versions ? addH(issued, 3) : null;
      grants.push({ id: gid, trip_id: t.tripId, driver_profile_id: driver(dkey).id, carrier_id: A(t.carrier), assignment_version: v,
        secret_hash: hex64('grant-secret' + gid), state: revoked ? 'REVOKED' : redeemed ? 'REDEEMED' : 'ISSUED',
        expires_at: t.grantOnly ? H(22) : addH(issued, 24), issued_by: A(t.carrier), issued_at: issued,
        redeem_request_id: redeemed ? uid('redeem' + gid) : null, driver_session_id: sid, redeemed_at: redeemed,
        session_revoked_at: revoked ?? (closedAt && closedAt < NOW && t.status !== 'DELIVERED' ? addM(closedAt, 1) : null),
        revoked_at: revoked, revoke_reason: revoked ? 'REISSUED' : null });
      if (sid) {
        driverSessions.push({ id: sid, grant_id: gid, trip_id: t.tripId, driver_profile_id: driver(dkey).id, assignment_version: v,
          redeem_request_id: uid('redeem' + gid), refresh_hash: hex64('refresh' + sid), previous_refresh_hash: hex64('refresh-prev' + sid),
          rotated_at: addH(redeemed, 6), replay_cipher: null, replay_expires_at: null,
          expires_at: revoked ? revoked : closedAt && t.status !== 'DELIVERED' ? addM(closedAt, 1) : H(48 + v),
          revoked_at: revoked ?? (closedAt && t.status !== 'DELIVERED' ? addM(closedAt, 1) : null), created_at: redeemed });
      }
      if (v === versions) { sessionId = sid; }
    }
    driverId = driver(dkey).id; assignmentVersion = versions;
  }
  const tripStatus = t.status;
  const updatedAt = completedAt ?? cancelledAt ?? deliveredAt ?? pickedAt ?? (sessionId ? grants[grants.length - 1].redeemed_at : null) ?? shipperSign ?? carrierSign ?? created;
  const routeVersion = ['T05', 'T14'].includes(t.key) ? 2 : 1;
  const trip = { id: t.tripId, shipper_id: A(t.shipper), carrier_id: A(t.carrier), vehicle_id: vehicle(reg.vehicle).id,
    pickup_location: ctx.doc.origin, delivery_location: ctx.doc.destination, agreed_price: t.price.toFixed(2), status: tripStatus,
    cancellation_reason: tripStatus !== 'CANCELLED' ? null : t.contract === 'EXPIRED' ? 'Hợp đồng hết hạn do không được ký đúng thời hạn'
      : t.cancelledLate ? 'Chủ hàng hủy chuyến do xe trễ hơn 3 giờ so với cam kết giao hàng.' : t.cancelReason,
    created_at: created, updated_at: updatedAt, driver_id: driverId, assignment_pin_hash: null,
    auction_id: ctx.id, winning_bid_id: t.bidId, expected_delivery_at: deliveryL, delivered_at: deliveredAt,
    deposit_hold_id: hasDeposit ? reg.hold.id : null, deposit_amount: hasDeposit ? s.deposit.toFixed(2) : null, deposit_released_at: null,
    award_attempt_id: t.attemptId, driver_account_id: null, assignment_pin_expires_at: null, assignment_pin_attempts: 0,
    pickup_latitude: from.lat, pickup_longitude: from.lng, pickup_label: from.name, pickup_address: from.address, pickup_coordinate_source: 'USER_CONFIRMED',
    delivery_latitude: to.lat, delivery_longitude: to.lng, delivery_label: to.name, delivery_address: to.address, delivery_coordinate_source: 'USER_CONFIRMED',
    route_version: routeVersion, award_route_snapshot_hash: sha('route' + t.tripId), assignment_version: assignmentVersion, driver_session_id: sessionId,
    declared_goods_value: s.goodsValue ? s.goodsValue.toFixed(2) : null, cargo_snapshot_hash: sha('cargo' + t.tripId) };
  if (routeVersion === 2) {
    // The shipper moved the pickup pin to the warehouse gate after the award; v1 kept the auction's coordinates.
    trip.pickup_latitude = +(from.lat + 0.0013).toFixed(6); trip.pickup_longitude = +(from.lng - 0.0009).toFixed(6);
  }
  tripRows.push(trip);
  tripByKey[t.key] = { trip, spec: t, ctx, from, to, pickedAt, departAt, deliveredAt, completedAt, cancelledAt, carrierSign, shipperSign, grants, sessionId, dkey, travel };
  grants.forEach((g) => add('contract', 'trip_driver_grants', g));

  // contract + signatures
  const contractStatus = t.contract ?? (tripStatus === 'CANCELLED' && !t.contract ? 'CANCELLED' : 'SIGNED');
  add('contract', 'contracts', { id: contractId, trip_id: t.tripId, shipper_id: A(t.shipper), carrier_id: A(t.carrier), contract_code: 'AUC-' + t.attemptId,
    pdf_url: null, pdf_hash_sha256: contractStatus === 'SIGNED' || contractStatus === 'CANCELLED' ? sha('pdf' + contractId) : null, status: contractStatus,
    created_at: created, updated_at: contractStatus === 'EXPIRED' ? cancelledAt : contractStatus === 'CANCELLED' ? cancelledAt : shipperSign ?? carrierSign ?? created,
    signing_deadline_at: carrierSign ? addH(carrierSign, 24) : t.deadline0 });
  const ip = (k) => `${k.startsWith('S') ? '113.161' : '27.72'}.${parseInt(hex(k + t.key, 2), 16) % 200 + 20}.${parseInt(hex(t.key + k, 2), 16) % 250 + 3}`;
  if (carrierSign) add('contract', 'contract_signatures', { id: uid('sig:c:' + t.key), contract_id: contractId, account_id: A(t.carrier), role: 'CARRIER', ip_address: ip(t.carrier), otp_code_hashed: null, otp_expires_at: null, otp_sent_at: null, otp_attempts: 0, signed_at: carrierSign });
  if (shipperSign) add('contract', 'contract_signatures', { id: uid('sig:s:' + t.key), contract_id: contractId, account_id: A(t.shipper), role: 'SHIPPER', ip_address: ip(t.shipper), otp_code_hashed: null, otp_expires_at: null, otp_sent_at: null, otp_attempts: 0, signed_at: shipperSign });
  if (contractStatus === 'WAITING_SIGNATURE' || contractStatus === 'DRAFT') {
    // the party still to sign has an unsigned row only after opening the contract; keep the table honest with nothing extra.
  }
  // route point audit (v1 at award; v2 when the shipper moved a pin)
  add('contract', 'trip_route_point_audits', { id: uid('rpa1:' + t.key), trip_id: t.tripId, actor_id: A(t.shipper), route_version: 1,
    previous_pickup_latitude: null, previous_pickup_longitude: null, previous_delivery_latitude: null, previous_delivery_longitude: null,
    pickup_latitude: from.lat, pickup_longitude: from.lng, delivery_latitude: to.lat, delivery_longitude: to.lng, confirmed_at: addM(created, 0.1) });
  if (routeVersion === 2) add('contract', 'trip_route_point_audits', { id: uid('rpa2:' + t.key), trip_id: t.tripId, actor_id: A(t.shipper), route_version: 2,
    previous_pickup_latitude: from.lat, previous_pickup_longitude: from.lng, previous_delivery_latitude: to.lat, previous_delivery_longitude: to.lng,
    pickup_latitude: trip.pickup_latitude, pickup_longitude: trip.pickup_longitude, delivery_latitude: to.lat, delivery_longitude: to.lng, confirmed_at: addH(shipperSign ?? created, 1) });

  // money: deposit release / late penalties when the trip closes
  if (hasDeposit) {
    const h = reg.hold;
    const late = t.lateMin > 0 || t.cancelledLate;
    if (late && lateEnabled) {
      const tiers = t.lateMin < 60 ? 1 : t.lateMin <= 180 ? 2 : 3;
      const pct = [0, 5, 50, 100];
      const pts = [0, 5, 5, 10];
      for (let tier = 1; tier <= tiers; tier++) {
        const at = addM(deliveryL, tier === 1 ? 1 : tier === 2 ? 61 : 181);
        const total = s.deposit * pct[tier] / 100, prev = s.deposit * pct[tier - 1] / 100, inc = total - prev;
        const settleId = uid(`late:${t.key}:${tier}`);
        add('contract', 'trip_delay_settlements', { id: settleId, trip_id: t.tripId, tier, late_minutes: tier === 1 ? 1 : tier === 2 ? 61 : 181,
          cumulative_penalty_percent: pct[tier], total_compensation_amount: total.toFixed(2), incremental_compensation_amount: inc.toFixed(2), points_deducted: pts[tier],
          wallet_status: 'COMPLETED', reputation_status: 'COMPLETED', notification_status: 'COMPLETED', overall_status: 'COMPLETED', last_error: null,
          attempts: t.key === 'T08' && tier === 2 ? 2 : 1, created_at: at, updated_at: t.key === 'T08' && tier === 2 ? addM(at, 1) : addM(at, 0.1) });
        sched(addM(at, 0.05), () => doTransferFromHold(h, t.shipper, inc, addM(at, 0.05), `late:${t.tripId}:tier:${tier}`, tier, t.tripId), 3);
        add('fleet', 'carrier_reputation_entries', { id: uid(`rep:${t.key}:${tier}`), carrier_id: A(t.carrier), trip_id: t.tripId, tier, points_delta: -pts[tier],
          score_after: 0, reason: `Giao hàng trễ bậc ${tier} chuyến ${t.tripId}`, created_at: addM(at, 0.1) });
        for (const who of [t.shipper, t.carrier]) {
          const role = who === t.shipper ? 'SHIPPER' : 'CARRIER';
          const shortTrip = `#${String(t.tripId).replace(/-/g, '').slice(0, 8).toUpperCase()}`;
          const msg = tier === 1 ? `Chuyến ${shortTrip} trễ ${tier === 1 ? 1 : 61} phút. Mức bồi thường hiện tại là 5% tiền đặt trước. ${role === 'SHIPPER' ? 'Vui lòng bố trí người nhận hàng tại kho; chủ hàng có thể hủy chuyến khi trễ hơn 1 giờ.' : 'Vui lòng cập nhật vị trí và thời gian dự kiến cho chủ hàng.'}`
            : tier === 2 ? `Chuyến ${shortTrip} trễ hơn 1 giờ. Mức bồi thường tăng lên 50% tiền đặt trước${role === 'SHIPPER' ? '; bạn có thể hủy chuyến.' : ' và bị trừ thêm 5 điểm uy tín.'}`
              : `Chuyến ${shortTrip} trễ hơn 3 giờ. Toàn bộ tiền đặt trước đã được chuyển bồi thường cho chủ hàng${role === 'CARRIER' ? ' và bị trừ 10 điểm uy tín' : ''}.`;
          notify(who, tier === 1 ? 'Đơn hàng có nguy cơ giao trễ' : tier === 2 ? 'Chuyến hàng trễ hơn 1 giờ' : 'Chuyến hàng trễ hơn 3 giờ', msg, t.tripId, 'LATE_DELIVERY', addM(at, 0.2),
            `late:${t.tripId}:tier:${tier}:user:${A(who)}`);
        }
      }
      const closed = completedAt ?? cancelledAt;
      if (closed) {
        trip.deposit_released_at = addM(closed, 1);
        if (tiers < 3) sched(addM(closed, 1), () => doUnfreeze(h, addM(closed, 1), `late-release:${t.tripId}`, `Release remaining trip deposit ${t.tripId}`), 4);
      }
    } else if (completedAt || (tripStatus === 'CANCELLED' && contractStatus === 'CANCELLED')) {
      const at = addM(completedAt ?? cancelledAt, 1);
      trip.deposit_released_at = at;
      sched(at, () => doUnfreeze(h, at, `late-release:${t.tripId}`, `Release remaining trip deposit ${t.tripId}`), 4);
    } else if (contractStatus === 'EXPIRED') {
      trip.deposit_released_at = addM(cancelledAt, 0.5);
    }
  }
}
// Reputation entries carry the running score.
{
  const byCarrier = {};
  for (const e of (T.fleet.carrier_reputation_entries ?? []).sort((a, b) => a.created_at - b.created_at)) {
    byCarrier[e.carrier_id] = (byCarrier[e.carrier_id] ?? 100) + e.points_delta;
    e.score_after = byCarrier[e.carrier_id];
  }
  for (const r of T.fleet.carrier_reputations) {
    const expected = byCarrier[r.carrier_id] ?? 100;
    if (expected !== r.score) throw new Error(`Reputation mismatch for ${r.carrier_id}: ${expected} vs ${r.score}`);
    const last = T.fleet.carrier_reputation_entries.filter((e) => e.carrier_id === r.carrier_id).pop();
    if (last) r.updated_at = last.created_at;
  }
}

// ───────────── trip operations: journey, milestones, GPS, handover, proofs, reviews ─────────────
const JOURNEY = [];
let gpsCount = 0;
for (const [key, x] of Object.entries(tripByKey)) {
  const { trip, spec: t, from, to, pickedAt, departAt, deliveredAt, completedAt, cancelledAt, sessionId, grants } = x;
  const driverActor = sessionId;
  const ev = (type, status, at, actor, note = null, evidence = null) => add('contract', 'journey_events', { id: uid(`je:${key}:${type}:${at.getTime()}`), trip_id: trip.id,
    actor_id: actor, event_type: type, status, note, evidence_url: evidence, recorded_at: at });
  const redeem = grants.length ? grants[grants.length - 1].redeemed_at : null;
  if (redeem) ev('DRIVER_ACCEPTED', 'WAITING_PICKUP', addM(redeem, 1), driverActor, `Tài xế ${driver(x.dkey).name} nhận chuyến bằng mã phân công.`);
  if (!pickedAt) continue;
  ev('ARRIVED_PICKUP', 'WAITING_PICKUP', addM(pickedAt, -40), driverActor, 'Đã đến cổng kho lấy hàng, chờ xếp hàng.');
  // handover at pickup
  const damagedAtPickup = key === 'T08';
  const handoverId = uid('handover:' + key);
  const photos = [0, 1].slice(0, key.charCodeAt(2) % 2 ? 2 : 1).map((i) => media(`handover_${key}_${i}`, 'handover-photos', 'png', { type: 'photo', scene: 'loading',
    caption: `Biên bản giao nhận – ${from.name}`, plate: vehicle(x.spec.reg.vehicle).plate, at: vnTime(addM(pickedAt, -5 + i)), gps: `${from.lat.toFixed(5)}, ${from.lng.toFixed(5)}`, damaged: damagedAtPickup && i === 0 }));
  const s = x.ctx.spec;
  add('contract', 'trip_handovers', { id: handoverId, trip_id: trip.id, cargo_category: s.goods.slice(0, 80),
    package_count: Math.round(s.weight * (s.goods.includes('bao') ? 40 : s.goods.includes('Container') || s.goods.includes('container') ? 1 : 55)),
    gross_weight_kg: (s.weight * 1000 * 0.97).toFixed(2), condition_status: damagedAtPickup ? 'DAMAGED' : 'GOOD',
    condition_note: damagedAtPickup ? '3 bao bị rách mép do xe nâng, đã khâu lại và chụp ảnh trước khi xếp lên xe.' : 'Hàng nguyên đai nguyên kiện, đúng số lượng trên phiếu xuất kho.',
    seal_number: s.vehicle === 'CONTAINER_TRACTOR' || s.vehicle === 'REFRIGERATED_TRUCK' ? `SEAL-${hex('seal' + key, 6).toUpperCase()}` : null,
    place_note: `Cửa xuất số ${1 + (key.charCodeAt(2) % 4)} – ${from.name}`, recorded_by: key === 'T07' ? A(trip_carrier(key)) : driverActor ?? A(trip_carrier(key)),
    recorded_by_type: key === 'T07' || !driverActor ? 'CARRIER' : 'DRIVER', recorded_at: addM(pickedAt, -3), shipper_signer_name: from.contact,
    shipper_confirmed_by: key === 'T16' ? null : A(t.shipper), shipper_confirmed_at: key === 'T16' ? null : addM(pickedAt, 2), updated_at: addM(pickedAt, 2) });
  photos.forEach((m, i) => add('contract', 'trip_handover_photos', { handover_id: handoverId, position: i, object_key: m.key }));
  ev('PICKUP_CONFIRMED', 'PICKED_UP', pickedAt, driverActor, 'Đã nhận đủ hàng, biên bản giao nhận đã ký.');
  // milestones
  const ms = milestonesFor(from, to);
  const path = [{ ...from, t: 0 }, ...ms.map((m) => ({ lat: m.lat, lng: m.lng, t: m.t })), { ...to, t: 1 }];
  const travelMs = (deliveredAt ?? cancelledAt ?? addH(departAt ?? pickedAt, x.travel)) - (departAt ?? pickedAt);
  const progressNow = t.status === 'IN_TRANSIT' ? t.progress : t.status === 'PICKED_UP' ? 0 : t.cancelledLate ? 0.86 : 1;
  const msRows = ms.map((m, i) => {
    const reached = m.t <= progressNow;
    const at = reached ? new Date((departAt ?? pickedAt).getTime() + travelMs * (m.t / Math.max(progressNow, 0.0001)) * (progressNow === 1 ? 1 : progressNow) / (progressNow === 1 ? 1 : progressNow)) : null;
    return add('contract', 'trip_milestones', { id: uid(`ms:${key}:${i}`), trip_id: trip.id, milestone_name: m.name, target_lat: +m.lat.toFixed(5), target_lng: +m.lng.toFixed(5),
      actual_lat: reached ? +(m.lat + jitter('la' + key + i, 0.0008)).toFixed(6) : null, actual_lng: reached ? +(m.lng + jitter('ln' + key + i, 0.0008)).toFixed(6) : null,
      status: reached ? 'REACHED' : 'PENDING', reached_at: reached ? new Date((departAt ?? pickedAt).getTime() + (deliveredAt || cancelledAt ? travelMs : x.travel * 3600000) * m.t) : null,
      sequence_order: i + 1, created_at: addM(trip.created_at, 0.2) });
  });
  if (departAt) ev('DEPARTED_PICKUP', 'IN_TRANSIT', departAt, driverActor, 'Xe đã rời kho, bắt đầu hành trình.');
  // tracking session + GPS samples (kept only within the 30-day GPS retention) + check-ins
  const moving = departAt && (t.status === 'IN_TRANSIT' || deliveredAt || cancelledAt);
  if (moving && driverActor) {
    const active = t.status === 'IN_TRANSIT';
    const endAt = active ? NOW : (deliveredAt ?? cancelledAt);
    const tsId = uid('ts:' + key);
    add('contract', 'trip_tracking_sessions', { id: tsId, trip_id: trip.id, driver_account_id: null, status: active ? 'ACTIVE' : 'STOPPED', started_at: departAt,
      ended_at: active ? null : addM(endAt, 2), last_received_at: active ? addM(NOW, -2) : endAt, driver_session_id: driverActor });
    if (endAt > H(-29 * 24)) {
      const span = endAt - departAt;
      const n = Math.min(active ? 16 : 12, Math.max(4, Math.round(span / 3600000 / 2)));
      for (let i = 0; i <= n; i++) {
        const f = (i / n) * progressNow;
        const p = pathPoint(path, f);
        const at = new Date(departAt.getTime() + span * (i / n));
        add('contract', 'trip_location_updates', { id: uid(`gps:${key}:${i}`), trip_id: trip.id, actor_id: driverActor, latitude: +(p.lat + jitter('g' + key + i, 0.002)).toFixed(6),
          longitude: +(p.lng + jitter('h' + key + i, 0.002)).toFixed(6), label: null, source: 'GPS', status: 'IN_TRANSIT', recorded_at: addM(at, 0.1),
          tracking_session_id: tsId, sample_id: uid(`sample:${key}:${i}`), captured_at: at, accuracy_meters: 6 + (i % 5) * 3.5, actor_role: 'DRIVER',
          milestone_id: null, actor_type: 'DRIVER_SESSION' });
        gpsCount++;
      }
    }
    msRows.filter((m) => m.status === 'REACHED').forEach((m, i) => add('contract', 'trip_location_updates', { id: uid(`chk:${key}:${i}`), trip_id: trip.id, actor_id: driverActor,
      latitude: m.actual_lat, longitude: m.actual_lng, label: m.milestone_name, source: 'CHECK_IN', status: 'IN_TRANSIT', recorded_at: addM(m.reached_at, 0.1),
      tracking_session_id: null, sample_id: null, captured_at: m.reached_at, accuracy_meters: 9.5, actor_role: 'DRIVER', milestone_id: m.id, actor_type: 'DRIVER_SESSION' }));
  }
  if (['T05', 'T13', 'T15'].includes(key) && departAt) {
    const at = addH(departAt, Math.min(5, x.travel * 0.3));
    const p = pathPoint(path, Math.min(progressNow, 0.3));
    add('contract', 'trip_location_updates', { id: uid('manual:' + key), trip_id: trip.id, actor_id: A(t.carrier), latitude: +p.lat.toFixed(6), longitude: +p.lng.toFixed(6),
      label: 'Điều phối cập nhật thủ công: xe dừng nghỉ, tài xế báo qua điện thoại', source: 'MANUAL', status: 'IN_TRANSIT', recorded_at: at, tracking_session_id: null,
      sample_id: null, captured_at: at, accuracy_meters: null, actor_role: 'CARRIER', milestone_id: null, actor_type: 'ACCOUNT' });
  }
  // legacy tracking log
  [['PICKED_UP', pickedAt, 0], ['IN_TRANSIT', departAt, 0.05], ['IN_TRANSIT', departAt && addH(departAt, x.travel * Math.min(0.5, progressNow)), Math.min(0.5, progressNow)],
    ['DELIVERED', deliveredAt, 1]].forEach(([st, at, f], i) => {
    if (!at) return;
    const p = pathPoint(path, f);
    add('contract', 'tracking_logs', { id: uid(`tl:${key}:${i}`), trip_id: trip.id, latitude: +p.lat.toFixed(6), longitude: +p.lng.toFixed(6), status: st, recorded_at: at });
  });
  if (cancelledAt && t.cancelledLate) ev('ADMIN_OVERRIDE', 'CANCELLED', cancelledAt, A(t.shipper), 'Chủ hàng hủy chuyến do xe trễ quá 3 giờ so với cam kết.');
  if (!deliveredAt) continue;
  ev('ARRIVED_DELIVERY', 'IN_TRANSIT', addM(deliveredAt, -25), driverActor, `Đã đến ${to.name}.`);
  const proofCount = key.charCodeAt(2) % 2 ? 2 : 1;
  for (let i = 0; i < proofCount; i++) {
    const m = media(`proof_${key}_${i}`, 'delivery-proofs', 'png', { type: 'photo', scene: 'delivery', caption: `Giao hàng tại ${to.name}`,
      plate: vehicle(x.spec.reg.vehicle).plate, at: vnTime(addM(deliveredAt, -6 + i * 3)), gps: `${to.lat.toFixed(5)}, ${to.lng.toFixed(5)}`, damaged: !!t.deliveryDamage && i === 0 });
    add('contract', 'delivery_proofs', { id: uid(`proof:${key}:${i}`), trip_id: trip.id, image_url: m.url,
      note: i === 0 ? (t.deliveryDamage ? `Bên nhận ghi chú: một số kiện móp/nứt khi dỡ hàng – đã lập biên bản.` : `Đã giao đủ hàng, người nhận ${to.contact} ký nhận.`) : 'Ảnh phiếu giao nhận có chữ ký và đóng dấu.',
      uploaded_at: addM(deliveredAt, -6 + i * 3) });
    if (i === 0) ev('DELIVERY_PROOF_SUBMITTED', 'DELIVERED', deliveredAt, driverActor, 'Đã tải ảnh chứng từ giao hàng.', m.url);
  }
  if (!completedAt) continue;
  ev('DELIVERY_ACCEPTED', 'COMPLETED', completedAt, A(t.shipper), t.deliveryDamage ? 'Xác nhận đã nhận hàng, có ghi chú hư hỏng kèm biên bản.' : 'Chủ hàng xác nhận đã nhận đủ hàng.');
  if (t.review) add('contract', 'trip_reviews', { id: uid('review:' + key), trip_id: trip.id, shipper_id: A(t.shipper), carrier_id: A(t.carrier), rating: t.review[0],
    comment: t.review[1], created_at: addH(completedAt, 3) });
}
function trip_carrier(key) { return tripByKey[key].spec.carrier; }

// ───────────── cargo documents ─────────────
for (const [key, x] of Object.entries(tripByKey)) {
  for (const d of x.ctx.doc.valueDocuments) add('contract', 'trip_cargo_documents', { id: uid(`tcd:${key}:${d.documentId}`), trip_id: x.trip.id, document_id: d.documentId,
    kind: d.kind, source: 'AWARD_SNAPSHOT', object_key: d.objectKey, uploaded_by: d.uploadedBy, uploaded_at: d.uploadedAt });
}
[['T01', 'INVOICE'], ['T05', 'RECEIPT'], ['T10', 'OTHER'], ['T04', 'PAYMENT_PROOF'], ['T13', 'CONTRACT'], ['T07', 'UNCLASSIFIED']].forEach(([key, kind], i) => {
  const x = tripByKey[key];
  const m = media(`supp_${key}`, 'goods-value-docs', 'pdf', { type: 'doc', title: { INVOICE: 'HÓA ĐƠN GIÁ TRỊ GIA TĂNG', RECEIPT: 'PHIẾU THU', OTHER: 'PHIẾU XUẤT KHO KIÊM VẬN CHUYỂN NỘI BỘ',
    PAYMENT_PROOF: 'ỦY NHIỆM CHI', CONTRACT: 'HỢP ĐỒNG MUA BÁN HÀNG HÓA', UNCLASSIFIED: 'BẢNG KÊ HÀNG HÓA' }[kind],
    fields: [['Bên bán', acct(x.spec.shipper).company.name], ['Hàng hóa', x.ctx.spec.goods], ['Giá trị', x.ctx.spec.goodsValue.toLocaleString('vi-VN') + ' đồng'], ['Chuyến', x.trip.id.slice(0, 8).toUpperCase()]] });
  add('contract', 'trip_cargo_documents', { id: uid('tcd-supp:' + key), trip_id: x.trip.id, document_id: keyUuid(m.key), kind, source: 'TRIP_SUPPLEMENT', object_key: m.key,
    uploaded_by: A(x.spec.shipper), uploaded_at: addH(x.trip.created_at, 5 + i) });
});

// ───────────── insurance claims ─────────────
const CLAIM_ORDER = ['DRAFT', 'NEEDS_EVIDENCE', 'READY_TO_SHARE', 'SHARED_WITH_CARRIER', 'CARRIER_ACKNOWLEDGED', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'DENIED', 'CLOSED'];
const claimText = {
  DAMAGE: ['Khi dỡ hàng phát hiện nhiều thùng bị móp, rách bao bì và hư hỏng sản phẩm bên trong do chằng buộc không chắc.', 'PHOTO', 'PACKAGING'],
  LOSS: ['Kiểm đếm tại kho nhận thiếu hàng so với biên bản giao nhận lúc lấy hàng; nhà xe chưa giải trình được.', 'CARRIER_CONFIRMATION'],
  THEFT: ['Xe dừng nghỉ qua đêm tại trạm, sáng ra phát hiện mất một số thùng hàng, đã trình báo công an địa phương.', 'POLICE_REPORT'],
};
const claimType = { T01: 'DAMAGE', T02: 'LOSS', T03: 'DAMAGE', T04: 'DAMAGE', T05: 'LOSS', T06: 'DAMAGE', T07: 'LOSS', T10: 'THEFT', T11: 'DAMAGE', T13: 'DAMAGE' };
for (const [key, x] of Object.entries(tripByKey)) {
  const status = x.spec.claim;
  if (!status) continue;
  const type = claimType[key];
  const idx = CLAIM_ORDER.indexOf(status);
  const createdAt = addH(x.deliveredAt ?? x.pickedAt, 6);
  const claimId = uid('claim:' + key);
  const amount = Math.round(x.ctx.spec.goodsValue * (type === 'THEFT' ? 0.06 : type === 'LOSS' ? 0.03 : 0.045) / 100000) * 100000;
  const shared = idx >= 3, acked = idx >= 4;
  const revision = idx >= 2 ? 2 : 1;
  const sharedAt = shared ? addH(createdAt, 20) : null;
  add('contract', 'insurance_claims', { id: claimId, trip_id: x.trip.id, shipper_id: A(x.spec.shipper), carrier_id: A(x.spec.carrier), incident_type: type,
    occurred_at: addM(x.deliveredAt ?? addH(x.pickedAt, 5), -30), description: claimText[type][0], claimed_amount: idx === 0 ? null : amount.toFixed(2), status,
    provider_reference: idx >= 5 ? `${['PVI', 'BV', 'BMI'][key.charCodeAt(2) % 3]}-BT-2026-${String(parseInt(hex('ref' + key, 5), 16) % 900000 + 100000)}` : null,
    created_at: createdAt, updated_at: idx >= 5 ? addH(createdAt, 24 * (idx - 3)) : sharedAt ?? addH(createdAt, 2), revision,
    shared_revision: shared ? revision : null, shared_at: sharedAt, shared_by: shared ? A(x.spec.shipper) : null,
    carrier_acknowledged_revision: acked ? revision : null, carrier_acknowledged_at: acked ? addH(sharedAt, 5) : null, carrier_acknowledged_by: acked ? A(x.spec.carrier) : null });
  const kinds = idx === 0 ? [] : idx === 1 ? ['PHOTO'] : ['INVOICE', ...claimText[type].slice(1), ...(type === 'DAMAGE' && idx >= 6 ? ['VIDEO'] : [])];
  if (idx === 1 && type === 'LOSS') kinds.splice(0, 1, 'RECEIPT');
  kinds.forEach((kind, i) => {
    const pdf = ['INVOICE', 'RECEIPT', 'CARRIER_CONFIRMATION', 'POLICE_REPORT'].includes(kind);
    const m = media(`claim_${key}_${i}`, 'claim-evidence', pdf ? 'pdf' : 'png', pdf
      ? { type: 'doc', title: { INVOICE: 'HÓA ĐƠN GIÁ TRỊ GIA TĂNG', RECEIPT: 'PHIẾU THU', CARRIER_CONFIRMATION: 'BIÊN BẢN XÁC NHẬN THIẾU HÀNG', POLICE_REPORT: 'GIẤY TIẾP NHẬN TIN BÁO VỀ TỘI PHẠM' }[kind],
        fields: [['Chuyến', x.trip.id.slice(0, 8).toUpperCase()], ['Bên liên quan', acct(x.spec.shipper).company.name], ['Giá trị yêu cầu', amount.toLocaleString('vi-VN') + ' đồng']] }
      : { type: 'photo', scene: kind === 'PHOTO' || kind === 'VIDEO' ? 'damage' : 'packaging', caption: kind === 'PACKAGING' ? 'Bao bì bị rách khi nhận hàng' : 'Hàng hư hỏng sau vận chuyển',
        plate: vehicle(x.spec.reg.vehicle).plate, at: vnTime(addM(createdAt, -20)), gps: `${x.to.lat.toFixed(5)}, ${x.to.lng.toFixed(5)}`, damaged: true });
    add('contract', 'insurance_claim_evidence', { id: uid(`ce:${key}:${i}`), claim_id: claimId, kind, object_key: m.key, uploaded_by: A(x.spec.shipper),
      uploaded_at: addM(createdAt, 10 + i * 7), revision: i < 1 ? 1 : revision });
  });
}

// ───────────── complaints ─────────────
const COMPLAINTS = [
  ['T04', 'S2', 'C4', 'SCHEDULE_DELAY', 'Giao trễ làm lỡ giờ cắt máng tàu', 'Xe đến cảng Đình Vũ trễ hơn 2 tiếng 30 phút so với cam kết, công ty phải trả phí lưu container và đổi chuyến tàu.', 'RESOLVED', 'SHIPPER_WIN',
    'Nhà xe chịu trách nhiệm do xuất phát muộn. Tiền đặt trước đã được khấu trừ theo chính sách trễ hạn (bậc 2) và chuyển cho chủ hàng.'],
  ['T03', 'C3', 'S1', 'CARGO_INFO_MISMATCH', 'Khối lượng thực tế cao hơn khai báo', 'Tại trạm cân, tổng khối lượng hàng là 8,6 tấn trong khi phiên đấu giá khai báo 7,5 tấn. Đề nghị chủ hàng bù chi phí vượt tải.', 'RESOLVED', 'BOTH',
    'Hai bên thống nhất chủ hàng hỗ trợ 300.000 đ chi phí phát sinh; lần sau khai báo khối lượng theo phiếu cân.'],
  ['T06', 'S1', 'C2', 'CARGO_DAMAGE_LOSS', '14 thùng nước giải khát bị móp', 'Khi dỡ hàng tại Nha Trang phát hiện 14 thùng bị móp, 3 thùng rò rỉ do chằng buộc lỏng. Đã chụp ảnh và lập biên bản với tài xế.', 'RESOLVED', 'SHIPPER_WIN',
    'Nhà xe xác nhận lỗi chằng buộc; chủ hàng tiếp tục hồ sơ bồi thường qua bảo hiểm trách nhiệm của nhà xe.'],
  ['T07', 'S2', 'C6', 'VEHICLE_DRIVER_ISSUE', 'Tài xế tắt máy, không liên lạc được', 'Trong suốt 5 tiếng xe trễ, tài xế không nghe máy và điều phối của nhà xe không nắm được vị trí xe.', 'RESOLVED', 'SHIPPER_WIN',
    'Ghi nhận vi phạm nghiêm trọng của nhà xe; tài khoản nhà xe đã bị khóa sau nhiều lần giao trễ.'],
  ['T13', 'C1', 'S1', 'DELIVERY_CONFIRMATION', 'Chủ hàng chưa xác nhận đã nhận hàng', 'Xe đã giao đủ hàng và tải ảnh chứng từ từ hôm qua nhưng chủ hàng chưa bấm xác nhận hoàn tất chuyến.', 'PENDING', null, null],
  ['T11', 'S3', 'C4', 'CARGO_DAMAGE_LOSS', 'Thùng gỗ thiết bị y tế bị nứt góc', 'Một kiện máy xét nghiệm bị nứt góc thùng gỗ, cần kiểm tra kỹ thuật trước khi lắp đặt. Đề nghị nhà xe phối hợp giám định.', 'PROCESSING', null, null],
  ['T22', 'C2', 'S3', 'PAYMENT_DEPOSIT', 'Đã ký hợp đồng nhưng chủ hàng không ký', 'Chúng tôi đã ký hợp đồng đúng hạn và giữ xe 24 giờ, đề nghị xem xét bồi thường chi phí cơ hội.', 'REJECTED', null,
    'Theo quy định nền tảng, khi chủ hàng không ký đúng hạn thì tiền đặt trước của nhà xe được hoàn đầy đủ và không phát sinh bồi thường. Tiền cọc đã hoàn ngay khi hết hạn ký.'],
  ['T12', 'C3', 'S1', 'CANCELLATION', 'Chủ hàng hủy chuyến sát ngày lấy hàng', 'Chủ hàng hủy chuyến chỉ 20 tiếng sau khi ký hợp đồng, nhà xe đã từ chối hai đơn khác để giữ xe.', 'RESOLVED', 'BOTH',
    'Chủ hàng hủy trước thời gian lấy hàng theo điều khoản; hai bên thống nhất ưu tiên nhà xe cho phiên tiếp theo.'],
  ['T15', 'S1', 'C2', 'CONDUCT', 'Tài xế có thái độ thiếu hợp tác', 'Tài xế lớn tiếng với nhân viên kho khi được yêu cầu xếp hàng theo sơ đồ.', 'PENDING', null, null],
  ['T09', 'S3', 'C6', 'OTHER', 'Đề nghị hỗ trợ chi phí điều xe thay thế', 'Do phải hủy chuyến vì xe trễ quá 3 giờ, công ty phải thuê xe khác với giá cao hơn 4 triệu đồng.', 'RESOLVED', 'BOTH',
    'Khoản bồi thường trễ hạn (100% tiền đặt trước) đã được chuyển cho chủ hàng; phần chênh lệch hai bên tự thỏa thuận.'],
  ['T14', 'S2', 'C1', 'VEHICLE_DRIVER_ISSUE', 'Xe nhận hàng khác biển số đăng ký', 'Xe đến lấy hàng mang biển số khác với xe đã đăng ký trong phiên đấu giá. Đề nghị nhà xe giải trình.', 'PROCESSING', null, null],
];
COMPLAINTS.forEach(([key, rep, res, category, title, description, status, decision, resolution], i) => {
  const x = tripByKey[key];
  const createdAt = addH(x.deliveredAt ?? x.cancelledAt ?? x.pickedAt ?? x.carrierSign ?? x.trip.created_at, key === 'T14' ? -4 : 3);
  const evidence = ['CARGO_DAMAGE_LOSS', 'VEHICLE_DRIVER_ISSUE', 'CARGO_INFO_MISMATCH'].includes(category)
    ? media(`complaint_${i}`, 'complaints', 'png', { type: 'photo', scene: category === 'CARGO_INFO_MISMATCH' ? 'scale' : category === 'VEHICLE_DRIVER_ISSUE' ? 'truck' : 'damage',
      caption: title, plate: vehicle(x.spec.reg.vehicle).plate, at: vnTime(addM(createdAt, -30)), gps: `${x.to.lat.toFixed(5)}, ${x.to.lng.toFixed(5)}`, damaged: category === 'CARGO_DAMAGE_LOSS' }).url : null;
  const cid = uid('complaint:' + i);
  const closed = ['RESOLVED', 'REJECTED'].includes(status);
  add('contract', 'complaints', { id: cid, trip_id: x.trip.id, reporter_id: A(rep), respondent_id: A(res), title, description, status, decision, resolution,
    created_at: createdAt, updated_at: closed ? addH(createdAt, 30) : status === 'PROCESSING' ? addH(createdAt, 5) : createdAt, evidence_url: evidence, category });
  const msgs = [[rep, 'Đã gửi khiếu nại, mong quản trị viên xem xét sớm.', 0.2]];
  if (status !== 'PENDING') msgs.push(['A1', 'Bộ phận hỗ trợ đã tiếp nhận và đang liên hệ hai bên để xác minh.', 4]);
  if (status !== 'PENDING') msgs.push([res, res.startsWith('C') ? 'Nhà xe đã nắm thông tin, sẽ gửi giải trình và hình ảnh trong hôm nay.' : 'Chúng tôi đã cung cấp đầy đủ chứng từ, đề nghị xem lại.', 6]);
  if (closed) msgs.push(['A2', resolution, 30]);
  if (status === 'PENDING' && i % 2) msgs.push([rep, 'Bổ sung: đã gọi điện nhưng bên kia chưa phản hồi.', 8]);
  msgs.forEach(([who, message, h], j) => add('contract', 'complaint_messages', { id: uid(`cm:${i}:${j}`), complaint_id: cid, sender_id: A(who),
    sender_role: acct(who).role, message, created_at: addH(createdAt, h) }));
});

// ───────────── wallet extras: withdrawals, unpaid orders ─────────────
const WITHDRAWALS = [
  ['S1', 15000000, -80, 'APPROVED', 'Vietcombank', '0071000584213'], ['S1', 20000000, -18, 'APPROVED', 'Vietcombank', '0071000584213'], ['S1', 5000000, -0.5, 'PENDING', 'Vietcombank', '0071000584213'],
  ['C1', 8000000, -60, 'APPROVED', 'BIDV', '31410002587469'], ['C1', 6000000, -9, 'APPROVED', 'BIDV', '31410002587469'], ['C1', 3000000, -1, 'PENDING', 'BIDV', '31410002587469'],
  ['C2', 4000000, -40, 'REJECTED', 'MB Bank', '0902748365001'], ['C3', 5000000, -33, 'APPROVED', 'Sacombank', '070112485736'], ['C4', 3000000, -20, 'REJECTED', 'VietinBank', '108872561349'],
  ['S2', 10000000, -14, 'APPROVED', 'ACB', '24681357'], ['S3', 12000000, -7, 'PENDING', 'Techcombank', '19032846175018'],
];
WITHDRAWALS.forEach(([k, amount, d, status, bank, number], i) => {
  const at = D(d, 10 + (i % 6));
  const w = { k, amount, at, status, bank, number, holder: (acct(k).company?.name ?? acct(k).name).toUpperCase() };
  withdrawals.push(w);
  sched(at, () => {
    runWithdrawal(w);
    if (status === 'PENDING') return;
    const done = addH(at, 5 + (i % 3) * 6);
    w.processedAt = done;
    w.processedBy = A(i % 2 ? 'A2' : 'A1');
    sched(done, () => {
      wallet(k).frozen -= amount; w.hold.remaining = 0;
      txRow(k, 'UNFREEZE', amount, done, {});
      if (status === 'APPROVED') { wallet(k).balance -= amount; txRow(k, 'WITHDRAW', amount, addM(done, 0.01), { ref: `WITHDRAWAL:${w.id}`, desc: `Approved manual withdrawal ${w.id}` }); }
    }, 7);
  }, 1);
});
const UNPAID = [['S1', 2000000, -0.1, 'CREATED'], ['S1', 5000000, -30, 'EXPIRED'], ['C1', 1000000, -12, 'CANCELLED'], ['C2', 3000000, -25, 'FAILED'],
  ['S2', 500000, -3, 'EXPIRED'], ['S4', 2000000, -0.05, 'CREATED'], ['C5', 1500000, -1, 'CANCELLED'], ['S5', 1000000, -4, 'EXPIRED']];
UNPAID.forEach(([k, amount, d, status], i) => {
  const at = status === 'CREATED' ? H(d * 1) : D(d, 14 + i % 5);
  orderRows.push({ id: uid('order-unpaid:' + i), account_id: A(k), invoice_number: `BBTOPUP_${Math.floor(at.getTime() / 1000)}_${hex('unpaid' + i, 8)}`, amount: amount.toFixed(2),
    provider: 'SEPAY', status, provider_transaction_id: status === 'FAILED' ? hex('failtx' + i, 13) : null, checkout_url: 'https://pay-sandbox.sepay.vn/v1/checkout/init',
    expires_at: addM(at, 15), paid_at: null, created_at: at, updated_at: status === 'CREATED' ? at : addM(at, status === 'EXPIRED' ? 16 : 4) });
});

// ───────────── run the ledger ─────────────
const byTime = (a, b) => a.at - b.at || a.order - b.order || a.seq - b.seq;
ops.sort(byTime);
for (let i = 0; i < ops.length; i++) {
  const before = ops.length;
  ops[i].fn();
  // operations scheduled while running (e.g. a withdrawal's approval) are merged back in time order
  if (ops.length > before) { const rest = ops.splice(i + 1).sort(byTime); ops.push(...rest); }
}
for (const [k, w] of Object.entries(wallets)) {
  if (w.balance < -0.001 || w.frozen < -0.001 || w.frozen > w.balance + 0.001) throw new Error(`Wallet ${k} inconsistent: ${w.balance} / ${w.frozen}`);
}
for (const [k, w] of Object.entries(wallets)) add('wallet', 'wallets', { id: w.id, account_id: A(k), balance: w.balance.toFixed(2), frozen_balance: w.frozen.toFixed(2),
  version: txRows.filter((t) => t.wallet_id === w.id).length, created_at: w.created, updated_at: w.updated });
withdrawals.forEach((w) => add('wallet', 'withdrawal_requests', { id: w.id, account_id: A(w.k), amount: w.amount.toFixed(2), bank_name: w.bank, bank_account_number: w.number,
  account_holder_name: w.holder, status: w.status, processed_by: w.processedBy ?? null,
  rejection_reason: w.status === 'REJECTED' ? (w.k === 'C2' ? 'Tên chủ tài khoản không khớp với tên doanh nghiệp đã xác minh.' : 'Số tài khoản không tồn tại tại ngân hàng thụ hưởng, vui lòng kiểm tra lại.') : null,
  processed_at: w.processedAt ?? null, created_at: w.at, updated_at: w.processedAt ?? w.at }));
T.wallet.payment_orders = orderRows.sort((a, b) => a.created_at - b.created_at);
T.wallet.transactions = txRows;

// ───────────── fleet extras: empty routes ─────────────
const ROUTES = [
  ['C1V2', 'HN_LONGBIEN', 'HCM_TANBINH', 30, 'PENDING', 12], ['C1V3', 'HCM_BINHCHANH', 'DL_XUANTHO', 6, 'PENDING', 4.5], ['C1V1', 'NT_SUOIDAU', 'HCM_THUDUC', -5 * 24, 'MATCHED', 8],
  ['C1V4', 'CT_NINHKIEU', 'HCM_TANBINH', -12 * 24, 'CANCELLED', 2.5], ['C2V1', 'HCM_TANBINH', 'HN_LONGBIEN', 20, 'PENDING', 15], ['C2V2', 'HP_LECHAN', 'HN_QUANGMINH', -3 * 24, 'MATCHED', 9],
  ['C3V2', 'DN_HAICHAU', 'CT_TRANOC', 48, 'PENDING', 18], ['C3V1', 'HCM_BINHCHANH', 'CT_TRANOC', -8 * 24, 'MATCHED', 8], ['C4V1', 'HCM_CATLAI', 'BD_VSIP', 10, 'PENDING', 32],
  ['C4V2', 'HN_LONGBIEN', 'HP_DINHVU', -20 * 24, 'CANCELLED', 28], ['C5V1', 'GL_PLEIKU', 'HCM_THUDUC', 72, 'PENDING', 7],
];
ROUTES.forEach(([vk, o, d, h, status, cap], i) => {
  const v = vehicle(vk), O = PLACES[o], Dd = PLACES[d];
  const empty = H(h);
  add('fleet', 'empty_routes', { id: uid('route:' + i), truck_id: v.plate, company_id: A(v.carrier), expected_empty_time: naive(empty), latitude: O.lat, longitude: O.lng, status,
    origin: O.province, destination: Dd.province, available_capacity: cap, truck_type: v.type, search_radius: [30, 50, 80][i % 3], dest_latitude: Dd.lat, dest_longitude: Dd.lng,
    expected_arrival_time: naive(addH(empty, travelHours(O, Dd))) });
});

// ───────────── identity extras: driver sessions + redeem throttle ─────────────
driverSessions.forEach((s) => add('identity', 'driver_sessions', s));
const ips = ['113.161.72.18', '27.72.104.53', '14.241.226.9', '171.244.18.77', '42.118.53.201', '115.79.142.66'];
driverSessions.slice(0, 12).forEach((s, i) => {
  const ip = ips[i % ips.length];
  if (i < ips.length) add('identity', 'driver_redeem_throttle', { bucket: `ip:${ip}`, window_start: addM(s.created_at, -1), attempts: 1 + (i % 3) });
  add('identity', 'driver_redeem_throttle', { bucket: `ip-grant:${ip}:${s.grant_id}`.slice(0, 100), window_start: addM(s.created_at, -1), attempts: 1 + (i % 2) });
});

mongo.notifications = notifications.sort((a, b) => a.createdAt - b.createdAt);

// ───────────── finalize contract tables ─────────────
T.contract.trips = tripRows;

// ───────────── output ─────────────
writeFileSync(join(HERE, 'media-requests.json'), JSON.stringify([...mediaRequests.values()], null, 1));
if (MODE === 'plan') {
  console.log(`media requests: ${mediaRequests.size} (missing ${new Set(missingMedia).size})`);
  process.exit(0);
}
if (missingMedia.length) {
  console.error('Missing media, run the render/upload steps first:', [...new Set(missingMedia)].slice(0, 10));
  process.exit(2);
}

const ORDER = {
  identity: ['accounts', 'user_profiles', 'companies', 'insurance_infos', 'ekyc_verifications', 'ekyc_capture_sessions', 'ekyc_review_reports', 'ekyc_review_audit',
    'admin_settings', 'address_book_entries', 'refresh_tokens', 'driver_sessions', 'driver_redeem_throttle'],
  fleet: ['vehicles', 'vehicle_verifications', 'vehicle_documents', 'driver_profiles', 'carrier_reputations', 'carrier_reputation_entries', 'empty_routes'],
  wallet: ['wallets', 'payment_orders', 'withdrawal_requests', 'transactions'],
  contract: ['trips', 'contracts', 'contract_signatures', 'trip_driver_grants', 'trip_route_point_audits', 'trip_milestones', 'trip_tracking_sessions', 'trip_location_updates',
    'tracking_logs', 'journey_events', 'trip_handovers', 'trip_handover_photos', 'delivery_proofs', 'trip_reviews', 'trip_cargo_documents', 'trip_delay_settlements',
    'insurance_claims', 'insurance_claim_evidence', 'complaints', 'complaint_messages'],
};
const counts = {};
for (const [db, tables] of Object.entries(ORDER)) {
  let sql = `-- BackHaulBid demo data for backhaulbid_${db}. Generated ${NOW.toISOString()}.\nBEGIN;\nSET LOCAL client_min_messages = warning;\n`;
  sql += `DO $$ DECLARE t text; BEGIN\n  SELECT string_agg(format('%I', tablename), ', ') INTO t FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'flyway_schema_history';\n  EXECUTE 'TRUNCATE ' || t || ' RESTART IDENTITY CASCADE';\nEND $$;\n`;
  for (const table of tables) {
    let rows = T[db][table] ?? [];
    for (let i = 0; i < rows.length; i += 200) sql += insert(table, rows.slice(i, i + 200));
    counts[`${db}.${table}`] = rows.length;
  }
  for (const extra of Object.keys(T[db])) if (!tables.includes(extra) && !extra.startsWith('_')) throw new Error(`Table ${db}.${extra} not in output order`);
  sql += 'COMMIT;\n';
  writeFileSync(join(OUT, `${db}.sql`), sql);
}

let js = `// BackHaulBid demo data for MongoDB. Generated ${NOW.toISOString()}.\n`;
js += `const b = db.getSiblingDB('backhaulbid_bidding');\n`;
js += `b.getCollectionNames().filter((c) => c.startsWith('auction_winner_cas_') || c === 'operationalhandoffs' || c === 'operational_handoffs').forEach((c) => b[c].drop());\n`;
js += `['auctions', 'auction_registrations', 'bids', 'wallet_hold_sagas'].forEach((c) => b[c].deleteMany({}));\n`;
for (const c of ['auctions', 'auction_registrations', 'bids']) {
  js += `b.${c}.insertMany([\n${mongo[c].map((d) => '  ' + mongoLit(d)).join(',\n')}\n]);\n`;
  counts[`mongo.${c}`] = mongo[c].length;
}
js += `const n = db.getSiblingDB('backhaulbid_notification');\nn.notifications.deleteMany({});\n`;
js += `n.notifications.insertMany([\n${mongo.notifications.map((d) => '  ' + mongoLit(d)).join(',\n')}\n]);\n`;
counts['mongo.notifications'] = mongo.notifications.length;
js += `print(JSON.stringify({ auctions: b.auctions.countDocuments(), registrations: b.auction_registrations.countDocuments(), bids: b.bids.countDocuments(), notifications: n.notifications.countDocuments() }));\n`;
writeFileSync(join(OUT, 'mongo.js'), js);

writeFileSync(join(OUT, 'summary.json'), JSON.stringify({ generatedAt: NOW, counts,
  wallets: Object.fromEntries(Object.entries(wallets).map(([k, w]) => [k, { balance: w.balance, frozen: w.frozen, available: w.balance - w.frozen }])),
  openNow: mongo.auctions.filter((a) => a.status === 'OPEN' && a.startTime <= NOW && a.endTime > NOW).map((a) => ({ title: a.title, endTime: a.endTime })) }, null, 1));
const low = Object.entries(counts).filter(([k, v]) => v < 10);
console.log('rows:', Object.values(counts).reduce((a, b) => a + b, 0), 'tables:', Object.keys(counts).length);
console.log('under 10 rows:', low.map(([k, v]) => `${k}=${v}`).join(', ') || 'none');
console.log('gps points:', gpsCount);
