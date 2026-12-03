// Smoke test after seeding: signs in as the three main accounts and calls the main read endpoints
// through the gateway. Prints status and item count per call; any 5xx means the data broke a screen.
const G = process.env.GATEWAY || 'http://localhost:8080';
const PASSWORD = '12345678';

async function login(phone) {
  const res = await fetch(`${G}/api/v1/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, password: PASSWORD }) });
  const body = await res.json();
  const data = body.data ?? body;
  return data.accessToken ?? data.token;
}
function count(body) {
  const d = body?.data ?? body;
  if (Array.isArray(d)) return d.length;
  for (const k of ['items', 'content', 'data', 'auctions', 'results']) if (Array.isArray(d?.[k])) return d[k].length;
  return typeof d === 'object' && d ? Object.keys(d).slice(0, 4).join(',') : String(d).slice(0, 40);
}
async function call(token, path) {
  const res = await fetch(G + path, { headers: { Authorization: `Bearer ${token}` } });
  let body = null;
  try { body = await res.json(); } catch {}
  return { status: res.status, info: res.ok ? count(body) : JSON.stringify(body)?.slice(0, 160), body };
}

const tokens = { admin: await login('0900000001'), shipper: await login('0900000003'), carrier: await login('0900000010') };
const checks = {
  shipper: ['/api/v1/bidding/auctions?status=OPEN', '/api/v1/bidding/auctions', '/api/v1/wallets/me', '/api/v1/wallets/me/transactions', '/api/v1/wallets/me/withdrawals',
    '/api/v1/trips/mine', '/api/v1/contracts/mine', '/api/v1/complaints', '/api/v1/notifications/mine', '/api/v1/addresses', '/api/v1/business-verifications/me',
    '/api/v1/representative-verifications/me/overview', '/api/v1/payments/sepay/top-ups', '/api/v1/trips/statistics/me', '/api/v1/bidding/statistics/me'],
  carrier: ['/api/v1/bidding/auctions?status=OPEN', '/api/v1/bidding/my-registrations', '/api/v1/wallets/me', '/api/v1/trips/mine', '/api/v1/contracts/mine',
    '/api/v1/vehicles/mine', '/api/v1/drivers/mine', '/api/v1/empty-routes', '/api/v1/cargo-liability', '/api/v1/notifications/mine', '/api/v1/claims/shared',
    '/api/v1/fleet/statistics/me', '/api/v1/trips/statistics/me'],
  admin: ['/api/v1/bidding/auctions', '/api/v1/complaints', '/api/v1/business-verifications', '/api/v1/admin/wallet-withdrawals', '/api/v1/admin/wallet-withdrawals/summary',
    '/api/v1/admin/sepay/top-ups', '/api/v1/trips/admin/late-settlements', '/api/v1/admin/representative-verifications', '/api/v1/companies', '/api/v1/vehicles', '/api/v1/drivers',
    '/api/v1/bidding/statistics/admin', '/api/v1/trips/statistics/admin', '/api/v1/fleet/statistics/admin', '/api/v1/wallets/statistics/admin', '/api/v1/complaints/statistics/admin'],
};
for (const [who, paths] of Object.entries(checks)) {
  for (const p of paths) {
    const r = await call(tokens[who], p);
    console.log(`${who.padEnd(7)} ${String(r.status).padEnd(4)} ${p.padEnd(48)} ${r.info}`);
  }
}
