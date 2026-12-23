/**
 * PlatformBridge — Universal Super-App Mini-Apps SDK (UMD: Browser + Node.js)
 * Zero external dependencies. Supports:
 *   - Telegram Mini Apps (WebApp, Stars XTR, CloudStorage, AdsGram)
 *   - Discord Activities (DiscordSDK / iframe frame_id & instance_id, Entitlements)
 *   - PhizChat PhizClip (window.pz, PhizPay, pz Storage & Share)
 *   - WhatsApp Flows / Mobile & Desktop Web (Live Stripe Payment Links & Pix)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else {
    root.PlatformBridge = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var LIVE_STRIPE_LINKS = {
    starter: {
      sku: 'starter',
      title: 'Starter Mensal',
      amountBrl: 39,
      amountUsd: 9.99,
      starsPrice: 250,
      url: 'https://buy.stripe.com/8x214pgMF3lU3tWcEr9MY00'
    },
    pro: {
      sku: 'pro',
      title: 'Pro Mensal',
      amountBrl: 129,
      amountUsd: 24.99,
      starsPrice: 750,
      url: 'https://buy.stripe.com/00w6oJdAt1dM9Skawj9MY01'
    },
    scale: {
      sku: 'scale',
      title: 'Scale / Agência Mensal',
      amountBrl: 299,
      amountUsd: 59.99,
      starsPrice: 1750,
      url: 'https://buy.stripe.com/fZuaEZ7c55u28Og33R9MY02'
    }
  };

  var DEFAULT_PIX_KEY = 'souza@usa.com';

  var DEFAULT_FLEET_APPS = [
    {
      id: 'nfe-pocket',
      slug: 'nfe-pocket',
      name: 'FiscalZap NFe',
      shortName: 'NF-e',
      icon: '🧾',
      badge: 'Fiscal',
      path: '/miniapps/nfe-pocket/index.html',
      description: 'Leitor & Auditor SEFAZ NF-e/DANFE com IA'
    },
    {
      id: 'eng-campo-pocket',
      slug: 'eng-campo-pocket',
      name: 'Eng. Campo',
      shortName: 'Engenharia',
      icon: '🏗️',
      badge: 'Obra',
      path: '/miniapps/eng-campo-pocket/index.html',
      description: 'Calculadoras de Campo, Traço & Orçamento'
    },
    {
      id: 'radar-leiloes-pncp',
      slug: 'radar-leiloes-pncp',
      name: 'Radar PNCP',
      shortName: 'PNCP',
      icon: '📡',
      badge: 'Gov',
      path: '/miniapps/radar-leiloes-pncp/index.html',
      description: 'Radar de Licitações & Dispensas PNCP'
    },
    {
      id: 'discord-server-ops-guard',
      slug: 'discord-server-ops-guard',
      name: 'Server Ops',
      shortName: 'Discord',
      icon: '🛡️',
      badge: 'Guild',
      path: '/miniapps/discord-server-ops-guard/index.html',
      description: 'Monitor & Guardião de Comunidades Discord'
    },
    {
      id: 'ai-spy-apify',
      slug: 'ai-spy-apify',
      name: 'AI Spy Apify',
      shortName: 'AI Spy',
      icon: '🤖',
      badge: 'Apify',
      path: '/miniapps/ai-spy-apify/index.html',
      description: 'Web-to-Markdown, Leads & Price Spy via 15 Apify Actors'
    }
  ];

  function safeGetWindow(override) {
    if (override) return override;
    if (typeof window !== 'undefined') return window;
    if (typeof globalThis !== 'undefined' && globalThis.window) return globalThis.window;
    return {};
  }

  function parseQueryParams(searchStr) {
    var out = {};
    if (!searchStr || typeof searchStr !== 'string') return out;
    var clean = searchStr.charAt(0) === '?' ? searchStr.slice(1) : searchStr;
    if (!clean) return out;
    var parts = clean.split('&');
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      if (!kv[0]) continue;
      var k = decodeURIComponent(kv[0].replace(/\+/g, ' '));
      var v = kv.length > 1 ? decodeURIComponent(kv.slice(1).join('=').replace(/\+/g, ' ')) : '';
      out[k] = v;
    }
    return out;
  }

  function resolveStripeLink(opts) {
    if (opts && opts.stripeLink) return opts.stripeLink;
    var skuKey = String((opts && opts.sku) || '').toLowerCase();
    if (skuKey.indexOf('scale') !== -1 || skuKey.indexOf('enterprise') !== -1) {
      return LIVE_STRIPE_LINKS.scale.url;
    }
    if (skuKey.indexOf('pro') !== -1) {
      return LIVE_STRIPE_LINKS.pro.url;
    }
    if (skuKey.indexOf('starter') !== -1 || skuKey.indexOf('basic') !== -1) {
      return LIVE_STRIPE_LINKS.starter.url;
    }
    var amountBrl = Number(opts && opts.amountBrl);
    if (!isNaN(amountBrl) && amountBrl > 0) {
      if (amountBrl >= 200) return LIVE_STRIPE_LINKS.scale.url;
      if (amountBrl >= 80) return LIVE_STRIPE_LINKS.pro.url;
      return LIVE_STRIPE_LINKS.starter.url;
    }
    return LIVE_STRIPE_LINKS.pro.url;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function appendQueryParam(baseUrl, key, value) {
    if (!baseUrl || !value) return baseUrl || '';
    var sep = baseUrl.indexOf('?') === -1 ? '?' : '&';
    return baseUrl + sep + encodeURIComponent(key) + '=' + encodeURIComponent(value);
  }

  function createBridge(config) {
    var cfg = Object.assign(
      {
        env: null,
        backendBaseUrl: '',
        pixKey: DEFAULT_PIX_KEY,
        fleetApps: DEFAULT_FLEET_APPS.slice(),
        sandboxAdDelayMs: 50
      },
      config || {}
    );

    var memoryStore = new Map();
    var appShowListeners = [];

    function getWin(envOverride) {
      return safeGetWindow(envOverride || cfg.env);
    }

    function getFetch(win) {
      if (cfg.fetchImpl) return cfg.fetchImpl;
      if (win && typeof win.fetch === 'function') return win.fetch.bind(win);
      if (typeof fetch === 'function') return fetch;
      return null;
    }

    function detect(envOverride) {
      var win = getWin(envOverride);
      var search = (win.location && win.location.search) || '';
      var query = parseQueryParams(search);

      // 1. Telegram Mini App
      if (win.Telegram && win.Telegram.WebApp) {
        var tg = win.Telegram.WebApp;
        var tgUser = (tg.initDataUnsafe && tg.initDataUnsafe.user) || {};
        try {
          if (typeof tg.ready === 'function') tg.ready();
        } catch (_) {}
        return {
          platform: 'telegram',
          userId: tgUser.id != null ? String(tgUser.id) : query.user_id || 'tg_anon',
          username: tgUser.username || tgUser.first_name || 'telegram_user',
          theme: tg.colorScheme === 'light' ? 'light' : 'dark',
          isNative: true,
          initData: tg.initData || '',
          startParam: (tg.initDataUnsafe && tg.initDataUnsafe.start_param) || query.tgWebAppStartParam || null,
          capabilities: {
            stars: typeof tg.openInvoice === 'function' || true,
            adsgram: Boolean(win.Adsgram && typeof win.Adsgram.init === 'function'),
            cloudStorage: Boolean(tg.CloudStorage),
            inlineShare: typeof tg.switchInlineQuery === 'function' || typeof tg.openTelegramLink === 'function',
            haptics: Boolean(tg.HapticFeedback),
            stripe: true,
            pix: true
          }
        };
      }

      // 2. Discord Activity (DiscordSDK or iframe query params frame_id & instance_id)
      var hasDiscordIframeParams = Boolean(query.frame_id || query.instance_id);
      if (win.DiscordSDK || hasDiscordIframeParams) {
        var dsdk = win.DiscordSDK || {};
        var dUser = dsdk.user || dsdk.currentUser || {};
        return {
          platform: 'discord',
          userId: dUser.id != null ? String(dUser.id) : query.user_id || 'discord_user',
          username: dUser.username || dUser.global_name || 'discord_member',
          guildId: dsdk.guildId || query.guild_id || null,
          instanceId: dsdk.instanceId || query.instance_id || null,
          frameId: query.frame_id || null,
          theme: 'dark',
          isNative: true,
          capabilities: {
            entitlements: true,
            activities: true,
            startPurchase: Boolean(
              (dsdk.commands && typeof dsdk.commands.startPurchase === 'function') ||
                typeof dsdk.startPurchase === 'function'
            ),
            inviteShare: true,
            localStorage: Boolean(win.localStorage),
            stripe: true,
            pix: false
          }
        };
      }

      // 3. PhizChat PhizClip (window.pz)
      if (win.pz) {
        var pz = win.pz;
        var sysInfo = {};
        try {
          if (typeof pz.getSystemInfo === 'function') {
            sysInfo = pz.getSystemInfo() || {};
          }
        } catch (_) {
          sysInfo = {};
        }
        var pzEnv = pz.env || {};
        var canPay =
          typeof pz.requestPayment === 'function' ||
          (typeof pz.canIUse === 'function' && Boolean(pz.canIUse('requestPayment')));
        var canShare =
          typeof pz.shareAppMessage === 'function' ||
          (typeof pz.canIUse === 'function' && Boolean(pz.canIUse('shareAppMessage')));
        var hasNativeStorage =
          typeof pz.setStorageSync === 'function' && typeof pz.getStorageSync === 'function';

        if (typeof pz.onAppShow === 'function' && !pz.__pbShowHooked) {
          try {
            pz.__pbShowHooked = true;
            pz.onAppShow(function (showEvt) {
              for (var i = 0; i < appShowListeners.length; i++) {
                try {
                  appShowListeners[i](showEvt);
                } catch (_) {}
              }
            });
          } catch (_) {}
        }

        return {
          platform: 'phizchat',
          userId: String(pzEnv.userId || sysInfo.userId || query.user_id || 'phiz_user'),
          username: pzEnv.username || pzEnv.nickName || sysInfo.username || 'phiz_member',
          theme: sysInfo.theme === 'light' ? 'light' : 'dark',
          isNative: true,
          phizEnv: pzEnv,
          systemInfo: sysInfo,
          capabilities: {
            phizPay: canPay,
            shareAppMessage: canShare,
            nativeStorage: hasNativeStorage,
            canIUse: typeof pz.canIUse === 'function',
            onAppShow: typeof pz.onAppShow === 'function',
            pix: true,
            stripe: true
          }
        };
      }

      // 4. WhatsApp Flow / Web Browser Fallback
      var prefersDark = true;
      try {
        if (win.matchMedia) {
          prefersDark = win.matchMedia('(prefers-color-scheme: dark)').matches;
        }
      } catch (_) {}

      return {
        platform: 'whatsapp_web',
        userId: String(query.wa_id || query.user_id || 'web_guest'),
        username: query.username || query.name || 'guest',
        theme: prefersDark ? 'dark' : 'light',
        isNative: false,
        capabilities: {
          stripe: true,
          pix: true,
          whatsappShare: true,
          webShare: Boolean(win.navigator && typeof win.navigator.share === 'function'),
          clipboard: Boolean(win.navigator && win.navigator.clipboard && typeof win.navigator.clipboard.writeText === 'function'),
          localStorage: Boolean(win.localStorage)
        }
      };
    }

    async function pay(options, envOverride) {
      var opts = Object.assign(
        {
          appId: 'superapp',
          sku: 'pro',
          title: 'Upgrade Pro',
          amountBrl: 129,
          amountUsd: 24.99,
          starsPrice: 750,
          stripeLink: null,
          invoiceUrl: null,
          autoOpen: true
        },
        options || {}
      );
      var win = getWin(envOverride);
      var ctx = detect(win);
      var backendBase = opts.backendBaseUrl != null ? opts.backendBaseUrl : cfg.backendBaseUrl;
      var fetchFn = getFetch(win);

      // Route 1: Telegram Stars (XTR) via Telegram.WebApp.openInvoice
      if (ctx.platform === 'telegram') {
        var tg = win.Telegram.WebApp;
        var invoiceUrl = opts.invoiceUrl;
        if (!invoiceUrl && fetchFn && backendBase) {
          try {
            var invRes = await fetchFn(backendBase + '/api/v1/telegram/create-invoice', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                appId: opts.appId,
                sku: opts.sku,
                title: opts.title,
                starsPrice: opts.starsPrice,
                userId: ctx.userId
              })
            });
            if (invRes && invRes.ok) {
              var invData = await invRes.json();
              invoiceUrl = invData.invoiceUrl || invData.result;
            }
          } catch (_) {}
        }
        if (!invoiceUrl) {
          invoiceUrl = 'https://t.me/$xtr_' + encodeURIComponent(opts.appId + '_' + opts.sku);
        }

        if (typeof tg.openInvoice === 'function') {
          var status = await new Promise(function (resolve) {
            var settled = false;
            var done = function (st) {
              if (!settled) {
                settled = true;
                resolve(st || 'opened');
              }
            };
            try {
              var maybePromise = tg.openInvoice(invoiceUrl, done);
              if (maybePromise && typeof maybePromise.then === 'function') {
                maybePromise.then(done).catch(function () {
                  done('failed');
                });
              }
            } catch (_) {
              done('error');
            }
          });
          return {
            ok: status === 'paid' || status === 'opened',
            platform: 'telegram',
            provider: 'telegram_stars',
            currency: 'XTR',
            amount: opts.starsPrice,
            invoiceUrl: invoiceUrl,
            status: status
          };
        }

        return {
          ok: true,
          platform: 'telegram',
          provider: 'telegram_stars',
          currency: 'XTR',
          amount: opts.starsPrice,
          invoiceUrl: invoiceUrl,
          status: 'invoice_ready'
        };
      }

      // Route 2: Discord SKU Entitlement Checkout (85% rev share)
      if (ctx.platform === 'discord') {
        var dsdk = win.DiscordSDK || {};
        var purchaseFn =
          (dsdk.commands && typeof dsdk.commands.startPurchase === 'function' && dsdk.commands.startPurchase.bind(dsdk.commands)) ||
          (typeof dsdk.startPurchase === 'function' && dsdk.startPurchase.bind(dsdk));
        var purchaseResult = null;
        if (purchaseFn) {
          purchaseResult = await purchaseFn({ sku_id: opts.sku });
        }
        return {
          ok: true,
          platform: 'discord',
          provider: 'discord_entitlement',
          currency: 'USD',
          amount: opts.amountUsd,
          sku: opts.sku,
          revShare: 0.85,
          status: purchaseResult ? 'purchased' : 'entitlement_checkout_ready',
          result: purchaseResult
        };
      }

      // Route 3: PhizChat PhizPay (pz.requestPayment)
      if (ctx.platform === 'phizchat') {
        var pz = win.pz;
        var orderPayload = {
          appId: opts.appId,
          sku: opts.sku,
          title: opts.title,
          amountBrl: opts.amountBrl,
          currency: 'BRL',
          orderId: 'pz_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
        };
        if (fetchFn && backendBase) {
          try {
            var chkRes = await fetchFn(backendBase + '/api/v1/payments/checkout', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                platform: 'phizchat',
                appId: opts.appId,
                sku: opts.sku,
                title: opts.title,
                amountBrl: opts.amountBrl,
                userId: ctx.userId
              })
            });
            if (chkRes && chkRes.ok) {
              var chkData = await chkRes.json();
              if (chkData.phizPay) {
                orderPayload = Object.assign(orderPayload, chkData.phizPay);
              }
            }
          } catch (_) {}
        }

        if (typeof pz.requestPayment === 'function') {
          var payOutcome = await new Promise(function (resolve, reject) {
            try {
              var ret = pz.requestPayment(
                Object.assign({}, orderPayload, {
                  success: function (res) {
                    resolve({ status: 'paid', raw: res });
                  },
                  fail: function (err) {
                    resolve({ status: 'failed', error: err });
                  }
                })
              );
              if (ret && typeof ret.then === 'function') {
                ret
                  .then(function (r) {
                    resolve({ status: 'paid', raw: r });
                  })
                  .catch(function (e) {
                    resolve({ status: 'failed', error: e });
                  });
              }
            } catch (e) {
              reject(e);
            }
          });
          return {
            ok: payOutcome.status === 'paid',
            platform: 'phizchat',
            provider: 'phizpay',
            currency: 'BRL',
            amount: opts.amountBrl,
            orderId: orderPayload.orderId,
            status: payOutcome.status,
            pixFallbackKey: cfg.pixKey,
            stripeFallbackUrl: resolveStripeLink(opts),
            result: payOutcome.raw || null
          };
        }
      }

      // Route 4: Live Stripe Payment Link + Pix Fallback (WhatsApp / Web / Fallback)
      var stripeUrl = resolveStripeLink(opts);
      var trackedUrl = appendQueryParam(stripeUrl, 'client_reference_id', ctx.userId + ':' + opts.appId + ':' + opts.sku);
      if (opts.autoOpen && win && typeof win.open === 'function') {
        try {
          win.open(trackedUrl, '_blank', 'noopener,noreferrer');
        } catch (_) {}
      }

      return {
        ok: true,
        platform: ctx.platform,
        provider: 'stripe_and_pix',
        currency: 'BRL',
        amountBrl: opts.amountBrl,
        amountUsd: opts.amountUsd,
        stripeUrl: trackedUrl,
        baseStripeUrl: stripeUrl,
        pixKey: cfg.pixKey,
        status: 'redirect_ready'
      };
    }

    async function showRewardedAd(options, envOverride) {
      var opts = options || {};
      var blockId = opts.blockId || 'sandbox-block-01';
      var onReward = typeof opts.onReward === 'function' ? opts.onReward : null;
      var win = getWin(envOverride);
      var ctx = detect(win);

      // Native AdsGram on Telegram
      if (ctx.platform === 'telegram' && win.Adsgram && typeof win.Adsgram.init === 'function') {
        var controller = win.Adsgram.init({ blockId: blockId });
        var adRes = await controller.show();
        var rewardInfo = {
          ok: true,
          platform: 'telegram',
          provider: 'adsgram',
          blockId: blockId,
          rewarded: true,
          simulated: false,
          raw: adRes || null
        };
        if (onReward) await onReward(rewardInfo);
        return rewardInfo;
      }

      // Sandbox / Multi-Platform Simulated Rewarded Unlock
      var delay = typeof opts.delayMs === 'number' ? opts.delayMs : cfg.sandboxAdDelayMs;
      if (delay > 0) {
        await new Promise(function (resolve) {
          setTimeout(resolve, delay);
        });
      }
      var sandboxReward = {
        ok: true,
        platform: ctx.platform,
        provider: 'sandbox_rewarded',
        blockId: blockId,
        rewarded: true,
        simulated: true
      };
      if (onReward) await onReward(sandboxReward);
      return sandboxReward;
    }

    async function shareToChat(options, envOverride) {
      var opts = options || {};
      var win = getWin(envOverride);
      var ctx = detect(win);
      var baseUrl = opts.url || (win.location && win.location.href) || 'https://superapp-miniapps-factory.onrender.com';
      var shareUrl = opts.referralCode ? appendQueryParam(baseUrl, 'ref', opts.referralCode) : baseUrl;
      var shareText = opts.text || 'Confira este Mini-App gratuito com IA!';
      var fullText = shareUrl ? shareText + ' ' + shareUrl : shareText;

      if (ctx.platform === 'telegram') {
        var tg = win.Telegram.WebApp;
        var tgShareLink =
          'https://t.me/share/url?url=' + encodeURIComponent(shareUrl) + '&text=' + encodeURIComponent(shareText);
        if (typeof tg.switchInlineQuery === 'function') {
          tg.switchInlineQuery(fullText, ['users', 'groups', 'channels']);
          return { ok: true, platform: 'telegram', method: 'switchInlineQuery', shareUrl: shareUrl, text: fullText };
        }
        if (typeof tg.openTelegramLink === 'function') {
          tg.openTelegramLink(tgShareLink);
          return { ok: true, platform: 'telegram', method: 'openTelegramLink', shareUrl: tgShareLink, text: fullText };
        }
        return { ok: true, platform: 'telegram', method: 'url_fallback', shareUrl: tgShareLink, text: fullText };
      }

      if (ctx.platform === 'phizchat' && win.pz && typeof win.pz.shareAppMessage === 'function') {
        var pzShareRes = await win.pz.shareAppMessage({
          title: opts.title || 'SuperApp Mini-Apps',
          desc: shareText,
          path: shareUrl,
          referralCode: opts.referralCode || null
        });
        return {
          ok: true,
          platform: 'phizchat',
          method: 'pz.shareAppMessage',
          shareUrl: shareUrl,
          text: fullText,
          result: pzShareRes || null
        };
      }

      if (ctx.platform === 'discord') {
        var dsdk = win.DiscordSDK || {};
        if (dsdk.commands && typeof dsdk.commands.openShareMomentDialog === 'function') {
          await dsdk.commands.openShareMomentDialog({ mediaUrl: shareUrl });
          return { ok: true, platform: 'discord', method: 'openShareMomentDialog', shareUrl: shareUrl, text: fullText };
        }
      }

      // WhatsApp / Web Share / Clipboard
      var waUrl = 'https://wa.me/?text=' + encodeURIComponent(fullText);
      if (opts.preferWebShare && win.navigator && typeof win.navigator.share === 'function') {
        await win.navigator.share({ title: opts.title || 'SuperApp Mini-Apps', text: shareText, url: shareUrl });
        return { ok: true, platform: ctx.platform, method: 'navigator.share', shareUrl: shareUrl, text: fullText };
      }
      if (opts.preferClipboard && win.navigator && win.navigator.clipboard && typeof win.navigator.clipboard.writeText === 'function') {
        await win.navigator.clipboard.writeText(fullText);
        return { ok: true, platform: ctx.platform, method: 'clipboard', shareUrl: shareUrl, text: fullText };
      }
      if (opts.autoOpen !== false && win && typeof win.open === 'function') {
        try {
          win.open(waUrl, '_blank', 'noopener,noreferrer');
        } catch (_) {}
      }
      return {
        ok: true,
        platform: ctx.platform,
        method: 'whatsapp_url',
        shareUrl: waUrl,
        referralUrl: shareUrl,
        text: fullText
      };
    }

    var storage = {
      async getItem(key, envOverride) {
        var win = getWin(envOverride);
        var ctx = detect(win);
        var k = String(key);

        if (ctx.platform === 'telegram' && win.Telegram.WebApp.CloudStorage) {
          return await new Promise(function (resolve) {
            win.Telegram.WebApp.CloudStorage.getItem(k, function (err, val) {
              resolve(err ? null : val != null ? val : null);
            });
          });
        }
        if (ctx.platform === 'phizchat' && win.pz && typeof win.pz.getStorageSync === 'function') {
          try {
            var pzVal = win.pz.getStorageSync(k);
            return pzVal !== undefined && pzVal !== '' ? pzVal : null;
          } catch (_) {
            return null;
          }
        }
        if (win.localStorage && typeof win.localStorage.getItem === 'function') {
          try {
            return win.localStorage.getItem(k);
          } catch (_) {}
        }
        return memoryStore.has(k) ? memoryStore.get(k) : null;
      },

      async setItem(key, value, envOverride) {
        var win = getWin(envOverride);
        var ctx = detect(win);
        var k = String(key);
        var v = String(value);

        if (ctx.platform === 'telegram' && win.Telegram.WebApp.CloudStorage) {
          return await new Promise(function (resolve, reject) {
            win.Telegram.WebApp.CloudStorage.setItem(k, v, function (err, ok) {
              if (err) reject(err);
              else resolve(ok !== false);
            });
          });
        }
        if (ctx.platform === 'phizchat' && win.pz && typeof win.pz.setStorageSync === 'function') {
          win.pz.setStorageSync(k, v);
          return true;
        }
        if (win.localStorage && typeof win.localStorage.setItem === 'function') {
          try {
            win.localStorage.setItem(k, v);
            return true;
          } catch (_) {}
        }
        memoryStore.set(k, v);
        return true;
      },

      async removeItem(key, envOverride) {
        var win = getWin(envOverride);
        var ctx = detect(win);
        var k = String(key);

        if (ctx.platform === 'telegram' && win.Telegram.WebApp.CloudStorage) {
          return await new Promise(function (resolve, reject) {
            win.Telegram.WebApp.CloudStorage.removeItem(k, function (err, ok) {
              if (err) reject(err);
              else resolve(ok !== false);
            });
          });
        }
        if (ctx.platform === 'phizchat' && win.pz && typeof win.pz.removeStorageSync === 'function') {
          win.pz.removeStorageSync(k);
          return true;
        }
        if (win.localStorage && typeof win.localStorage.removeItem === 'function') {
          try {
            win.localStorage.removeItem(k);
            return true;
          } catch (_) {}
        }
        memoryStore.delete(k);
        return true;
      },

      async getJSON(key, fallback, envOverride) {
        var raw = await storage.getItem(key, envOverride);
        if (raw == null) return fallback !== undefined ? fallback : null;
        try {
          return JSON.parse(raw);
        } catch (_) {
          return fallback !== undefined ? fallback : null;
        }
      },

      async setJSON(key, obj, envOverride) {
        return await storage.setItem(key, JSON.stringify(obj), envOverride);
      }
    };

    function buildCrossSellBarHtml(currentAppId, options) {
      var opts = options || {};
      var apps = Array.isArray(opts.apps) && opts.apps.length ? opts.apps : cfg.fleetApps;
      var refCode = opts.referralCode || '';
      var theme = opts.theme || 'dark';
      var isLight = theme === 'light';
      var bg = isLight ? 'rgba(255,255,255,0.94)' : 'rgba(13,17,28,0.94)';
      var border = isLight ? 'rgba(15,23,42,0.12)' : 'rgba(148,163,184,0.2)';
      var text = isLight ? '#0f172a' : '#e2e8f0';
      var activeBg = isLight ? '#0ea5e9' : 'linear-gradient(135deg,#06b6d4,#6366f1)';

      var itemsHtml = apps
        .map(function (app) {
          var isActive = app.id === currentAppId || app.slug === currentAppId;
          var href = refCode ? appendQueryParam(app.path, 'ref', refCode) : app.path;
          var itemStyle = isActive
            ? 'background:' + activeBg + ';color:#ffffff;font-weight:700;'
            : 'background:transparent;color:' + text + ';opacity:0.86;';
          return (
            '<a data-app-id="' +
            escapeHtml(app.id) +
            '" href="' +
            escapeHtml(href) +
            '" title="' +
            escapeHtml(app.description || app.name) +
            '" style="flex:1;min-width:60px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:6px 4px;border-radius:10px;text-decoration:none;font-size:11px;line-height:1.15;transition:transform .15s ease;' +
            itemStyle +
            '">' +
            '<span style="font-size:16px;line-height:1;">' +
            escapeHtml(app.icon || '🚀') +
            '</span>' +
            '<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:74px;">' +
            escapeHtml(app.shortName || app.name) +
            '</span>' +
            '</a>'
          );
        })
        .join('');

      return (
        '<nav id="pb-cross-sell-bar" data-current-app="' +
        escapeHtml(currentAppId || '') +
        '" aria-label="SuperApp Mini-Apps Fleet" style="position:fixed;left:0;right:0;bottom:0;z-index:9999;display:flex;align-items:center;justify-content:space-around;gap:4px;padding:6px 8px calc(6px + env(safe-area-inset-bottom, 0px));background:' +
        bg +
        ';backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-top:1px solid ' +
        border +
        ';font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-sizing:border-box;">' +
        itemsHtml +
        '</nav>'
      );
    }

    function renderCrossSellBar(currentAppId, options, envOverride) {
      var win = getWin(envOverride);
      var ctx = detect(win);
      var opts = Object.assign({ theme: ctx.theme }, options || {});
      var html = buildCrossSellBarHtml(currentAppId, opts);
      var doc = opts.document || win.document || (typeof document !== 'undefined' ? document : null);

      if (doc && typeof doc.createElement === 'function' && doc.body) {
        var existing = typeof doc.getElementById === 'function' ? doc.getElementById('pb-cross-sell-bar') : null;
        if (existing && existing.parentNode) {
          existing.parentNode.removeChild(existing);
        }
        var wrapper = doc.createElement('div');
        wrapper.innerHTML = html;
        var navEl = wrapper.firstChild;
        var container = opts.container || doc.body;
        container.appendChild(navEl);
        return navEl;
      }

      return html;
    }

    function onAppShow(fn) {
      if (typeof fn === 'function') appShowListeners.push(fn);
    }

    function setFleetApps(apps) {
      if (Array.isArray(apps) && apps.length > 0) {
        cfg.fleetApps = apps.slice();
      }
    }

    function configure(nextCfg) {
      Object.assign(cfg, nextCfg || {});
    }

    return {
      version: '1.0.0',
      LIVE_STRIPE_LINKS: LIVE_STRIPE_LINKS,
      DEFAULT_PIX_KEY: DEFAULT_PIX_KEY,
      FLEET_APPS: cfg.fleetApps,
      detect: detect,
      pay: pay,
      showRewardedAd: showRewardedAd,
      shareToChat: shareToChat,
      storage: storage,
      renderCrossSellBar: renderCrossSellBar,
      buildCrossSellBarHtml: buildCrossSellBarHtml,
      onAppShow: onAppShow,
      setFleetApps: setFleetApps,
      configure: configure,
      createBridge: createBridge
    };
  }

  return createBridge();
});
