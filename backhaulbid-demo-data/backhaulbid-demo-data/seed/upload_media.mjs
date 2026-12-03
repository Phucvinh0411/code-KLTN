// Runs inside a container on backhaulbid-network (node 20+). Uploads every non-local file through
// media-service exactly like the apps do, and records the returned key/url per slot. Already-uploaded
// slots in the manifest are skipped, so the step is safe to re-run.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2] || '/tmp/seed-media';
const MEDIA_URL = process.env.MEDIA_UPLOAD_URL || 'http://media-service:8080/api/v1/media/upload';
const UPLOADER = process.env.UPLOADER_ID || '00000000-0000-4000-8000-000000000000';
const requests = JSON.parse(readFileSync(join(DIR, 'media-requests.json'), 'utf8'));
const manifestPath = join(DIR, 'media-manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
const TYPES = { png: 'image/png', jpg: 'image/jpeg', pdf: 'application/pdf' };

let uploaded = 0;
for (const req of requests) {
  if (req.local || manifest[req.slot]) continue;
  const bytes = readFileSync(join(DIR, 'media', `${req.slot}.${req.ext}`));
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: TYPES[req.ext] }), `${req.slot}.${req.ext}`);
  form.append('folder', req.folder);
  const res = await fetch(MEDIA_URL, { method: 'POST', body: form, headers: { 'X-User-Id': UPLOADER } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.key) throw new Error(`Upload ${req.slot} failed: ${res.status} ${JSON.stringify(body)}`);
  manifest[req.slot] = { key: body.key, url: body.url ?? null };
  uploaded++;
  if (uploaded % 20 === 0) writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
console.log(`uploaded ${uploaded}, manifest has ${Object.keys(manifest).length} entries`);
