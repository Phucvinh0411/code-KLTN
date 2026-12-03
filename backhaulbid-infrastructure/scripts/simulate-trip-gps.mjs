#!/usr/bin/env node
/**
 * Giả lập di chuyển GPS ảo dọc theo tuyến đường bộ (OSRM) của một chuyến xe (Trip)
 * để test/demo Live Tracking, tốc độ (km/h), vệt đường đi và ETA trên bản Deploy hoặc Local.
 *
 * Cách dùng:
 *   1) Bằng Mã nhận chuyến (Driver Code do Nhà xe tạo):
 *      node simulate-trip-gps.mjs --url https://your-domain.com --code "<MA_NHAN_CHUYEN>"
 *
 *   2) Bằng Driver Access Token có sẵn + Trip ID:
 *      node simulate-trip-gps.mjs --url https://your-domain.com --token "<DRIVER_JWT>" --trip-id "<TRIP_UUID>"
 *
 * Tùy chọn thêm:
 *   --speed <km/h>         Tốc độ giả lập (mặc định: 90 km/h, tối đa nên <= 150 để hiện speedKmh)
 *   --interval <giây>      Chu kỳ gửi GPS (mặc định: 3.5 giây, tối thiểu 1.2 giây; RabbitMQ throttle 3s)
 *   --start-percent <0-99> Bắt đầu từ % lộ trình (mặc định: 0; hữu ích khi tuyến dài muốn test đoạn về đích)
 *   --accuracy <mét>       Sai số GPS giả lập (mặc định: 8 mét, bắt buộc <= 100)
 *   --keep-session         Không gọi stop tracking-session khi kết thúc script
 */

import { randomUUID } from 'node:crypto';
import process from 'node:process';

const EARTH_RADIUS_M = 6_371_000;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

function printUsage() {
  console.log(`
Cách chạy script giả lập di chuyển GPS ảo:

  1) Dùng Mã nhận chuyến (Driver Code):
     node backhaulbid-infrastructure/scripts/simulate-trip-gps.mjs \\
       --url https://<domain-deploy> \\
       --code "<MA_NHAN_CHUYEN>" \\
       --speed 90 \\
       --interval 3.5

  2) Dùng Driver Access Token + Trip ID:
     node backhaulbid-infrastructure/scripts/simulate-trip-gps.mjs \\
       --url https://<domain-deploy> \\
       --token "<DRIVER_ACCESS_TOKEN>" \\
       --trip-id "<TRIP_UUID>" \\
       --speed 90 \\
       --interval 3.5

Tùy chọn:
  --url            URL API Gateway (VD: http://localhost:8080 hoặc https://backhaulbid.vn)
  --code           Mã nhận chuyến do Chủ xe cấp cho tài xế (tự động lấy tripId & accessToken)
  --token          Bearer accessToken của tài xế (dùng thay cho --code nếu đã đổi mã)
  --trip-id        UUID chuyến xe (bắt buộc nếu dùng --token)
  --speed          Tốc độ xe giả lập tính theo km/h (mặc định: 90; khuyến nghị 40–150)
  --interval       Chu kỳ gửi mỗi điểm GPS tính theo giây (mặc định: 3.5; tối thiểu 1.2)
  --start-percent  Xuất phát từ % lộ trình (0–99, mặc định: 0)
  --accuracy       Sai số GPS giả lập theo mét (mặc định: 8; tối đa 100)
  --keep-session   Giữ phiên tracking ACTIVE sau khi script chạy xong
`);
}

function normalizeDriverCode(raw) {
  return String(raw || '').replace(/[\s\u200B-\u200D\uFEFF]/g, '');
}

function haversineMeters(a, b) {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

function buildRouteSamples(polyline, stepMeters, startPercent) {
  if (polyline.length < 2) return polyline;

  const cumDist = [0];
  for (let i = 1; i < polyline.length; i++) {
    cumDist.push(cumDist[i - 1] + haversineMeters(polyline[i - 1], polyline[i]));
  }
  const totalMeters = cumDist[cumDist.length - 1];
  if (totalMeters <= 1) return [polyline[0], polyline[polyline.length - 1]];

  const startDist = (Math.min(99, Math.max(0, startPercent)) / 100) * totalMeters;
  const samples = [];

  const pointAtDistance = (targetDist) => {
    if (targetDist <= 0) return polyline[0];
    if (targetDist >= totalMeters) return polyline[polyline.length - 1];
    let lo = 0;
    let hi = cumDist.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumDist[mid] <= targetDist) lo = mid;
      else hi = mid;
    }
    const segLen = cumDist[hi] - cumDist[lo];
    const ratio = segLen > 0 ? (targetDist - cumDist[lo]) / segLen : 0;
    return {
      lat: polyline[lo].lat + (polyline[hi].lat - polyline[lo].lat) * ratio,
      lng: polyline[lo].lng + (polyline[hi].lng - polyline[lo].lng) * ratio,
    };
  };

  for (let d = startDist; d < totalMeters; d += stepMeters) {
    samples.push({ ...pointAtDistance(d), distMeters: d, totalMeters });
  }
  samples.push({ ...polyline[polyline.length - 1], distMeters: totalMeters, totalMeters });
  return samples;
}

async function apiJson(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': 'true',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = payload?.message || payload?.error?.message || `HTTP ${res.status}`;
    throw new Error(`${method} ${path} thất bại (${res.status}): ${msg}`);
  }
  return payload?.data ?? payload;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.h || !args.url || (!args.code && (!args.token || !args['trip-id']))) {
    printUsage();
    process.exit(args.help || args.h ? 0 : 1);
  }

  const baseUrl = String(args.url).replace(/\/+$/, '');
  const speedKmh = Math.max(5, Number(args.speed ?? 90));
  const intervalSec = Math.max(1.2, Number(args.interval ?? 3.5));
  const startPercent = Math.min(99, Math.max(0, Number(args['start-percent'] ?? 0)));
  const accuracyMeters = Math.min(100, Math.max(1, Number(args.accuracy ?? 8)));
  const keepSession = Boolean(args['keep-session']);

  if (speedKmh > 155) {
    console.warn(`⚠️  Cảnh báo: Tốc độ ${speedKmh} km/h > 155 km/h có thể bị bộ lọc backend (>160 km/h) bỏ qua speedKmh.`);
  }

  let accessToken = args.token ? String(args.token).trim() : '';
  let tripId = args['trip-id'] ? String(args['trip-id']).trim() : '';

  // 1. Đổi mã nhận chuyến nếu truyền --code
  if (args.code) {
    const code = normalizeDriverCode(args.code);
    console.log(`🔑 Đang đổi mã nhận chuyến tại ${baseUrl}/api/v1/auth/driver/redeem ...`);
    const redeemed = await apiJson(baseUrl, '/api/v1/auth/driver/redeem', {
      method: 'POST',
      body: { code, redeemRequestId: randomUUID() },
    });
    accessToken = redeemed?.accessToken;
    tripId = tripId || redeemed?.session?.tripId;
    if (!accessToken || !tripId) {
      throw new Error('Không lấy được accessToken hoặc tripId từ mã nhận chuyến.');
    }
    console.log(`✅ Đổi mã thành công! Trip ID: ${tripId}`);
    console.log(`💡 Lưu lại Driver Access Token (nếu muốn chạy lại không cần mã mới):`);
    console.log(`   ${accessToken}\n`);
  }

  // 2. Lấy snapshot chuyến xe & tuyến đường bộ OSRM
  console.log(`🗺️  Đang tải thông tin tuyến đường của chuyến ${tripId} ...`);
  const snapshot = await apiJson(baseUrl, `/api/v1/trips/${encodeURIComponent(tripId)}/tracking`, {
    token: accessToken,
  });

  console.log(`📦 Trạng thái chuyến: ${snapshot.status} | Routing: ${snapshot.routingStatus || 'N/A'}`);
  if (['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(snapshot.status)) {
    throw new Error(`Chuyến đang ở trạng thái ${snapshot.status}, không thể phát GPS.`);
  }

  let polyline = [];
  if (snapshot?.routeGeometry?.type === 'LineString' && Array.isArray(snapshot.routeGeometry.coordinates)) {
    polyline = snapshot.routeGeometry.coordinates
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) }));
  }

  if (polyline.length < 2) {
    const from = snapshot?.pickupPoint;
    const to = snapshot?.deliveryPoint;
    if (from?.latitude != null && from?.longitude != null && to?.latitude != null && to?.longitude != null) {
      console.log('⚠️  Chưa có geometry đường bộ OSRM, chuyển sang nội suy đường thẳng A → B.');
      polyline = [
        { lat: Number(from.latitude), lng: Number(from.longitude) },
        { lat: Number(to.latitude), lng: Number(to.longitude) },
      ];
    } else {
      throw new Error('Chuyến xe chưa có tọa độ điểm lấy hàng / giao hàng.');
    }
  }

  // 3. Bắt đầu (hoặc dùng lại) tracking session
  const session = await apiJson(baseUrl, `/api/v1/trips/${encodeURIComponent(tripId)}/tracking-sessions`, {
    method: 'POST',
    token: accessToken,
  });
  const trackingSessionId = session.id;
  console.log(`📡 Tracking Session ACTIVE: ${trackingSessionId}`);

  // 4. Tính toán danh sách tọa độ bước nhảy theo tốc độ giả lập
  const stepMeters = (speedKmh / 3.6) * intervalSec;
  const samples = buildRouteSamples(polyline, stepMeters, startPercent);
  const totalKm = (samples[samples.length - 1].totalMeters / 1000).toFixed(2);
  console.log(
    `🚚 Bắt đầu chạy ảo: Tổng quãng đường ${totalKm} km | Tốc độ ~${speedKmh} km/h | Chu kỳ ${intervalSec}s | ${samples.length} điểm GPS\n`,
  );

  let stopped = false;
  const cleanup = async () => {
    if (stopped) return;
    stopped = true;
    if (!keepSession) {
      try {
        await apiJson(
          baseUrl,
          `/api/v1/trips/${encodeURIComponent(tripId)}/tracking-sessions/${encodeURIComponent(trackingSessionId)}/stop`,
          { method: 'POST', token: accessToken },
        );
        console.log('\n🛑 Đã dừng Tracking Session an toàn.');
      } catch (err) {
        console.warn(`\n⚠️  Không dừng được Tracking Session: ${err.message}`);
      }
    }
  };

  process.on('SIGINT', async () => {
    console.log('\n⏹️  Nhận tín hiệu dừng (Ctrl+C)...');
    await cleanup();
    process.exit(0);
  });

  // Đợi 1.1s sau khi start session để capturedAt chắc chắn >= session.startedAt
  await sleep(1100);

  for (let i = 0; i < samples.length; i++) {
    if (stopped) break;
    const sample = samples[i];
    const pct = sample.totalMeters > 0 ? ((sample.distMeters / sample.totalMeters) * 100).toFixed(1) : '100.0';
    const remKm = Math.max(0, (sample.totalMeters - sample.distMeters) / 1000).toFixed(2);

    const receipt = await apiJson(baseUrl, `/api/v1/trips/${encodeURIComponent(tripId)}/locations/batch`, {
      method: 'POST',
      token: accessToken,
      body: {
        trackingSessionId,
        points: [
          {
            sampleId: randomUUID(),
            capturedAt: new Date().toISOString(),
            latitude: Number(sample.lat.toFixed(6)),
            longitude: Number(sample.lng.toFixed(6)),
            accuracyMeters,
          },
        ],
      },
    });

    const accepted = receipt?.accepted?.length ?? 0;
    const dropped = receipt?.dropped?.length ?? 0;
    console.log(
      `[${i + 1}/${samples.length}] (${pct}% | còn ${remKm} km) -> (${sample.lat.toFixed(5)}, ${sample.lng.toFixed(5)}) | accepted=${accepted}, dropped=${dropped}`,
    );

    if (i < samples.length - 1) {
      await sleep(intervalSec * 1000);
    }
  }

  console.log('\n🎉 Xe ảo đã tới điểm giao hàng!');
  await cleanup();
}

main().catch((error) => {
  console.error(`\n❌ Lỗi: ${error.message}`);
  process.exit(1);
});
