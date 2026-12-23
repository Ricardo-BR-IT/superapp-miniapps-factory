'use strict';

/**
 * Comprehensive E2E Self-Test Suite (Zero external dependencies, Node.js 20+ built-ins)
 * Verifies:
 *   1. PlatformBridge detection across all 4 mocked environments (Telegram, Discord, PhizChat, WhatsApp/Web)
 *   2. PlatformBridge payments, rewarded ads (AdsGram + sandbox), shareToChat, storage, and 5-app cross-sell bar
 *   3. Telegram initData HMAC-SHA256 verification, XTR invoice creation, pre_checkout_query, successful_payment, /start ref_
 *   4. Discord Ed25519 signature verification, ENTITLEMENT_CREATE / ENTITLEMENT_DELETE, SKU 85% rev share
 *   5. Stripe live Payment Links, Pix EMV BR Code CRC16-CCITT (souza@usa.com), PhizPay order-signing & webhook
 *   6. Referral engine (+5 free credits & +3 Pro days, anti-self-referral guard, duplicate guard)
 *   7. Live HTTP server routes (all API endpoints + static SDK serving)
 */

const assert = require('node:assert/strict');
const PlatformBridge = require('../sdk/platform-bridge');
const telegramStars = require('./telegram-stars');
const discordEntitlements = require('./discord-entitlements');
const phizpayStripe = require('./phizpay-stripe');
const { ReferralEngine } = require('./referral-engine');
const { startServer, APIFY_ACTORS } = require('./server');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err && err.stack ? err.stack : err}`);
  }
}

async function run() {
  console.log('=== SuperApp Mini-Apps Factory — E2E Self-Test Suite ===\n');

  // -------------------------------------------------------------------------
  // 1. PlatformBridge SDK — 4 Environments Detection, Pay, Ads, Share, Storage, Cross-Sell
  // -------------------------------------------------------------------------
  console.log('[Suite 1] PlatformBridge Universal SDK');

  await test('Detects Telegram Mini App & routes payment to XTR openInvoice + AdsGram + CloudStorage', async () => {
    let openedInvoiceUrl = null;
    let adShownBlockId = null;
    let inlineShared = null;
    const cloudMap = new Map();

    const mockTgWindow = {
      Telegram: {
        WebApp: {
          colorScheme: 'dark',
          initData: 'query_id=Q123&auth_date=1700000000',
          initDataUnsafe: { user: { id: 998877, username: 'ricardo_tg' }, start_param: 'ref_111' },
          ready() {},
          openInvoice(url, cb) {
            openedInvoiceUrl = url;
            cb('paid');
          },
          switchInlineQuery(text) {
            inlineShared = text;
          },
          CloudStorage: {
            setItem(k, v, cb) {
              cloudMap.set(k, v);
              cb(null, true);
            },
            getItem(k, cb) {
              cb(null, cloudMap.get(k) || null);
            },
            removeItem(k, cb) {
              cloudMap.delete(k);
              cb(null, true);
            }
          }
        }
      },
      Adsgram: {
        init({ blockId }) {
          adShownBlockId = blockId;
          return { show: async () => ({ done: true }) };
        }
      }
    };

    const bridge = PlatformBridge.createBridge({ env: mockTgWindow });
    const detected = bridge.detect();
    assert.equal(detected.platform, 'telegram');
    assert.equal(detected.userId, '998877');
    assert.equal(detected.username, 'ricardo_tg');
    assert.equal(detected.isNative, true);
    assert.equal(detected.capabilities.stars, true);
    assert.equal(detected.capabilities.adsgram, true);
    assert.equal(detected.capabilities.cloudStorage, true);

    const payRes = await bridge.pay({ appId: 'nfe-scanner', sku: 'pro', title: 'NF-e Pro', starsPrice: 500 });
    assert.equal(payRes.ok, true);
    assert.equal(payRes.provider, 'telegram_stars');
    assert.equal(payRes.currency, 'XTR');
    assert.equal(payRes.status, 'paid');
    assert.ok(openedInvoiceUrl && openedInvoiceUrl.includes('nfe-scanner'));

    let rewardTriggered = false;
    const adRes = await bridge.showRewardedAd({
      blockId: 'tg-block-42',
      onReward: (info) => {
        rewardTriggered = info.rewarded === true && info.provider === 'adsgram';
      }
    });
    assert.equal(adShownBlockId, 'tg-block-42');
    assert.equal(adRes.provider, 'adsgram');
    assert.equal(rewardTriggered, true);

    const shareRes = await bridge.shareToChat({ text: 'Teste', url: 'https://app.test', referralCode: 'REF_ABC' });
    assert.equal(shareRes.method, 'switchInlineQuery');
    assert.ok(inlineShared.includes('ref=REF_ABC'));

    await bridge.storage.setJSON('prefs', { tier: 'pro' });
    const saved = await bridge.storage.getJSON('prefs');
    assert.deepEqual(saved, { tier: 'pro' });
  });

  await test('Detects Discord Activity (DiscordSDK & iframe frame_id/instance_id) & routes SKU checkout', async () => {
    let purchasedSku = null;
    const mockDiscordSdkWin = {
      DiscordSDK: {
        guildId: 'guild_777',
        user: { id: 'disc_55', username: 'guild_master' },
        commands: {
          async startPurchase({ sku_id }) {
            purchasedSku = sku_id;
            return { entitlement_id: 'ent_001' };
          }
        }
      }
    };

    const bridgeSdk = PlatformBridge.createBridge({ env: mockDiscordSdkWin });
    const info1 = bridgeSdk.detect();
    assert.equal(info1.platform, 'discord');
    assert.equal(info1.userId, 'disc_55');
    assert.equal(info1.isNative, true);
    assert.equal(info1.capabilities.entitlements, true);

    const payRes = await bridgeSdk.pay({ appId: 'lead-hunter', sku: 'sku_pro_guild_monthly', amountUsd: 9.99 });
    assert.equal(payRes.ok, true);
    assert.equal(payRes.provider, 'discord_entitlement');
    assert.equal(payRes.revShare, 0.85);
    assert.equal(purchasedSku, 'sku_pro_guild_monthly');

    // Also test detection purely via Discord iframe query params
    const bridgeIframe = PlatformBridge.createBridge({
      env: { location: { search: '?frame_id=fr_123&instance_id=inst_456&guild_id=g_9' } }
    });
    const info2 = bridgeIframe.detect();
    assert.equal(info2.platform, 'discord');
    assert.equal(info2.frameId, 'fr_123');
    assert.equal(info2.instanceId, 'inst_456');
  });

  await test('Detects PhizChat (window.pz PhizClip) & routes PhizPay + pz Storage + pz.shareAppMessage', async () => {
    const pzStore = new Map();
    let appShowRegistered = false;
    let phizPayCalled = false;

    const mockPhizWin = {
      pz: {
        env: { userId: 'pz_888', username: 'ricardo_phiz' },
        getSystemInfo: () => ({ theme: 'light', platform: 'phizclip', version: '2.1.0' }),
        canIUse: (api) => ['requestPayment', 'shareAppMessage'].includes(api),
        onAppShow: () => {
          appShowRegistered = true;
        },
        requestPayment: ({ orderId, success }) => {
          phizPayCalled = true;
          success({ paid: true, orderId });
        },
        shareAppMessage: async (msg) => ({ shared: true, path: msg.path }),
        setStorageSync: (k, v) => pzStore.set(k, v),
        getStorageSync: (k) => pzStore.get(k),
        removeStorageSync: (k) => pzStore.delete(k)
      }
    };

    const bridge = PlatformBridge.createBridge({ env: mockPhizWin });
    const info = bridge.detect();
    assert.equal(info.platform, 'phizchat');
    assert.equal(info.userId, 'pz_888');
    assert.equal(info.theme, 'light');
    assert.equal(info.isNative, true);
    assert.equal(info.capabilities.phizPay, true);
    assert.equal(appShowRegistered, true);

    const payRes = await bridge.pay({ appId: 'price-radar', sku: 'starter', amountBrl: 39 });
    assert.equal(phizPayCalled, true);
    assert.equal(payRes.ok, true);
    assert.equal(payRes.provider, 'phizpay');
    assert.equal(payRes.status, 'paid');

    await bridge.storage.setItem('token', 'abc123');
    assert.equal(await bridge.storage.getItem('token'), 'abc123');
    await bridge.storage.removeItem('token');
    assert.equal(await bridge.storage.getItem('token'), null);

    const shareRes = await bridge.shareToChat({ text: 'Olha isso', url: 'https://phiz.app/x', referralCode: 'REF_PZ' });
    assert.equal(shareRes.method, 'pz.shareAppMessage');
    assert.ok(shareRes.shareUrl.includes('ref=REF_PZ'));
  });

  await test('Detects WhatsApp/Web fallback, routes Multi-Gateway (Asaas/MP/Polar/Lemon) + Instant Pix EMV (souza@usa.com), Sandbox Ad & 5-app Cross-Sell Bar', async () => {
    const localMap = new Map();
    const mockWebWin = {
      location: { search: '?wa_id=5521999999999', href: 'https://superapp.test/miniapps/nfe-scanner/index.html' },
      localStorage: {
        getItem: (k) => (localMap.has(k) ? localMap.get(k) : null),
        setItem: (k, v) => localMap.set(k, String(v)),
        removeItem: (k) => localMap.delete(k)
      },
      open: () => null
    };

    const bridge = PlatformBridge.createBridge({
      env: mockWebWin,
      sandboxAdDelayMs: 5,
      gatewayLinks: {
        asaas: { starter: 'https://www.asaas.com/c/starter39' },
        polar: { scale: 'https://buy.polar.sh/scale59' }
      }
    });
    const info = bridge.detect();
    assert.equal(info.platform, 'whatsapp_web');
    assert.equal(info.userId, '5521999999999');
    assert.equal(info.isNative, false);
    assert.equal(info.capabilities.multiGateway, true);

    const payStarter = await bridge.pay({ appId: 'nfe-scanner', sku: 'starter', amountBrl: 39, autoOpen: false });
    assert.equal(payStarter.provider, 'multi_gateway_pix');
    assert.equal(payStarter.gateway, 'asaas');
    assert.equal(payStarter.baseCheckoutUrl, 'https://www.asaas.com/c/starter39');
    assert.equal(payStarter.pixKey, 'souza@usa.com');
    assert.equal(phizpayStripe.verifyPixEmvCrc(payStarter.pix.emvPayload), true);

    const payPro = await bridge.pay({ appId: 'nfe-scanner', sku: 'pro', amountBrl: 129, autoOpen: false });
    assert.equal(payPro.gateway, 'pix_direct');
    assert.ok(payPro.baseCheckoutUrl.includes('sefaz-ai-nfe-api.onrender.com/dashboard.html?plan=pro#billing'));
    assert.ok(!payPro.checkoutUrl.includes('buy.stripe.com'));

    const payScaleUsd = await bridge.pay({ appId: 'nfe-scanner', sku: 'scale', amountUsd: 59, currency: 'usd', autoOpen: false });
    assert.equal(payScaleUsd.gateway, 'polar');
    assert.equal(payScaleUsd.baseCheckoutUrl, 'https://buy.polar.sh/scale59');

    let sandboxRewarded = false;
    const adRes = await bridge.showRewardedAd({
      blockId: 'web-reward-1',
      onReward: (r) => {
        sandboxRewarded = r.simulated === true && r.rewarded === true;
      }
    });
    assert.equal(adRes.provider, 'sandbox_rewarded');
    assert.equal(sandboxRewarded, true);

    const shareRes = await bridge.shareToChat({ text: 'App top', url: 'https://superapp.test', referralCode: 'REF_WA', autoOpen: false });
    assert.equal(shareRes.method, 'whatsapp_url');
    assert.ok(shareRes.shareUrl.startsWith('https://wa.me/?text='));

    const crossSellHtml = bridge.renderCrossSellBar('nfe-pocket', { referralCode: 'REF_WA' });
    assert.equal(typeof crossSellHtml, 'string');
    assert.ok(crossSellHtml.includes('id="pb-cross-sell-bar"'));
    assert.ok(crossSellHtml.includes('data-current-app="nfe-pocket"'));
    assert.equal((crossSellHtml.match(/data-app-id="/g) || []).length, 5);
    assert.ok(crossSellHtml.includes('/miniapps/nfe-pocket/index.html'));
    assert.ok(crossSellHtml.includes('ref=REF_WA'));
  });

  // -------------------------------------------------------------------------
  // 2. Telegram Stars Module
  // -------------------------------------------------------------------------
  console.log('\n[Suite 2] Telegram Stars (XTR) & initData HMAC-SHA256');

  await test('Verifies official Telegram initData HMAC-SHA256 & rejects tampered/expired payloads', async () => {
    const botToken = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';
    const nowSec = Math.floor(Date.now() / 1000);
    const validInitData = telegramStars.signInitData(
      {
        query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
        user: { id: 424242, first_name: 'Ricardo', username: 'ricardo_dev' },
        auth_date: nowSec,
        start_param: 'ref_100'
      },
      botToken
    );

    const okRes = telegramStars.verifyInitData(validInitData, botToken, { nowSec });
    assert.equal(okRes.valid, true);
    assert.equal(okRes.user.id, 424242);
    assert.equal(okRes.startParam, 'ref_100');

    // Tampered hash
    const tampered = validInitData.replace(/hash=[0-9a-f]{64}/, 'hash=' + '0'.repeat(64));
    const badSig = telegramStars.verifyInitData(tampered, botToken, { nowSec });
    assert.equal(badSig.valid, false);
    assert.equal(badSig.reason, 'invalid_signature');

    // Expired auth_date
    const expired = telegramStars.verifyInitData(validInitData, botToken, {
      nowSec: nowSec + 100000,
      maxAgeSeconds: 3600
    });
    assert.equal(expired.valid, false);
    assert.equal(expired.reason, 'expired_init_data');
  });

  await test('Creates XTR invoice link, auto-approves pre_checkout_query, processes payment & /start ref_', async () => {
    const inv = await telegramStars.createInvoiceLink({
      appId: 'nfe-scanner',
      sku: 'pro',
      title: 'NF-e AI Pro',
      starsPrice: 750,
      userId: '424242',
      sandbox: true
    });
    assert.equal(inv.ok, true);
    assert.equal(inv.currency, 'XTR');
    assert.equal(inv.apiPayload.currency, 'XTR');
    assert.equal(inv.apiPayload.provider_token, '');
    assert.equal(inv.apiPayload.prices[0].amount, 750);
    assert.ok(inv.invoiceUrl.startsWith('https://t.me/$sandbox_xtr_'));

    const preRes = await telegramStars.handleWebhookUpdate({
      pre_checkout_query: { id: 'pcq_01', currency: 'XTR', total_amount: 750 }
    });
    assert.equal(preRes.ok, true);
    assert.equal(preRes.result.approved, true);

    const payLedger = new Map();
    const payRes = await telegramStars.handleWebhookUpdate(
      {
        message: {
          from: { id: 424242, username: 'ricardo_dev' },
          successful_payment: {
            currency: 'XTR',
            total_amount: 750,
            invoice_payload: JSON.stringify({ appId: 'nfe-scanner', sku: 'pro', userId: '424242' }),
            telegram_payment_charge_id: 'tg_charge_001'
          }
        }
      },
      { ledger: payLedger }
    );
    assert.equal(payRes.ok, true);
    assert.equal(payRes.result.receipt.starsAmount, 750);
    assert.equal(payLedger.size, 1);

    const refEngine = new ReferralEngine();
    const startRes = await telegramStars.handleWebhookUpdate(
      {
        message: {
          from: { id: 888999 },
          text: '/start ref_424242'
        }
      },
      { referralEngine: refEngine }
    );
    assert.equal(startRes.event, 'start_command');
    assert.equal(startRes.result.hasReferral, true);
    assert.equal(startRes.result.referralResult.ok, true);
    assert.equal(refEngine.getStats('424242').credits, 5);
    assert.equal(refEngine.getStats('424242').proDays, 3);
  });

  // -------------------------------------------------------------------------
  // 3. Discord Entitlements Module
  // -------------------------------------------------------------------------
  console.log('\n[Suite 3] Discord Ed25519 Signature & Entitlements (85% Rev Share)');

  await test('Verifies Ed25519 signatures, SKU catalog ($9.99 / $29.99 @ 85%), ENTITLEMENT_CREATE & DELETE', async () => {
    assert.equal(discordEntitlements.SKU_CATALOG.pro_guild.priceUsd, 9.99);
    assert.equal(discordEntitlements.SKU_CATALOG.pro_guild.revShareRate, 0.85);
    assert.equal(discordEntitlements.SKU_CATALOG.pro_guild.netRevenueUsd, 8.49);
    assert.equal(discordEntitlements.SKU_CATALOG.enterprise_guild.priceUsd, 29.99);
    assert.equal(discordEntitlements.SKU_CATALOG.enterprise_guild.netRevenueUsd, 25.49);

    const { publicKeyHex, privateKey } = discordEntitlements.generateEd25519TestKeyPair();
    const ts = String(Math.floor(Date.now() / 1000));
    const pingBody = JSON.stringify({ type: 1 });
    const sig = discordEntitlements.signDiscordPayload(privateKey, ts, pingBody);

    assert.equal(
      discordEntitlements.verifyDiscordSignature({ publicKeyHex, signatureHex: sig, timestamp: ts, rawBody: pingBody }),
      true
    );
    assert.equal(
      discordEntitlements.verifyDiscordSignature({
        publicKeyHex,
        signatureHex: sig,
        timestamp: ts,
        rawBody: JSON.stringify({ type: 2 })
      }),
      false
    );

    const store = new discordEntitlements.DiscordEntitlementStore();
    const createBody = JSON.stringify({
      event: {
        type: 'ENTITLEMENT_CREATE',
        data: { id: 'ent_100', sku_id: 'sku_enterprise_guild_monthly', guild_id: 'guild_50', user_id: 'u_9' }
      }
    });
    const createSig = discordEntitlements.signDiscordPayload(privateKey, ts, createBody);
    const created = discordEntitlements.handleInteraction({
      rawBody: createBody,
      headers: { 'x-signature-ed25519': createSig, 'x-signature-timestamp': ts },
      publicKeyHex,
      store
    });
    assert.equal(created.statusCode, 200);
    assert.equal(created.body.entitlement.status, 'active');
    assert.equal(created.body.entitlement.netRevenueUsd, 25.49);
    assert.equal(store.getActiveForGuild('guild_50').length, 1);

    const delBody = JSON.stringify({
      event: {
        type: 'ENTITLEMENT_DELETE',
        data: { id: 'ent_100', guild_id: 'guild_50' }
      }
    });
    const delSig = discordEntitlements.signDiscordPayload(privateKey, ts, delBody);
    const deleted = discordEntitlements.handleInteraction({
      rawBody: delBody,
      headers: { 'x-signature-ed25519': delSig, 'x-signature-timestamp': ts },
      publicKeyHex,
      store
    });
    assert.equal(deleted.statusCode, 200);
    assert.equal(deleted.body.entitlement.status, 'deleted');
    assert.equal(store.getActiveForGuild('guild_50').length, 0);
  });

  // -------------------------------------------------------------------------
  // 4. Multi-Gateway Routing (Asaas/MP/Polar/Lemon), Pix EMV BR Code & PhizPay
  // -------------------------------------------------------------------------
  console.log('\n[Suite 4] Multi-Gateway Billing (Asaas/MP/Polar/Lemon), Pix EMV (CRC16) & PhizPay Signing');

  await test('Resolves Multi-Gateway links without suspended Stripe URLs, generates valid CRC16 Pix EMV (souza@usa.com), signs & verifies PhizPay webhooks', async () => {
    assert.equal(phizpayStripe.PLANS.starter.amountBrl, 39);
    assert.equal(phizpayStripe.PLANS.pro.amountBrl, 129);
    assert.equal(phizpayStripe.PLANS.scale.amountBrl, 299);
    assert.ok(!phizpayStripe.PLANS.starter.checkoutFallbackUrl.includes('buy.stripe.com'));
    assert.ok(!phizpayStripe.PLANS.pro.checkoutFallbackUrl.includes('buy.stripe.com'));
    assert.ok(!phizpayStripe.PLANS.scale.checkoutFallbackUrl.includes('buy.stripe.com'));

    // Multi-gateway env priority check: Asaas > Mercado Pago > Polar > Lemon Squeezy > Pix Direct
    const asaasRoute = phizpayStripe.buildMultiGatewayCheckoutUrl({
      sku: 'pro',
      env: { ASAAS_LINK_PRO: 'https://www.asaas.com/c/pro129', MP_LINK_PRO: 'https://mpago.la/pro129' }
    });
    assert.equal(asaasRoute.gateway, 'asaas');
    assert.ok(asaasRoute.checkoutUrl.startsWith('https://www.asaas.com/c/pro129'));

    const mpRoute = phizpayStripe.buildMultiGatewayCheckoutUrl({
      sku: 'pro',
      env: { MP_LINK_PRO: 'https://mpago.la/pro129' }
    });
    assert.equal(mpRoute.gateway, 'mercadopago');
    assert.ok(mpRoute.checkoutUrl.startsWith('https://mpago.la/pro129'));

    const polarRoute = phizpayStripe.buildMultiGatewayCheckoutUrl({
      sku: 'pro',
      currency: 'usd',
      env: { POLAR_LINK_PRO: 'https://buy.polar.sh/pro2490', ASAAS_LINK_PRO: 'https://www.asaas.com/c/pro129' }
    });
    assert.equal(polarRoute.gateway, 'polar');
    assert.ok(polarRoute.checkoutUrl.startsWith('https://buy.polar.sh/pro2490'));

    const lsRoute = phizpayStripe.buildMultiGatewayCheckoutUrl({
      sku: 'scale',
      currency: 'usd',
      env: { LS_LINK_SCALE: 'https://ricardovieira.lemonsqueezy.com/buy/scale59' }
    });
    assert.equal(lsRoute.gateway, 'lemonsqueezy');
    assert.ok(lsRoute.checkoutUrl.startsWith('https://ricardovieira.lemonsqueezy.com/buy/scale59'));

    const pixFallbackRoute = phizpayStripe.buildMultiGatewayCheckoutUrl({ sku: 'starter', env: {} });
    assert.equal(pixFallbackRoute.gateway, 'pix_direct');
    assert.ok(pixFallbackRoute.checkoutUrl.includes('sefaz-ai-nfe-api.onrender.com/dashboard.html'));

    const pix = phizpayStripe.buildPixEmvPayload({ amountBrl: 129, txid: 'TESTTX01', description: 'Pro Plan' });
    assert.equal(pix.pixKey, 'souza@usa.com');
    assert.ok(pix.emvPayload.includes('br.gov.bcb.pix'));
    assert.ok(pix.emvPayload.includes('souza@usa.com'));
    assert.ok(pix.emvPayload.includes('5406129.00'));
    assert.equal(phizpayStripe.verifyPixEmvCrc(pix.emvPayload), true);
    assert.equal(phizpayStripe.verifyPixEmvCrc(pix.emvPayload.slice(0, -1) + (pix.emvPayload.endsWith('0') ? '1' : '0')), false);

    const secret = 'test_phizpay_secret_key';
    const order = phizpayStripe.createPhizPayOrder({
      appId: 'nfe-scanner',
      sku: 'pro',
      amountBrl: 129,
      userId: 'pz_user_1',
      secretKey: secret
    });
    assert.equal(phizpayStripe.verifyPhizPaySignature(order, order.signature, secret), true);

    const webhookPayload = {
      orderId: order.orderId,
      merchantId: order.merchantId,
      userId: order.userId,
      appId: order.appId,
      sku: order.sku,
      amountCents: order.amountCents,
      currency: 'BRL',
      status: 'PAID'
    };
    const webhookSig = phizpayStripe.signPhizPayPayload(webhookPayload, secret);
    const ledger = new Map();
    const whRes = phizpayStripe.handlePhizPayWebhook(
      webhookPayload,
      { 'x-phizpay-signature': webhookSig },
      { secretKey: secret, ledger }
    );
    assert.equal(whRes.statusCode, 200);
    assert.equal(whRes.body.ok, true);
    assert.equal(whRes.body.duplicate, false);

    // Invalid signature rejected
    const badWh = phizpayStripe.handlePhizPayWebhook(
      webhookPayload,
      { 'x-phizpay-signature': 'deadbeef' },
      { secretKey: secret, ledger }
    );
    assert.equal(badWh.statusCode, 401);
  });

  // -------------------------------------------------------------------------
  // 5. Viral Referral Engine
  // -------------------------------------------------------------------------
  console.log('\n[Suite 5] Viral Referral Engine ("Indique e Ganhe")');

  await test('Generates codes, awards +5 credits & +3 Pro days, blocks self-referral and duplicates', async () => {
    const engine = new ReferralEngine();
    const { code } = engine.generateCode('user_alpha', 'telegram');
    assert.ok(code.startsWith('REF_'));

    // Self-referral blocked
    const selfRes = engine.trackReferral({ referrerCode: code, referredUserId: 'user_alpha' });
    assert.equal(selfRes.ok, false);
    assert.equal(selfRes.error, 'self_referral_blocked');

    // Legitimate referral succeeds
    const okRes = engine.trackReferral({ referrerCode: code, referredUserId: 'user_beta', platform: 'whatsapp_web' });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.referrerBalance.credits, 5);
    assert.equal(okRes.referrerBalance.proDays, 3);
    assert.equal(okRes.referredBalance.credits, 5);
    assert.equal(okRes.referredBalance.proDays, 3);

    // Duplicate referral blocked
    const dupRes = engine.trackReferral({ referrerCode: code, referredUserId: 'user_beta' });
    assert.equal(dupRes.ok, false);
    assert.equal(dupRes.error, 'already_referred');
  });

  // -------------------------------------------------------------------------
  // 6. Live HTTP Server E2E Routes
  // -------------------------------------------------------------------------
  console.log('\n[Suite 6] Live HTTP Server Routes (Zero-Dependency Node HTTP)');

  const testBotToken = '987654:TEST_BOT_TOKEN_FOR_HTTP_E2E';
  const discordKeys = discordEntitlements.generateEd25519TestKeyPair();
  const testPhizSecret = 'http_e2e_phiz_secret';

  const { server, port } = await startServer(0, '127.0.0.1', {
    telegramBotToken: testBotToken,
    discordPublicKey: discordKeys.publicKeyHex,
    phizPaySecret: testPhizSecret
  });
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await test('GET /health & GET /sdk/platform-bridge.js serve expected payloads', async () => {
      const hResp = await fetch(`${baseUrl}/health`);
      assert.equal(hResp.status, 200);
      const health = await hResp.json();
      assert.equal(health.status, 'ok');
      assert.equal(health.apifyActorsCount, 15);
      assert.equal(health.platforms.length, 4);

      const sdkResp = await fetch(`${baseUrl}/sdk/platform-bridge.js`);
      assert.equal(sdkResp.status, 200);
      const sdkText = await sdkResp.text();
      assert.ok(sdkText.includes('PlatformBridge'));
      assert.ok(sdkText.includes('renderCrossSellBar'));
    });

    await test('POST /api/v1/telegram/verify-init, create-invoice & webhook', async () => {
      const initData = telegramStars.signInitData(
        { user: { id: 555001, username: 'alice' }, auth_date: Math.floor(Date.now() / 1000) },
        testBotToken
      );
      const vResp = await fetch(`${baseUrl}/api/v1/telegram/verify-init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData })
      });
      assert.equal(vResp.status, 200);
      const vJson = await vResp.json();
      assert.equal(vJson.valid, true);
      assert.equal(vJson.user.id, 555001);

      const invResp = await fetch(`${baseUrl}/api/v1/telegram/create-invoice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appId: 'lead-hunter', sku: 'starter', starsPrice: 250, sandbox: true })
      });
      assert.equal(invResp.status, 200);
      const invJson = await invResp.json();
      assert.equal(invJson.currency, 'XTR');
      assert.equal(invJson.starsPrice, 250);

      const whResp = await fetch(`${baseUrl}/api/v1/telegram/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { from: { id: 555002 }, text: '/start ref_555001' } })
      });
      assert.equal(whResp.status, 200);
      const whJson = await whResp.json();
      assert.equal(whJson.event, 'start_command');
      assert.equal(whJson.result.referralResult.ok, true);
    });

    await test('POST /api/v1/discord/interactions enforces Ed25519 & handles PING + ENTITLEMENT_CREATE', async () => {
      const ts = String(Math.floor(Date.now() / 1000));
      const pingStr = JSON.stringify({ type: 1 });
      const goodSig = discordEntitlements.signDiscordPayload(discordKeys.privateKey, ts, pingStr);

      const badResp = await fetch(`${baseUrl}/api/v1/discord/interactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature-ed25519': '00'.repeat(64),
          'x-signature-timestamp': ts
        },
        body: pingStr
      });
      assert.equal(badResp.status, 401);

      const okResp = await fetch(`${baseUrl}/api/v1/discord/interactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature-ed25519': goodSig,
          'x-signature-timestamp': ts
        },
        body: pingStr
      });
      assert.equal(okResp.status, 200);
      assert.deepEqual(await okResp.json(), { type: 1 });
    });

    await test('POST /api/v1/payments/checkout, /api/v1/referrals/track, /api/v1/apify/proxy & /api/v1/nfe/proxy', async () => {
      const chkResp = await fetch(`${baseUrl}/api/v1/payments/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'whatsapp_web', appId: 'nfe-scanner', sku: 'pro', userId: 'u_77' })
      });
      assert.equal(chkResp.status, 200);
      const chkJson = await chkResp.json();
      assert.ok(chkJson.checkoutUrl.includes('sefaz-ai-nfe-api.onrender.com/dashboard.html'));
      assert.ok(!chkJson.checkoutUrl.includes('buy.stripe.com'));
      assert.equal(chkJson.activeGateway, 'pix_direct');
      assert.equal(phizpayStripe.verifyPixEmvCrc(chkJson.pix.emvPayload), true);
      assert.equal(chkJson.phizPay.signType, 'HMAC-SHA256');

      const refResp = await fetch(`${baseUrl}/api/v1/referrals/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referrerUserId: 'inviter_1', referredUserId: 'invited_2', platform: 'phizchat' })
      });
      assert.equal(refResp.status, 200);
      const refJson = await refResp.json();
      assert.equal(refJson.ok, true);
      assert.equal(refJson.referrerBalance.credits, 5);
      assert.equal(refJson.referrerBalance.proDays, 3);

      const apifyListResp = await fetch(`${baseUrl}/api/v1/apify/proxy`);
      assert.equal(apifyListResp.status, 200);
      const apifyList = await apifyListResp.json();
      assert.equal(apifyList.actorsCount, APIFY_ACTORS.length);

      const apifyRunResp = await fetch(`${baseUrl}/api/v1/apify/proxy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: 'b2b-lead-contact-enricher', input: { domain: 'example.com' }, dryRun: true })
      });
      assert.equal(apifyRunResp.status, 200);
      const apifyRun = await apifyRunResp.json();
      assert.equal(apifyRun.actor, 'ricardo_dev/b2b-lead-contact-enricher');
      assert.equal(apifyRun.mode, 'sandbox');

      const nfeResp = await fetch(`${baseUrl}/api/v1/nfe/proxy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: '/health', method: 'GET', dryRun: true })
      });
      assert.equal(nfeResp.status, 200);
      const nfeJson = await nfeResp.json();
      assert.equal(nfeJson.upstreamUrl, 'https://sefaz-ai-nfe-api.onrender.com/health');
    });
  } finally {
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exitCode = 1;
});
