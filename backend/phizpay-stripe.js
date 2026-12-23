'use strict';

/**
 * Unified Multi-Gateway Resilient Payments Module (Zero external npm dependencies):
 * - Brazil BRL: Asaas (Pix/Boleto/Card recurring) + Mercado Pago + PhizPay + Instant BACEN Pix EMV (souza@usa.com)
 * - Global USD Merchant of Record (-> Wise USD): Polar.sh + Lemon Squeezy
 * - Direct checkout URL overrides via env vars (ASAAS_LINK_*, MP_LINK_*, POLAR_LINK_*, LS_LINK_*)
 * - Live Render Multi-Gateway Checkout Portal fallback (https://sefaz-ai-nfe-api.onrender.com/dashboard.html)
 * - Stripe strictly opt-in ONLY when process.env.STRIPE_LIVE_ENABLED === 'true'
 * - BACEN Pix EMV (BR Code) Payload Builder + CRC16-CCITT (souza@usa.com)
 * - PhizPay Order-Signing & Webhook Verification Handler (HMAC-SHA256)
 */

const crypto = require('node:crypto');

const DEFAULT_PIX_KEY = process.env.PIX_KEY || 'souza@usa.com';
const DEFAULT_MERCHANT_NAME = process.env.PIX_MERCHANT_NAME || 'RICARDO VIEIRA FORGE';
const DEFAULT_MERCHANT_CITY = process.env.PIX_MERCHANT_CITY || 'SAQUAREMA';
const RENDER_CHECKOUT_BASE = (
  process.env.MULTI_GATEWAY_CHECKOUT_URL || 'https://sefaz-ai-nfe-api.onrender.com/dashboard.html'
).replace(/#.*$/, '');

const GATEWAY_PRIORITY_BRL = Object.freeze(['asaas', 'mercadopago', 'polar', 'lemonsqueezy', 'pix_direct']);
const GATEWAY_PRIORITY_USD = Object.freeze(['polar', 'lemonsqueezy', 'asaas', 'mercadopago', 'pix_direct']);

const DIRECT_LINK_ENV_MAP = Object.freeze({
  asaas: { starter: 'ASAAS_LINK_STARTER', pro: 'ASAAS_LINK_PRO', scale: 'ASAAS_LINK_SCALE' },
  mercadopago: { starter: 'MP_LINK_STARTER', pro: 'MP_LINK_PRO', scale: 'MP_LINK_SCALE' },
  polar: { starter: 'POLAR_LINK_STARTER', pro: 'POLAR_LINK_PRO', scale: 'POLAR_LINK_SCALE' },
  lemonsqueezy: { starter: 'LS_LINK_STARTER', pro: 'LS_LINK_PRO', scale: 'LS_LINK_SCALE' },
  stripe: { starter: 'STRIPE_STARTER_LINK', pro: 'STRIPE_PRO_LINK', scale: 'STRIPE_SCALE_LINK' }
});

const PLANS = Object.freeze({
  starter: {
    sku: 'starter',
    name: 'Starter',
    amountBrl: 39,
    amountUsd: 7.9,
    starsPrice: 250,
    checkoutFallbackUrl: `${RENDER_CHECKOUT_BASE}?plan=starter#billing`
  },
  pro: {
    sku: 'pro',
    name: 'Pro',
    amountBrl: 129,
    amountUsd: 24.9,
    starsPrice: 750,
    checkoutFallbackUrl: `${RENDER_CHECKOUT_BASE}?plan=pro#billing`
  },
  scale: {
    sku: 'scale',
    name: 'Scale',
    amountBrl: 299,
    amountUsd: 59.0,
    starsPrice: 1750,
    checkoutFallbackUrl: `${RENDER_CHECKOUT_BASE}?plan=scale#billing`
  }
});

// Backward-compatible alias without suspended buy.stripe.com defaults
const STRIPE_PLANS = PLANS;

function resolvePlan({ sku, plan, amountBrl } = {}) {
  const key = String(plan || sku || '').toLowerCase();
  if (key.includes('scale') || key.includes('enterprise')) return PLANS.scale;
  if (key.includes('pro')) return PLANS.pro;
  if (key.includes('starter') || key.includes('basic')) return PLANS.starter;

  const brl = Number(amountBrl);
  if (!Number.isNaN(brl) && brl > 0) {
    if (brl >= 200) return PLANS.scale;
    if (brl >= 80) return PLANS.pro;
    return PLANS.starter;
  }
  return PLANS.pro;
}

function getDirectGatewayLink(provider, sku, env = process.env) {
  const p = String(provider || '').toLowerCase();
  if (p === 'stripe' && String(env.STRIPE_LIVE_ENABLED || '').toLowerCase() !== 'true') {
    return null;
  }
  const map = DIRECT_LINK_ENV_MAP[p];
  if (!map) return null;
  const envKey = map[String(sku || 'pro').toLowerCase()];
  if (!envKey) return null;
  const val = env[envKey];
  return val && String(val).trim() ? String(val).trim() : null;
}

function getActiveGateways(env = process.env) {
  const skus = ['starter', 'pro', 'scale'];
  const hasAnyLink = (p) => skus.some((s) => Boolean(getDirectGatewayLink(p, s, env)));

  const gateways = {
    asaas: {
      id: 'asaas',
      label: 'Asaas BRL (Pix, Boleto, Cartão Recorrente)',
      currencies: ['BRL'],
      active: Boolean(env.ASAAS_API_KEY || hasAnyLink('asaas'))
    },
    mercadopago: {
      id: 'mercadopago',
      label: 'Mercado Pago BRL (Pix & Cartão)',
      currencies: ['BRL'],
      active: Boolean(env.MP_ACCESS_TOKEN || hasAnyLink('mercadopago'))
    },
    polar: {
      id: 'polar',
      label: 'Polar.sh USD (Merchant of Record → Wise)',
      currencies: ['USD'],
      active: Boolean(env.POLAR_ACCESS_TOKEN || hasAnyLink('polar'))
    },
    lemonsqueezy: {
      id: 'lemonsqueezy',
      label: 'Lemon Squeezy USD (Merchant of Record → Wise)',
      currencies: ['USD'],
      active: Boolean((env.LEMONSQUEEZY_API_KEY && env.LEMONSQUEEZY_STORE_ID) || hasAnyLink('lemonsqueezy'))
    },
    phizpay: {
      id: 'phizpay',
      label: 'PhizPay Native (PhizChat PhizClip BRL)',
      currencies: ['BRL'],
      active: true
    },
    pix_direct: {
      id: 'pix_direct',
      label: 'Pix Instantâneo BACEN EMV (CRC16 · souza@usa.com)',
      currencies: ['BRL'],
      active: true,
      pixKey: env.PIX_KEY || DEFAULT_PIX_KEY
    },
    stripe: {
      id: 'stripe',
      label: 'Stripe (Opt-in only via STRIPE_LIVE_ENABLED=true)',
      currencies: ['BRL', 'USD'],
      optInOnly: true,
      active: String(env.STRIPE_LIVE_ENABLED || '').toLowerCase() === 'true' && hasAnyLink('stripe')
    }
  };

  const activeOrder = GATEWAY_PRIORITY_BRL.filter((id) => gateways[id].active);
  return {
    defaultGateway: activeOrder[0] || 'pix_direct',
    activeGateways: [...activeOrder, 'phizpay'],
    pixKey: env.PIX_KEY || DEFAULT_PIX_KEY,
    gateways
  };
}

/**
 * Resolve the best Multi-Gateway checkout URL (Asaas -> Mercado Pago -> Polar.sh -> Lemon Squeezy -> Render Multi-Gateway Portal + Instant Pix).
 */
function buildMultiGatewayCheckoutUrl({ sku, plan, amountBrl, gateway = 'auto', currency = 'brl', userId, appId, email, env = process.env } = {}) {
  const resolved = resolvePlan({ sku, plan, amountBrl });
  const requested = String(gateway || 'auto').toLowerCase();
  const isUsd = String(currency || 'brl').toLowerCase() === 'usd';
  const order = requested !== 'auto'
    ? [requested]
    : isUsd
    ? GATEWAY_PRIORITY_USD
    : GATEWAY_PRIORITY_BRL;

  let chosenGateway = 'pix_direct';
  let baseUrl = resolved.checkoutFallbackUrl;

  for (const candidate of order) {
    if (candidate === 'pix_direct' || candidate === 'pix') {
      chosenGateway = 'pix_direct';
      baseUrl = resolved.checkoutFallbackUrl;
      break;
    }
    const link = getDirectGatewayLink(candidate, resolved.sku, env);
    if (link) {
      chosenGateway = candidate;
      baseUrl = link;
      break;
    }
  }

  const url = new URL(baseUrl);
  url.searchParams.set('plan', resolved.sku);
  if (chosenGateway !== 'pix_direct') {
    url.searchParams.set('gateway', chosenGateway);
  }
  if (userId || appId) {
    url.searchParams.set('client_reference_id', `${userId || 'guest'}_${appId || 'superapp'}_${resolved.sku}`);
  }
  if (email) {
    url.searchParams.set('email', String(email));
  }

  return {
    gateway: chosenGateway,
    plan: resolved,
    checkoutUrl: url.toString()
  };
}

// Backward-compatible alias routing through the resilient multi-gateway resolver
function buildStripeCheckoutUrl(params = {}) {
  return buildMultiGatewayCheckoutUrl(params);
}

/**
 * Format EMVCo TLV (Tag-Length-Value) field.
 */
function emvField(tag, value) {
  const str = String(value);
  const len = String(Buffer.byteLength(str, 'utf8')).padStart(2, '0');
  return `${tag}${len}${str}`;
}

/**
 * Sanitize string to uppercase ASCII for BACEN Pix EMV merchant fields.
 */
function sanitizeAscii(str, maxLen) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 \-_.@]/g, '')
    .trim()
    .slice(0, maxLen)
    .toUpperCase();
}

/**
 * Compute CRC16-CCITT-FALSE (poly 0x1021, init 0xFFFF) as 4 uppercase hex digits.
 */
function computeCrc16Ccitt(payload) {
  const buf = Buffer.from(String(payload), 'utf8');
  let crc = 0xffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i] << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Build a valid BACEN Pix EMV (BR Code) copy-and-paste payload.
 */
function buildPixEmvPayload(options = {}) {
  const pixKey = String(options.pixKey || DEFAULT_PIX_KEY).trim();
  const merchantName = sanitizeAscii(options.merchantName || DEFAULT_MERCHANT_NAME, 25) || 'RICARDO VIEIRA';
  const merchantCity = sanitizeAscii(options.merchantCity || DEFAULT_MERCHANT_CITY, 15) || 'SAQUAREMA';
  const rawTxid = String(options.txid || `SUP${Date.now().toString(36).toUpperCase()}`)
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 25);
  const txid = rawTxid || '***';
  const amountNum = Number(options.amountBrl);

  let merchantAccountInfo = emvField('00', 'br.gov.bcb.pix') + emvField('01', pixKey);
  if (options.description) {
    const desc = sanitizeAscii(options.description, 40);
    if (desc) merchantAccountInfo += emvField('02', desc);
  }

  let payload = '';
  payload += emvField('00', '01'); // Payload Format Indicator
  payload += emvField('26', merchantAccountInfo); // Merchant Account Information (Pix)
  payload += emvField('52', '0000'); // Merchant Category Code
  payload += emvField('53', '986'); // Currency Code (BRL = 986)
  if (!Number.isNaN(amountNum) && amountNum > 0) {
    payload += emvField('54', amountNum.toFixed(2));
  }
  payload += emvField('58', 'BR'); // Country Code
  payload += emvField('59', merchantName);
  payload += emvField('60', merchantCity);
  payload += emvField('62', emvField('05', txid)); // Additional Data Field Template (TXID)
  payload += '6304'; // CRC16 tag + length

  const crc = computeCrc16Ccitt(payload);
  return {
    pixKey,
    merchantName,
    merchantCity,
    amountBrl: !Number.isNaN(amountNum) && amountNum > 0 ? Number(amountNum.toFixed(2)) : null,
    txid,
    crc,
    emvPayload: payload + crc
  };
}

/**
 * Verify the CRC16-CCITT checksum at the end of a BACEN Pix EMV BR Code.
 */
function verifyPixEmvCrc(emvPayload) {
  if (!emvPayload || typeof emvPayload !== 'string' || emvPayload.length < 12) return false;
  const body = emvPayload.slice(0, -4);
  const providedCrc = emvPayload.slice(-4).toUpperCase();
  if (!body.endsWith('6304')) return false;
  return computeCrc16Ccitt(body) === providedCrc;
}

/**
 * Canonicalize an object into sorted key=value&... string for PhizPay HMAC-SHA256 signing.
 */
function canonicalizePhizParams(params) {
  return Object.keys(params || {})
    .filter(
      (k) =>
        k !== 'sign' &&
        k !== 'signature' &&
        k !== 'signType' &&
        params[k] !== undefined &&
        params[k] !== null &&
        params[k] !== ''
    )
    .sort()
    .map((k) => `${k}=${typeof params[k] === 'object' ? JSON.stringify(params[k]) : String(params[k])}`)
    .join('&');
}

function signPhizPayPayload(params, secretKey) {
  const canonical = canonicalizePhizParams(params);
  return crypto.createHmac('sha256', String(secretKey)).update(canonical).digest('hex');
}

function verifyPhizPaySignature(params, providedSignature, secretKey) {
  if (!providedSignature || !secretKey) return false;
  const expected = signPhizPayPayload(params, secretKey);
  const a = Buffer.from(String(providedSignature).toLowerCase(), 'utf8');
  const b = Buffer.from(expected.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Create a signed PhizPay order payload ready for `pz.requestPayment(...)`.
 */
function createPhizPayOrder(options = {}) {
  const {
    merchantId = process.env.PHIZPAY_MERCHANT_ID || 'rv_forge_750891075',
    secretKey = process.env.PHIZPAY_WEBHOOK_SECRET || 'phizpay_dev_secret',
    appId = 'superapp',
    sku = 'pro',
    title = 'SuperApp Pro',
    amountBrl,
    userId = 'phiz_user',
    orderId = `PZ${Date.now()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`
  } = options;

  const plan = resolvePlan({ sku, amountBrl });
  const finalBrl = Number(amountBrl) > 0 ? Number(amountBrl) : plan.amountBrl;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonceStr = crypto.randomBytes(8).toString('hex');

  const unsigned = {
    merchantId,
    orderId,
    appId,
    sku: plan.sku,
    title,
    amountBrl: finalBrl,
    amountCents: Math.round(finalBrl * 100),
    currency: 'BRL',
    userId: String(userId),
    timestamp,
    nonceStr
  };

  const signature = signPhizPayPayload(unsigned, secretKey);
  return {
    ...unsigned,
    signType: 'HMAC-SHA256',
    signature
  };
}

const defaultPhizLedger = new Map();

/**
 * Handle PhizPay webhook callbacks with HMAC-SHA256 verification and idempotency.
 */
function handlePhizPayWebhook(body, headers = {}, options = {}) {
  const secretKey = options.secretKey || process.env.PHIZPAY_WEBHOOK_SECRET || 'phizpay_dev_secret';
  const ledger = options.ledger || defaultPhizLedger;
  if (!body || typeof body !== 'object') {
    return { statusCode: 400, body: { ok: false, error: 'invalid_payload' } };
  }

  const providedSig =
    headers['x-phizpay-signature'] ||
    headers['X-Phizpay-Signature'] ||
    body.signature ||
    body.sign ||
    '';

  if (!verifyPhizPaySignature(body, providedSig, secretKey)) {
    return { statusCode: 401, body: { ok: false, error: 'invalid_phizpay_signature' } };
  }

  const orderId = String(body.orderId || body.outTradeNo || '');
  if (!orderId) {
    return { statusCode: 400, body: { ok: false, error: 'missing_order_id' } };
  }

  if (ledger.has(orderId)) {
    return { statusCode: 200, body: { ok: true, duplicate: true, receipt: ledger.get(orderId) } };
  }

  const status = String(body.status || 'PAID').toUpperCase();
  const receipt = {
    orderId,
    merchantId: body.merchantId || null,
    userId: body.userId ? String(body.userId) : 'unknown',
    appId: body.appId || 'superapp',
    sku: body.sku || 'pro',
    amountCents: Number(body.amountCents || 0),
    currency: body.currency || 'BRL',
    status,
    verified: true,
    recordedAt: new Date().toISOString()
  };

  ledger.set(orderId, receipt);
  if (typeof options.onPaid === 'function' && (status === 'PAID' || status === 'SUCCESS')) {
    options.onPaid(receipt);
  }

  return { statusCode: 200, body: { ok: true, duplicate: false, receipt } };
}

/**
 * Unified Multi-Gateway checkout helper returning active gateway checkout URL
 * (Asaas / Mercado Pago BRL, Polar.sh / Lemon Squeezy USD, or Render Multi-Gateway Portal)
 * + valid BACEN Pix EMV BR Code (`souza@usa.com`) + signed PhizPay order.
 */
function createCheckoutSession(params = {}) {
  const env = params.env || process.env;
  const platform = String(params.platform || 'whatsapp_web').toLowerCase();
  const plan = resolvePlan(params);
  const amountBrl = Number(params.amountBrl) > 0 ? Number(params.amountBrl) : plan.amountBrl;

  const gatewayRes = buildMultiGatewayCheckoutUrl({
    sku: plan.sku,
    amountBrl,
    gateway: params.gateway || 'auto',
    currency: params.currency || 'brl',
    userId: params.userId,
    appId: params.appId,
    email: params.email,
    env
  });

  const pix = buildPixEmvPayload({
    pixKey: params.pixKey || env.PIX_KEY || DEFAULT_PIX_KEY,
    amountBrl,
    description: `${params.appId || 'SuperApp'} ${plan.name}`,
    txid: params.txid
  });

  const phizPay = createPhizPayOrder({
    appId: params.appId,
    sku: plan.sku,
    title: params.title || `${plan.name} — SuperApp`,
    amountBrl,
    userId: params.userId,
    secretKey: params.phizSecretKey
  });

  const gatewayStatus = getActiveGateways(env);

  return {
    ok: true,
    platform,
    activeGateway: gatewayRes.gateway,
    checkoutUrl: gatewayRes.checkoutUrl,
    gateways: gatewayStatus,
    plan,
    amountBrl,
    amountUsd: plan.amountUsd,
    starsPrice: plan.starsPrice,
    pix,
    phizPay
  };
}

module.exports = {
  DEFAULT_PIX_KEY,
  RENDER_CHECKOUT_BASE,
  PLANS,
  STRIPE_PLANS,
  GATEWAY_PRIORITY_BRL,
  GATEWAY_PRIORITY_USD,
  DIRECT_LINK_ENV_MAP,
  resolvePlan,
  getDirectGatewayLink,
  getActiveGateways,
  buildMultiGatewayCheckoutUrl,
  buildStripeCheckoutUrl,
  computeCrc16Ccitt,
  buildPixEmvPayload,
  verifyPixEmvCrc,
  canonicalizePhizParams,
  signPhizPayPayload,
  verifyPhizPaySignature,
  createPhizPayOrder,
  handlePhizPayWebhook,
  createCheckoutSession,
  defaultPhizLedger
};
