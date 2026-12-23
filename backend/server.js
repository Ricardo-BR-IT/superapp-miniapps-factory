'use strict';

/**
 * SuperApp Mini-Apps Factory — Zero-Dependency Unified Multi-Platform Serverless Backend
 * Node.js 20+ built-ins only. Binds 0.0.0.0:${PORT || 8899}.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const telegramStars = require('./telegram-stars');
const discordEntitlements = require('./discord-entitlements');
const phizpayStripe = require('./phizpay-stripe');
const { ReferralEngine } = require('./referral-engine');

const ROOT_DIR = path.resolve(__dirname, '..');
const SDK_DIR = path.join(ROOT_DIR, 'sdk');
const MINIAPPS_DIR = path.join(ROOT_DIR, 'miniapps');
const VENDOR_PROFILE_PATH = path.join(ROOT_DIR, 'vendor_profile.json');

const NFE_API_BASE_URL = (process.env.NFE_API_BASE_URL || 'https://sefaz-ai-nfe-api.onrender.com').replace(/\/+$/, '');
const APIFY_API_BASE = 'https://api.apify.com/v2';

const APIFY_ACTORS = Object.freeze([
  'ricardo_dev/ai-rag-markdown-crawler',
  'ricardo_dev/b2b-lead-contact-enricher',
  'ricardo_dev/b2b-review-pain-point-miner',
  'ricardo_dev/career-ats-job-harvester',
  'ricardo_dev/gdpr-cookie-privacy-auditor',
  'ricardo_dev/github-oss-talent-scout',
  'ricardo_dev/google-news-pr-sentiment-tracker',
  'ricardo_dev/local-business-schema-harvester',
  'ricardo_dev/mcp-openapi-endpoint-discoverer',
  'ricardo_dev/real-estate-idx-listing-normalizer',
  'ricardo_dev/saas-pricing-monitor',
  'ricardo_dev/sec-edgar-filing-extractor',
  'ricardo_dev/seo-cwv-schema-auditor',
  'ricardo_dev/shopify-woocommerce-spy',
  'ricardo_dev/tech-stack-fingerprinter'
]);

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
});

function loadVendorProfile() {
  try {
    return JSON.parse(fs.readFileSync(VENDOR_PROFILE_PATH, 'utf8'));
  } catch (_) {
    return {
      vendorName: 'Ricardo Vieira Forge Cloud',
      ownerName: 'Ricardo de Souza Vieira',
      email: 'souza@usa.com'
    };
  }
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Signature-Ed25519, X-Signature-Timestamp, X-Phizpay-Signature, X-Telegram-Init-Data'
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  setCorsHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload, 'utf8')
  });
  res.end(payload);
}

function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8') {
  setCorsHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(text, 'utf8')
  });
  res.end(text);
}

function serveStaticFile(res, filePath, allowedBaseDir) {
  const resolved = path.resolve(filePath);
  const baseResolved = path.resolve(allowedBaseDir);
  if (resolved !== baseResolved && !resolved.startsWith(baseResolved + path.sep)) {
    return sendJson(res, 403, { error: 'forbidden_path' });
  }

  let target = resolved;
  try {
    const stat = fs.statSync(target);
    if (stat.isDirectory()) {
      target = path.join(target, 'index.html');
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      return sendJson(res, 404, { error: 'not_found' });
    }
    const ext = path.extname(target).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(target);
    setCorsHeaders(res);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'Cache-Control': ext === '.js' || ext === '.css' ? 'public, max-age=300' : 'no-cache'
    });
    res.end(content);
  } catch (_) {
    return sendJson(res, 404, { error: 'not_found' });
  }
}

function readRawBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseJsonSafe(buf) {
  if (!buf || buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch (_) {
    return null;
  }
}

function normalizeApifyActor(actorInput) {
  if (!actorInput) return null;
  let slug = String(actorInput).trim().replace(/^\/+|\/+$/g, '');
  if (!slug) return null;
  slug = slug.replace('~', '/');
  if (!slug.includes('/')) {
    slug = `ricardo_dev/${slug}`;
  }
  return slug;
}

function createAppServer(options = {}) {
  const startedAt = Date.now();
  const vendor = loadVendorProfile();
  const referralEngine = options.referralEngine || new ReferralEngine();
  const discordStore = options.discordStore || new discordEntitlements.DiscordEntitlementStore();
  const telegramLedger = options.telegramLedger || new Map();
  const phizLedger = options.phizLedger || new Map();
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  const config = {
    telegramBotToken: options.telegramBotToken !== undefined ? options.telegramBotToken : process.env.TELEGRAM_BOT_TOKEN || '',
    discordPublicKey: options.discordPublicKey !== undefined ? options.discordPublicKey : process.env.DISCORD_PUBLIC_KEY || '',
    phizPaySecret: options.phizPaySecret !== undefined ? options.phizPaySecret : process.env.PHIZPAY_WEBHOOK_SECRET || 'phizpay_dev_secret',
    apifyToken: options.apifyToken !== undefined ? options.apifyToken : process.env.APIFY_API_TOKEN || '',
    nfeApiBaseUrl: (options.nfeApiBaseUrl || NFE_API_BASE_URL).replace(/\/+$/, '')
  };

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
      }

      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(urlObj.pathname);

      // 1. Health check
      if (req.method === 'GET' && pathname === '/health') {
        return sendJson(res, 200, {
          status: 'ok',
          service: 'superapp-miniapps-factory',
          version: '1.0.0',
          vendor: vendor.vendorName,
          owner: vendor.ownerName,
          uptimeSec: Math.round((Date.now() - startedAt) / 1000),
          platforms: ['telegram', 'discord', 'phizchat', 'whatsapp_web'],
          apifyActorsCount: APIFY_ACTORS.length,
          nfeUpstream: config.nfeApiBaseUrl,
          timestamp: new Date().toISOString()
        });
      }

      // 2. Universal SDK file
      if (req.method === 'GET' && pathname === '/sdk/platform-bridge.js') {
        return serveStaticFile(res, path.join(SDK_DIR, 'platform-bridge.js'), SDK_DIR);
      }

      // 3. Dashboard / Root
      if (req.method === 'GET' && (pathname === '/' || pathname === '/dashboard.html')) {
        const dashPath = path.join(ROOT_DIR, 'dashboard.html');
        if (fs.existsSync(dashPath)) {
          return serveStaticFile(res, dashPath, ROOT_DIR);
        }
        return sendText(
          res,
          200,
          '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>SuperApp Mini-Apps Factory</title></head>' +
            '<body style="font-family:system-ui;background:#0b1020;color:#e2e8f0;padding:32px;">' +
            '<h1>SuperApp Mini-Apps Factory API</h1>' +
            '<p>Backend multi-plataforma online (Telegram Stars, Discord Entitlements, PhizPay, Stripe & Pix).</p>' +
            '<ul><li><a style="color:#38bdf8" href="/health">/health</a></li>' +
            '<li><a style="color:#38bdf8" href="/sdk/platform-bridge.js">/sdk/platform-bridge.js</a></li>' +
            '<li><a style="color:#38bdf8" href="/api/v1/apify/proxy">/api/v1/apify/proxy</a></li>' +
            '<li><a style="color:#38bdf8" href="/api/v1/payments/catalog">/api/v1/payments/catalog</a></li></ul>' +
            '</body></html>',
          'text/html; charset=utf-8'
        );
      }

      // 4. Static Mini-Apps (/miniapps/*)
      if (req.method === 'GET' && (pathname === '/miniapps' || pathname.startsWith('/miniapps/'))) {
        const relPath = pathname.replace(/^\/miniapps\/?/, '');
        return serveStaticFile(res, path.join(MINIAPPS_DIR, relPath), MINIAPPS_DIR);
      }

      // 5. Telegram Routes
      if (req.method === 'POST' && pathname === '/api/v1/telegram/verify-init') {
        const raw = await readRawBody(req);
        const body = parseJsonSafe(raw);
        if (!body) return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        const initData = body.initData || req.headers['x-telegram-init-data'] || '';
        const token = body.botToken || config.telegramBotToken;
        const result = telegramStars.verifyInitData(initData, token, {
          maxAgeSeconds: body.maxAgeSeconds
        });
        return sendJson(res, result.valid ? 200 : 401, { ok: result.valid, ...result });
      }

      if (req.method === 'POST' && pathname === '/api/v1/telegram/create-invoice') {
        const raw = await readRawBody(req);
        const body = parseJsonSafe(raw);
        if (!body) return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        const invoice = await telegramStars.createInvoiceLink({
          ...body,
          botToken: body.botToken || config.telegramBotToken,
          fetchImpl
        });
        return sendJson(res, invoice.ok ? 200 : 502, invoice);
      }

      if (req.method === 'POST' && pathname === '/api/v1/telegram/webhook') {
        const raw = await readRawBody(req);
        const update = parseJsonSafe(raw);
        if (!update) return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        const result = await telegramStars.handleWebhookUpdate(update, {
          botToken: config.telegramBotToken,
          ledger: telegramLedger,
          referralEngine,
          fetchImpl
        });
        return sendJson(res, 200, result);
      }

      // 6. Discord Interactions & Entitlements
      if (req.method === 'GET' && pathname === '/api/v1/discord/skus') {
        return sendJson(res, 200, {
          ok: true,
          revShareRate: discordEntitlements.REV_SHARE_RATE,
          skus: Object.values(discordEntitlements.SKU_CATALOG)
        });
      }

      if (req.method === 'POST' && pathname === '/api/v1/discord/interactions') {
        const raw = await readRawBody(req);
        const result = discordEntitlements.handleInteraction({
          rawBody: raw,
          headers: req.headers,
          publicKeyHex: config.discordPublicKey,
          store: discordStore
        });
        return sendJson(res, result.statusCode, result.body);
      }

      // 7. Unified Multi-Gateway Payments (Asaas, Mercado Pago, Polar.sh, Lemon Squeezy, Pix EMV, PhizPay)
      if (req.method === 'GET' && pathname === '/api/v1/payments/catalog') {
        return sendJson(res, 200, {
          ok: true,
          pixKey: phizpayStripe.DEFAULT_PIX_KEY,
          gateways: phizpayStripe.getActiveGateways(),
          plans: Object.values(phizpayStripe.PLANS),
          discordSkus: Object.values(discordEntitlements.SKU_CATALOG)
        });
      }

      if (req.method === 'POST' && pathname === '/api/v1/payments/checkout') {
        const raw = await readRawBody(req);
        const body = parseJsonSafe(raw);
        if (!body) return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        const session = phizpayStripe.createCheckoutSession({
          ...body,
          phizSecretKey: config.phizPaySecret
        });
        return sendJson(res, 200, session);
      }

      if (req.method === 'POST' && pathname === '/api/v1/payments/phizpay/webhook') {
        const raw = await readRawBody(req);
        const body = parseJsonSafe(raw);
        if (!body) return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        const result = phizpayStripe.handlePhizPayWebhook(body, req.headers, {
          secretKey: config.phizPaySecret,
          ledger: phizLedger
        });
        return sendJson(res, result.statusCode, result.body);
      }

      // 8. Viral Referral Engine
      if (req.method === 'POST' && pathname === '/api/v1/referrals/track') {
        const raw = await readRawBody(req);
        const body = parseJsonSafe(raw);
        if (!body) return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        const tracked = referralEngine.trackReferral(body);
        return sendJson(res, tracked.ok ? 200 : 400, tracked);
      }

      if (req.method === 'GET' && pathname === '/api/v1/referrals/stats') {
        const userId = urlObj.searchParams.get('userId');
        if (!userId) return sendJson(res, 400, { ok: false, error: 'missing_user_id' });
        return sendJson(res, 200, { ok: true, stats: referralEngine.getStats(userId) });
      }

      if (req.method === 'GET' && pathname === '/api/v1/referrals/leaderboard') {
        const limit = Number(urlObj.searchParams.get('limit') || 10);
        return sendJson(res, 200, { ok: true, leaderboard: referralEngine.getLeaderboard(limit) });
      }

      // 9. Apify Proxy (bridges calls to the 15 live ricardo_dev/* Apify Actors)
      if (req.method === 'GET' && pathname === '/api/v1/apify/proxy') {
        return sendJson(res, 200, {
          ok: true,
          namespace: 'ricardo_dev',
          configured: Boolean(config.apifyToken),
          actorsCount: APIFY_ACTORS.length,
          actors: APIFY_ACTORS
        });
      }

      if (req.method === 'POST' && pathname === '/api/v1/apify/proxy') {
        const raw = await readRawBody(req);
        const body = parseJsonSafe(raw);
        if (!body) return sendJson(res, 400, { ok: false, error: 'invalid_json' });

        const actorSlug = normalizeApifyActor(body.actor || body.actorId);
        if (!actorSlug || !APIFY_ACTORS.includes(actorSlug)) {
          return sendJson(res, 400, {
            ok: false,
            error: 'unsupported_actor',
            allowedActors: APIFY_ACTORS
          });
        }

        const apifyPathSlug = actorSlug.replace('/', '~');
        const mode = body.sync === false ? 'runs' : 'run-sync-get-dataset-items';
        const targetUrl = `${APIFY_API_BASE}/acts/${apifyPathSlug}/${mode}`;
        const input = body.input && typeof body.input === 'object' ? body.input : {};

        if (!config.apifyToken || body.dryRun === true) {
          return sendJson(res, 200, {
            ok: true,
            mode: 'sandbox',
            actor: actorSlug,
            endpoint: targetUrl,
            input,
            items: [
              {
                _sandbox: true,
                actor: actorSlug,
                message: 'Configure APIFY_API_TOKEN to execute live Apify Actor runs.',
                echoInput: input
              }
            ]
          });
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), Number(body.timeoutMs || 25000));
        try {
          const upstream = await fetchImpl(`${targetUrl}?token=${encodeURIComponent(config.apifyToken)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
            signal: controller.signal
          });
          const text = await upstream.text();
          let parsed;
          try {
            parsed = JSON.parse(text);
          } catch (_) {
            parsed = { raw: text };
          }
          return sendJson(res, upstream.ok ? 200 : upstream.status, {
            ok: upstream.ok,
            mode: 'live',
            actor: actorSlug,
            status: upstream.status,
            data: parsed
          });
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: 'apify_upstream_error', detail: err.message });
        } finally {
          clearTimeout(timeout);
        }
      }

      // 10. SEFAZ AI NF-e Proxy (https://sefaz-ai-nfe-api.onrender.com)
      if ((req.method === 'GET' || req.method === 'POST') && pathname === '/api/v1/nfe/proxy') {
        const raw = req.method === 'POST' ? await readRawBody(req) : Buffer.alloc(0);
        const body = req.method === 'POST' ? parseJsonSafe(raw) : {};
        if (body === null) return sendJson(res, 400, { ok: false, error: 'invalid_json' });

        const subPathRaw =
          (body && body.path) || urlObj.searchParams.get('path') || '/health';
        const subPath = '/' + String(subPathRaw).replace(/^\/+/, '');
        const upstreamMethod = String((body && body.method) || (req.method === 'POST' && body.payload ? 'POST' : 'GET')).toUpperCase();
        const targetUrl = `${config.nfeApiBaseUrl}${subPath}`;

        if (body && body.dryRun === true) {
          return sendJson(res, 200, {
            ok: true,
            mode: 'sandbox',
            upstreamUrl: targetUrl,
            method: upstreamMethod,
            payload: body.payload || null
          });
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), Number((body && body.timeoutMs) || 15000));
        try {
          const fetchOpts = {
            method: upstreamMethod,
            headers: { Accept: 'application/json' },
            signal: controller.signal
          };
          if (upstreamMethod !== 'GET' && upstreamMethod !== 'HEAD' && body && body.payload !== undefined) {
            fetchOpts.headers['Content-Type'] = 'application/json';
            fetchOpts.body = JSON.stringify(body.payload);
          }
          const upstream = await fetchImpl(targetUrl, fetchOpts);
          const text = await upstream.text();
          let parsed;
          try {
            parsed = JSON.parse(text);
          } catch (_) {
            parsed = { raw: text };
          }
          return sendJson(res, upstream.ok ? 200 : upstream.status, {
            ok: upstream.ok,
            mode: 'live',
            upstreamUrl: targetUrl,
            status: upstream.status,
            data: parsed
          });
        } catch (err) {
          return sendJson(res, 502, {
            ok: false,
            error: 'nfe_upstream_unreachable',
            upstreamUrl: targetUrl,
            detail: err.message
          });
        } finally {
          clearTimeout(timeout);
        }
      }

      return sendJson(res, 404, { ok: false, error: 'route_not_found', path: pathname });
    } catch (err) {
      if (err && err.message === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, { ok: false, error: 'payload_too_large' });
      }
      return sendJson(res, 500, { ok: false, error: 'internal_server_error', detail: err && err.message });
    }
  });

  server.context = {
    referralEngine,
    discordStore,
    telegramLedger,
    phizLedger,
    config
  };

  return server;
}

function startServer(port = Number(process.env.PORT) || 8899, host = '0.0.0.0', options = {}) {
  const server = createAppServer(options);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      resolve({ server, host, port: addr.port });
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 8899;
  startServer(port, '0.0.0.0')
    .then(({ host, port: boundPort }) => {
      console.log(`[superapp-miniapps-factory] Listening on http://${host}:${boundPort}`);
    })
    .catch((err) => {
      console.error('[superapp-miniapps-factory] Fatal startup error:', err);
      process.exit(1);
    });
}

module.exports = {
  createAppServer,
  startServer,
  APIFY_ACTORS,
  NFE_API_BASE_URL
};
