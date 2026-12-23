'use strict';

/**
 * Unified Payments Module:
 * - Live Stripe Payment Links Catalog (Starter R$39, Pro R$129, Scale R$299)
 * - BACEN Pix EMV (BR Code) Payload Builder + CRC16-CCITT (souza@usa.com)
 * - PhizPay Order-Signing & Webhook Verification Handler (HMAC-SHA256)
 */

const crypto = require('node:crypto');

const DEFAULT_PIX_KEY = process.env.PIX_KEY || 'souza@usa.com';
const DEFAULT_MERCHANT_NAME = process.env.PIX_MERCHANT_NAME || 'RICARDO VIEIRA FORGE';
const DEFAULT_MERCHANT_CITY = process.env.PIX_MERCHANT_CITY || 'SAQUAREMA';

const STRIPE_PLANS = Object.freeze({
  starter: {
    sku: 'starter',
    name: 'Starter',
    amountBrl: 39,
    amountUsd: 9.99,
    starsPrice: 250,
    stripePaymentLink: process.env.STRIPE_STARTER_LINK || 'https://buy.stripe.com/8x214pgMF3lU3tWcEr9MY00'
  },
  pro: {
    sku: 'pro',
    name: 'Pro',
    amountBrl: 129,
    amountUsd: 24.99,
    starsPrice: 750,
    stripePaymentLink: process.env.STRIPE_PRO_LINK || 'https://buy.stripe.com/00w6oJdAt1dM9Skawj9MY01'
  },
  scale: {
    sku: 'scale',
    name: 'Scale',
    amountBrl: 299,
    amountUsd: 59.99,
    starsPrice: 1750,
    stripePaymentLink: process.env.STRIPE_SCALE_LINK || 'https://buy.stripe.com/fZuaEZ7c55u28Og33R9MY02'
  }
});

function resolvePlan({ sku, plan, amountBrl } = {}) {
  const key = String(plan || sku || '').toLowerCase();
  if (key.includes('scale') || key.includes('enterprise')) return STRIPE_PLANS.scale;
  if (key.includes('pro')) return STRIPE_PLANS.pro;
  if (key.includes('starter') || key.includes('basic')) return STRIPE_PLANS.starter;

  const brl = Number(amountBrl);
  if (!Number.isNaN(brl) && brl > 0) {
    if (brl >= 200) return STRIPE_PLANS.scale;
    if (brl >= 80) return STRIPE_PLANS.pro;
    return STRIPE_PLANS.starter;
  }
  return STRIPE_PLANS.pro;
}

function buildStripeCheckoutUrl({ sku, plan, amountBrl, userId, appId, email } = {}) {
  const resolved = resolvePlan({ sku, plan, amountBrl });
  const url = new URL(resolved.stripePaymentLink);
  if (userId || appId) {
    url.searchParams.set('client_reference_id', `${userId || 'guest'}_${appId || 'superapp'}_${resolved.sku}`);
  }
  if (email) {
    url.searchParams.set('prefilled_email', String(email));
  }
  return {
    plan: resolved,
    checkoutUrl: url.toString()
  };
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
 * Unified checkout helper returning Stripe Payment Link + Pix EMV BR Code + PhizPay order.
 */
function createCheckoutSession(params = {}) {
  const platform = String(params.platform || 'whatsapp_web').toLowerCase();
  const plan = resolvePlan(params);
  const amountBrl = Number(params.amountBrl) > 0 ? Number(params.amountBrl) : plan.amountBrl;
  const stripe = buildStripeCheckoutUrl({
    sku: plan.sku,
    amountBrl,
    userId: params.userId,
    appId: params.appId,
    email: params.email
  });
  const pix = buildPixEmvPayload({
    pixKey: params.pixKey || DEFAULT_PIX_KEY,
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

  return {
    ok: true,
    platform,
    plan,
    amountBrl,
    amountUsd: plan.amountUsd,
    starsPrice: plan.starsPrice,
    stripeCheckoutUrl: stripe.checkoutUrl,
    pix,
    phizPay
  };
}

module.exports = {
  DEFAULT_PIX_KEY,
  STRIPE_PLANS,
  resolvePlan,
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
