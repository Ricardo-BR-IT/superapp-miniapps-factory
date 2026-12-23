'use strict';

/**
 * Telegram Stars (XTR) & Mini App Auth Module
 * - Official Telegram WebApp initData HMAC-SHA256 verification ("WebAppData")
 * - createInvoiceLink (currency: "XTR", provider_token: "")
 * - pre_checkout_query auto-approver
 * - successful_payment handler
 * - /start ref_<userId> deep-link referral credit handler
 */

const crypto = require('node:crypto');

const TELEGRAM_API_BASE = 'https://api.telegram.org';

/**
 * Sign a WebApp initData query string according to the official Telegram spec.
 * Useful for unit/integration tests and local sandbox tooling.
 */
function signInitData(params, botToken) {
  if (!botToken) throw new Error('botToken is required to sign initData');
  const entries = [];
  for (const [k, v] of Object.entries(params || {})) {
    if (k === 'hash' || v === undefined || v === null) continue;
    const strVal = typeof v === 'object' ? JSON.stringify(v) : String(v);
    entries.push([k, strVal]);
  }
  if (!entries.some(([k]) => k === 'auth_date')) {
    entries.push(['auth_date', String(Math.floor(Date.now() / 1000))]);
  }
  entries.sort((a, b) => a[0].localeCompare(b[0]));

  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const sp = new URLSearchParams();
  for (const [k, v] of entries) {
    sp.set(k, v);
  }
  sp.set('hash', hash);
  return sp.toString();
}

/**
 * Verify Telegram WebApp initData per official Telegram Bot API specification:
 *   secret_key = HMAC-SHA256(key="WebAppData", msg=botToken)
 *   computed_hash = hex(HMAC-SHA256(key=secret_key, msg=data_check_string))
 */
function verifyInitData(initData, botToken, options = {}) {
  const maxAgeSeconds = options.maxAgeSeconds !== undefined ? options.maxAgeSeconds : 86400;
  const nowSec = options.nowSec !== undefined ? options.nowSec : Math.floor(Date.now() / 1000);

  if (!initData || typeof initData !== 'string') {
    return { valid: false, reason: 'missing_init_data' };
  }
  if (!botToken || typeof botToken !== 'string') {
    return { valid: false, reason: 'missing_bot_token' };
  }

  const sp = new URLSearchParams(initData);
  const receivedHash = sp.get('hash');
  if (!receivedHash || !/^[0-9a-f]{64}$/i.test(receivedHash)) {
    return { valid: false, reason: 'missing_or_malformed_hash' };
  }

  const pairs = [];
  for (const [key, value] of sp.entries()) {
    if (key === 'hash') continue;
    pairs.push([key, value]);
  }
  pairs.sort((a, b) => a[0].localeCompare(b[0]));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHashHex = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const receivedBuf = Buffer.from(receivedHash.toLowerCase(), 'hex');
  const computedBuf = Buffer.from(computedHashHex.toLowerCase(), 'hex');

  if (receivedBuf.length !== computedBuf.length || !crypto.timingSafeEqual(receivedBuf, computedBuf)) {
    return { valid: false, reason: 'invalid_signature' };
  }

  const authDate = Number(sp.get('auth_date') || 0);
  if (maxAgeSeconds > 0 && authDate > 0) {
    if (nowSec - authDate > maxAgeSeconds) {
      return { valid: false, reason: 'expired_init_data', authDate };
    }
  }

  let user = null;
  const userRaw = sp.get('user');
  if (userRaw) {
    try {
      user = JSON.parse(userRaw);
    } catch (_) {
      user = null;
    }
  }

  return {
    valid: true,
    user,
    authDate,
    queryId: sp.get('query_id') || null,
    startParam: sp.get('start_param') || null,
    chatInstance: sp.get('chat_instance') || null
  };
}

/**
 * Create a Telegram Stars (XTR) invoice link via Bot API createInvoiceLink.
 * Falls back cleanly to a deterministic sandbox link when botToken is absent or sandbox=true.
 */
async function createInvoiceLink(params = {}) {
  const {
    botToken = process.env.TELEGRAM_BOT_TOKEN || '',
    appId = 'superapp',
    sku = 'pro',
    title = 'Upgrade Pro — SuperApp Mini-Apps',
    description = 'Desbloqueie recursos ilimitados com Telegram Stars (XTR).',
    starsPrice = 250,
    userId = 'anon',
    payload,
    photoUrl,
    sandbox = false,
    fetchImpl = globalThis.fetch
  } = params;

  const amount = Math.max(1, Math.round(Number(starsPrice) || 1));
  const invoicePayload =
    payload ||
    JSON.stringify({
      appId,
      sku,
      userId: String(userId),
      ts: Date.now()
    });

  const apiPayload = {
    title: String(title).slice(0, 32),
    description: String(description).slice(0, 255),
    payload: invoicePayload,
    provider_token: '', // Must be empty string for Telegram Stars (XTR)
    currency: 'XTR',
    prices: [{ label: String(title).slice(0, 32), amount }]
  };
  if (photoUrl) apiPayload.photo_url = photoUrl;

  if (!botToken || sandbox) {
    const tokenId = crypto.createHash('sha256').update(invoicePayload + ':' + amount).digest('hex').slice(0, 16);
    return {
      ok: true,
      mode: 'sandbox',
      currency: 'XTR',
      starsPrice: amount,
      invoiceUrl: `https://t.me/$sandbox_xtr_${tokenId}`,
      apiPayload
    };
  }

  const endpoint = `${TELEGRAM_API_BASE}/bot${botToken}/createInvoiceLink`;
  const resp = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(apiPayload)
  });
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    return {
      ok: false,
      mode: 'live',
      error: data.description || `Telegram API HTTP ${resp.status}`,
      apiPayload
    };
  }

  return {
    ok: true,
    mode: 'live',
    currency: 'XTR',
    starsPrice: amount,
    invoiceUrl: data.result,
    apiPayload
  };
}

/**
 * Auto-approve Telegram Stars pre_checkout_query within 10s deadline.
 */
async function handlePreCheckoutQuery(query, options = {}) {
  const { botToken = process.env.TELEGRAM_BOT_TOKEN || '', sandbox = !botToken, fetchImpl = globalThis.fetch } = options;

  if (!query || !query.id) {
    return { ok: false, approved: false, reason: 'missing_pre_checkout_query_id' };
  }

  const isValidCurrency = !query.currency || query.currency === 'XTR';
  const answerBody = isValidCurrency
    ? { pre_checkout_query_id: query.id, ok: true }
    : { pre_checkout_query_id: query.id, ok: false, error_message: 'Unsupported currency; XTR required.' };

  if (!botToken || sandbox) {
    return {
      ok: true,
      mode: 'sandbox',
      approved: answerBody.ok,
      preCheckoutQueryId: query.id,
      currency: query.currency || 'XTR',
      totalAmount: query.total_amount || 0,
      answerBody
    };
  }

  const resp = await fetchImpl(`${TELEGRAM_API_BASE}/bot${botToken}/answerPreCheckoutQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(answerBody)
  });
  const data = await resp.json();
  return {
    ok: Boolean(resp.ok && data.ok),
    mode: 'live',
    approved: answerBody.ok,
    preCheckoutQueryId: query.id,
    telegramResponse: data
  };
}

const defaultPaymentLedger = new Map();

/**
 * Process message.successful_payment idempotently and record Stars revenue.
 */
function handleSuccessfulPayment(message, options = {}) {
  const ledger = options.ledger || defaultPaymentLedger;
  const payment = message && message.successful_payment;
  if (!payment) {
    return { ok: false, reason: 'missing_successful_payment' };
  }

  const chargeId = payment.telegram_payment_charge_id || `tg_${Date.now()}`;
  if (ledger.has(chargeId)) {
    return { ok: true, duplicate: true, receipt: ledger.get(chargeId) };
  }

  let parsedPayload = {};
  try {
    parsedPayload = JSON.parse(payment.invoice_payload || '{}');
  } catch (_) {
    parsedPayload = { raw: payment.invoice_payload };
  }

  const userId = String((message.from && message.from.id) || parsedPayload.userId || 'unknown');
  const receipt = {
    chargeId,
    providerChargeId: payment.provider_payment_charge_id || null,
    userId,
    username: (message.from && message.from.username) || null,
    currency: payment.currency || 'XTR',
    starsAmount: Number(payment.total_amount || 0),
    appId: parsedPayload.appId || 'superapp',
    sku: parsedPayload.sku || 'pro',
    grantedAt: new Date().toISOString()
  };

  ledger.set(chargeId, receipt);
  if (typeof options.onGrant === 'function') {
    options.onGrant(receipt);
  }

  return { ok: true, duplicate: false, receipt };
}

/**
 * Handle `/start ref_<userId>` deep-link command for viral referral credits.
 */
function handleStartCommand(message, options = {}) {
  const text = String((message && message.text) || '').trim();
  if (!text.startsWith('/start')) {
    return { handled: false };
  }

  const parts = text.split(/\s+/);
  const startParam = parts[1] || '';
  const referredUserId = String((message.from && message.from.id) || '');

  const refMatch = /^ref_([A-Za-z0-9_-]+)$/i.exec(startParam);
  if (!refMatch) {
    return {
      handled: true,
      hasReferral: false,
      userId: referredUserId,
      welcomeMessage: 'Bem-vindo ao SuperApp Mini-Apps! Abra o menu para começar.'
    };
  }

  const referrerToken = refMatch[1];
  const referralEngine = options.referralEngine;
  let referralResult = null;
  if (referralEngine && typeof referralEngine.trackReferral === 'function') {
    referralResult = referralEngine.trackReferral({
      referrerCode: `ref_${referrerToken}`,
      referrerUserId: referrerToken,
      referredUserId,
      platform: 'telegram',
      appId: 'telegram_bot'
    });
  }

  return {
    handled: true,
    hasReferral: true,
    referrerToken,
    referredUserId,
    referralResult,
    welcomeMessage:
      referralResult && referralResult.ok
        ? '🎉 Indicação confirmada! Você e quem te indicou receberam bônus de créditos e dias Pro!'
        : 'Bem-vindo ao SuperApp Mini-Apps!'
  };
}

/**
 * Unified Telegram webhook update dispatcher.
 */
async function handleWebhookUpdate(update, options = {}) {
  if (!update || typeof update !== 'object') {
    return { ok: false, event: 'invalid_update' };
  }

  if (update.pre_checkout_query) {
    const res = await handlePreCheckoutQuery(update.pre_checkout_query, options);
    return { ok: res.ok, event: 'pre_checkout_query', result: res };
  }

  if (update.message && update.message.successful_payment) {
    const res = handleSuccessfulPayment(update.message, options);
    return { ok: res.ok, event: 'successful_payment', result: res };
  }

  if (update.message && typeof update.message.text === 'string' && update.message.text.trim().startsWith('/start')) {
    const res = handleStartCommand(update.message, options);
    return { ok: true, event: 'start_command', result: res };
  }

  return { ok: true, event: 'ignored', updateId: update.update_id || null };
}

module.exports = {
  signInitData,
  verifyInitData,
  createInvoiceLink,
  handlePreCheckoutQuery,
  handleSuccessfulPayment,
  handleStartCommand,
  handleWebhookUpdate,
  defaultPaymentLedger
};
