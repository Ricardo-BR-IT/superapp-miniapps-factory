'use strict';

/**
 * Discord Activities & Monetization Entitlements Module
 * - Pure Node.js Ed25519 signature verification (zero external deps)
 * - ENTITLEMENT_CREATE / ENTITLEMENT_UPDATE / ENTITLEMENT_DELETE handlers
 * - SKU Catalog: $9.99/mo Pro Guild, $29.99/mo Enterprise Guild (85% rev share)
 */

const crypto = require('node:crypto');

// ASN.1 SPKI DER header for a 32-byte raw Ed25519 public key
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

const REV_SHARE_RATE = 0.85;

const SKU_CATALOG = Object.freeze({
  pro_guild: {
    skuId: 'sku_pro_guild_monthly',
    slug: 'pro_guild',
    name: 'Pro Guild',
    priceUsd: 9.99,
    interval: 'month',
    revShareRate: REV_SHARE_RATE,
    netRevenueUsd: Number((9.99 * REV_SHARE_RATE).toFixed(2)),
    features: [
      'Up to 500 AI/Apify runs per month across guild members',
      'All 5 SuperApp Mini-Apps unlocked inside Discord Activities',
      'Priority webhook alerts & shared guild dashboard'
    ]
  },
  enterprise_guild: {
    skuId: 'sku_enterprise_guild_monthly',
    slug: 'enterprise_guild',
    name: 'Enterprise Guild',
    priceUsd: 29.99,
    interval: 'month',
    revShareRate: REV_SHARE_RATE,
    netRevenueUsd: Number((29.99 * REV_SHARE_RATE).toFixed(2)),
    features: [
      'Unlimited AI/Apify runs & SEFAZ NF-e batch audits',
      'Dedicated multi-channel automations & custom webhooks',
      'White-label exports & priority SLA support'
    ]
  }
});

function findSkuByIdOrSlug(skuIdentifier) {
  if (!skuIdentifier) return null;
  const normalized = String(skuIdentifier).toLowerCase();
  for (const sku of Object.values(SKU_CATALOG)) {
    if (sku.skuId.toLowerCase() === normalized || sku.slug.toLowerCase() === normalized) {
      return sku;
    }
  }
  return null;
}

/**
 * Verify Discord Interaction / Webhook Ed25519 signature using native Node crypto.
 * Message verified is: Buffer.concat([Buffer.from(timestamp), rawBodyBuffer]).
 */
function verifyDiscordSignature({ publicKeyHex, signatureHex, timestamp, rawBody }) {
  try {
    if (!publicKeyHex || !signatureHex || !timestamp || rawBody === undefined || rawBody === null) {
      return false;
    }
    const pubRaw = Buffer.from(String(publicKeyHex), 'hex');
    const sigBuf = Buffer.from(String(signatureHex), 'hex');
    if (pubRaw.length !== 32 || sigBuf.length !== 64) {
      return false;
    }

    const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, pubRaw]);
    const keyObject = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
    const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
    const message = Buffer.concat([Buffer.from(String(timestamp), 'utf8'), bodyBuf]);

    return crypto.verify(null, message, keyObject, sigBuf);
  } catch (_) {
    return false;
  }
}

/**
 * Generate an Ed25519 test keypair returning raw 32-byte publicKeyHex + KeyObject privateKey.
 */
function generateEd25519TestKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ format: 'der', type: 'spki' });
  const rawPubKey = spkiDer.subarray(spkiDer.length - 32);
  return {
    publicKeyHex: rawPubKey.toString('hex'),
    privateKey
  };
}

/**
 * Sign a Discord payload (timestamp + rawBody) with an Ed25519 private KeyObject.
 */
function signDiscordPayload(privateKey, timestamp, rawBody) {
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const message = Buffer.concat([Buffer.from(String(timestamp), 'utf8'), bodyBuf]);
  return crypto.sign(null, message, privateKey).toString('hex');
}

class DiscordEntitlementStore {
  constructor() {
    this.entitlements = new Map();
    this.auditLog = [];
  }

  handleEntitlementCreate(entitlement) {
    if (!entitlement || !entitlement.id) {
      return { ok: false, reason: 'missing_entitlement_id' };
    }
    const sku = findSkuByIdOrSlug(entitlement.sku_id) || SKU_CATALOG.pro_guild;
    const record = {
      id: String(entitlement.id),
      skuId: String(entitlement.sku_id || sku.skuId),
      skuSlug: sku.slug,
      skuName: sku.name,
      guildId: entitlement.guild_id ? String(entitlement.guild_id) : null,
      userId: entitlement.user_id ? String(entitlement.user_id) : null,
      applicationId: entitlement.application_id ? String(entitlement.application_id) : null,
      priceUsd: sku.priceUsd,
      revShareRate: sku.revShareRate,
      netRevenueUsd: sku.netRevenueUsd,
      status: 'active',
      startsAt: entitlement.starts_at || new Date().toISOString(),
      endsAt: entitlement.ends_at || null,
      updatedAt: new Date().toISOString()
    };

    this.entitlements.set(record.id, record);
    this.auditLog.push({ event: 'ENTITLEMENT_CREATE', id: record.id, at: record.updatedAt });
    return { ok: true, event: 'ENTITLEMENT_CREATE', entitlement: record };
  }

  handleEntitlementUpdate(entitlement) {
    if (!entitlement || !entitlement.id) {
      return { ok: false, reason: 'missing_entitlement_id' };
    }
    const existing = this.entitlements.get(String(entitlement.id));
    if (!existing) {
      return this.handleEntitlementCreate(entitlement);
    }
    const updated = {
      ...existing,
      endsAt: entitlement.ends_at !== undefined ? entitlement.ends_at : existing.endsAt,
      status: entitlement.deleted ? 'deleted' : 'active',
      updatedAt: new Date().toISOString()
    };
    this.entitlements.set(updated.id, updated);
    this.auditLog.push({ event: 'ENTITLEMENT_UPDATE', id: updated.id, at: updated.updatedAt });
    return { ok: true, event: 'ENTITLEMENT_UPDATE', entitlement: updated };
  }

  handleEntitlementDelete(entitlement) {
    if (!entitlement || !entitlement.id) {
      return { ok: false, reason: 'missing_entitlement_id' };
    }
    const id = String(entitlement.id);
    const existing = this.entitlements.get(id) || {
      id,
      skuId: entitlement.sku_id ? String(entitlement.sku_id) : null,
      guildId: entitlement.guild_id ? String(entitlement.guild_id) : null,
      userId: entitlement.user_id ? String(entitlement.user_id) : null
    };
    const deletedRecord = {
      ...existing,
      status: 'deleted',
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.entitlements.set(id, deletedRecord);
    this.auditLog.push({ event: 'ENTITLEMENT_DELETE', id, at: deletedRecord.updatedAt });
    return { ok: true, event: 'ENTITLEMENT_DELETE', entitlement: deletedRecord };
  }

  getActiveForGuild(guildId) {
    const out = [];
    for (const ent of this.entitlements.values()) {
      if (ent.guildId === String(guildId) && ent.status === 'active') {
        out.push(ent);
      }
    }
    return out;
  }

  getActiveForUser(userId) {
    const out = [];
    for (const ent of this.entitlements.values()) {
      if (ent.userId === String(userId) && ent.status === 'active') {
        out.push(ent);
      }
    }
    return out;
  }
}

const defaultStore = new DiscordEntitlementStore();

/**
 * Handle Discord Interactions & Webhook Events endpoint.
 * Supports:
 *   - Signature enforcement when publicKeyHex is provided (returns status 401 on failure)
 *   - Type 1 PING -> { type: 1 }
 *   - Type 2 APPLICATION_COMMAND -> Slash commands
 *   - Webhook events: ENTITLEMENT_CREATE, ENTITLEMENT_UPDATE, ENTITLEMENT_DELETE
 */
function handleInteraction({ rawBody, headers = {}, publicKeyHex = process.env.DISCORD_PUBLIC_KEY || '', store = defaultStore }) {
  const sig = headers['x-signature-ed25519'] || headers['X-Signature-Ed25519'] || '';
  const ts = headers['x-signature-timestamp'] || headers['X-Signature-Timestamp'] || '';

  if (publicKeyHex) {
    const valid = verifyDiscordSignature({
      publicKeyHex,
      signatureHex: sig,
      timestamp: ts,
      rawBody
    });
    if (!valid) {
      return { statusCode: 401, body: { error: 'invalid_request_signature' } };
    }
  }

  let payload;
  try {
    payload = typeof rawBody === 'string' || Buffer.isBuffer(rawBody) ? JSON.parse(String(rawBody)) : rawBody;
  } catch (_) {
    return { statusCode: 400, body: { error: 'invalid_json' } };
  }

  // Discord Webhook Event envelope (type === 0 PING or type === 1 EVENT with event.type)
  if (payload && payload.event && payload.event.type) {
    const evtType = payload.event.type;
    const evtData = payload.event.data || {};
    if (evtType === 'ENTITLEMENT_CREATE') {
      return { statusCode: 200, body: store.handleEntitlementCreate(evtData) };
    }
    if (evtType === 'ENTITLEMENT_UPDATE') {
      return { statusCode: 200, body: store.handleEntitlementUpdate(evtData) };
    }
    if (evtType === 'ENTITLEMENT_DELETE') {
      return { statusCode: 200, body: store.handleEntitlementDelete(evtData) };
    }
    return { statusCode: 200, body: { ok: true, event: evtType, ignored: true } };
  }

  // Direct event format (e.g. { t: 'ENTITLEMENT_CREATE', d: {...} })
  if (payload && payload.t === 'ENTITLEMENT_CREATE') {
    return { statusCode: 200, body: store.handleEntitlementCreate(payload.d || payload.data) };
  }
  if (payload && payload.t === 'ENTITLEMENT_UPDATE') {
    return { statusCode: 200, body: store.handleEntitlementUpdate(payload.d || payload.data) };
  }
  if (payload && payload.t === 'ENTITLEMENT_DELETE') {
    return { statusCode: 200, body: store.handleEntitlementDelete(payload.d || payload.data) };
  }

  // Standard Interaction Type 1: PING
  if (payload && payload.type === 1) {
    return { statusCode: 200, body: { type: 1 } };
  }

  // Interaction Type 2: APPLICATION_COMMAND
  if (payload && payload.type === 2) {
    const cmdName = (payload.data && payload.data.name) || 'status';
    if (cmdName === 'upgrade') {
      return {
        statusCode: 200,
        body: {
          type: 4,
          data: {
            content:
              '⚡ **SuperApp Mini-Apps Guild Plans (85% Creator Rev Share)**\n' +
              '• **Pro Guild** — `$9.99/mo` (`sku_pro_guild_monthly`)\n' +
              '• **Enterprise Guild** — `$29.99/mo` (`sku_enterprise_guild_monthly`)',
            flags: 64
          }
        }
      };
    }

    const active = payload.guild_id ? store.getActiveForGuild(payload.guild_id) : [];
    return {
      statusCode: 200,
      body: {
        type: 4,
        data: {
          content:
            active.length > 0
              ? `✅ Guild ativa no plano **${active[0].skuName}** ($${active[0].priceUsd}/mo).`
              : 'ℹ️ Esta Guild está no plano Free. Use `/upgrade` para ativar Pro Guild ($9.99/mo) ou Enterprise Guild ($29.99/mo).',
          flags: 64
        }
      }
    };
  }

  return { statusCode: 200, body: { ok: true, handled: false } };
}

module.exports = {
  SKU_CATALOG,
  REV_SHARE_RATE,
  findSkuByIdOrSlug,
  verifyDiscordSignature,
  generateEd25519TestKeyPair,
  signDiscordPayload,
  DiscordEntitlementStore,
  defaultStore,
  handleInteraction
};
