'use strict';

/**
 * Viral "Indique e Ganhe" Referral Engine
 * - Generates referral codes compatible with Telegram `/start ref_<userId>` & Web `?ref=<code>`
 * - Tracks referred users and automatically grants +5 free credits & +3 Pro days
 * - Anti-self-referral guard & duplicate-referral protection
 */

const crypto = require('node:crypto');

const DEFAULT_REWARD_CREDITS = 5;
const DEFAULT_REWARD_PRO_DAYS = 3;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

class ReferralEngine {
  constructor(options = {}) {
    this.rewardCredits = options.rewardCredits !== undefined ? options.rewardCredits : DEFAULT_REWARD_CREDITS;
    this.rewardProDays = options.rewardProDays !== undefined ? options.rewardProDays : DEFAULT_REWARD_PRO_DAYS;
    this.codeToUser = new Map(); // normalized code -> userId
    this.userToCode = new Map(); // userId -> short code
    this.accounts = new Map(); // userId -> account state
    this.referredBy = new Map(); // referredUserId -> referral record
  }

  _normalizeId(id) {
    return String(id == null ? '' : id).trim();
  }

  _ensureAccount(userId) {
    const uid = this._normalizeId(userId);
    if (!uid) throw new Error('userId is required');
    if (!this.accounts.has(uid)) {
      this.accounts.set(uid, {
        userId: uid,
        credits: 0,
        proDays: 0,
        proExpiresAt: null,
        referralsCount: 0,
        referredUsers: [],
        createdAt: new Date().toISOString()
      });
    }
    return this.accounts.get(uid);
  }

  generateCode(userId, platform = 'universal') {
    const uid = this._normalizeId(userId);
    if (!uid) throw new Error('userId is required');
    this._ensureAccount(uid);

    if (!this.userToCode.has(uid)) {
      const digest = crypto.createHash('sha256').update(`superapp:${uid}`).digest('hex').slice(0, 8).toUpperCase();
      const shortCode = `REF_${digest}`;
      this.userToCode.set(uid, shortCode);
      this.codeToUser.set(shortCode.toLowerCase(), uid);
      this.codeToUser.set(`ref_${uid}`.toLowerCase(), uid);
    }

    const code = this.userToCode.get(uid);
    return {
      userId: uid,
      platform,
      code,
      telegramStartParam: `ref_${uid}`,
      shareQuery: `?ref=${encodeURIComponent(code)}`
    };
  }

  resolveReferrer(referrerCode, referrerUserId) {
    if (referrerCode) {
      const norm = String(referrerCode).trim().toLowerCase();
      if (this.codeToUser.has(norm)) {
        return this.codeToUser.get(norm);
      }
      const match = /^ref_([a-z0-9_-]+)$/i.exec(String(referrerCode).trim());
      if (match) {
        return match[1];
      }
    }
    if (referrerUserId) {
      return this._normalizeId(referrerUserId);
    }
    return '';
  }

  _grantProDays(account, days) {
    const now = Date.now();
    const baseMs = account.proExpiresAt ? Math.max(now, Date.parse(account.proExpiresAt)) : now;
    account.proDays += days;
    account.proExpiresAt = new Date(baseMs + days * MS_PER_DAY).toISOString();
  }

  trackReferral({ referrerCode, referrerUserId, referredUserId, platform = 'whatsapp_web', appId = 'superapp' } = {}) {
    const referredId = this._normalizeId(referredUserId);
    if (!referredId) {
      return { ok: false, error: 'missing_referred_user_id' };
    }

    const resolvedReferrerId = this.resolveReferrer(referrerCode, referrerUserId);
    if (!resolvedReferrerId) {
      return { ok: false, error: 'invalid_referrer_code' };
    }

    // Anti-self-referral guard
    if (resolvedReferrerId.toLowerCase() === referredId.toLowerCase()) {
      return {
        ok: false,
        error: 'self_referral_blocked',
        message: 'Auto-indicação não é permitida.'
      };
    }

    // Duplicate referral guard
    if (this.referredBy.has(referredId.toLowerCase())) {
      return {
        ok: false,
        error: 'already_referred',
        existing: this.referredBy.get(referredId.toLowerCase())
      };
    }

    const referrerAccount = this._ensureAccount(resolvedReferrerId);
    const referredAccount = this._ensureAccount(referredId);

    // Ensure referrer has a registered code
    if (!this.userToCode.has(resolvedReferrerId)) {
      this.generateCode(resolvedReferrerId, platform);
    }

    // Grant +5 free credits & +3 Pro days to referrer
    referrerAccount.credits += this.rewardCredits;
    this._grantProDays(referrerAccount, this.rewardProDays);
    referrerAccount.referralsCount += 1;
    referrerAccount.referredUsers.push({
      userId: referredId,
      platform,
      appId,
      at: new Date().toISOString()
    });

    // Also grant welcome +5 free credits & +3 Pro days to the newly referred user
    referredAccount.credits += this.rewardCredits;
    this._grantProDays(referredAccount, this.rewardProDays);

    const record = {
      referrerId: resolvedReferrerId,
      referredUserId: referredId,
      referrerCode: this.userToCode.get(resolvedReferrerId),
      platform,
      appId,
      rewards: {
        creditsGranted: this.rewardCredits,
        proDaysGranted: this.rewardProDays
      },
      trackedAt: new Date().toISOString()
    };

    this.referredBy.set(referredId.toLowerCase(), record);

    return {
      ok: true,
      record,
      referrerBalance: {
        userId: referrerAccount.userId,
        credits: referrerAccount.credits,
        proDays: referrerAccount.proDays,
        proExpiresAt: referrerAccount.proExpiresAt,
        referralsCount: referrerAccount.referralsCount
      },
      referredBalance: {
        userId: referredAccount.userId,
        credits: referredAccount.credits,
        proDays: referredAccount.proDays,
        proExpiresAt: referredAccount.proExpiresAt
      }
    };
  }

  getStats(userId) {
    const uid = this._normalizeId(userId);
    if (!uid) return null;
    const codeInfo = this.generateCode(uid);
    const acc = this._ensureAccount(uid);
    return {
      ...codeInfo,
      credits: acc.credits,
      proDays: acc.proDays,
      proExpiresAt: acc.proExpiresAt,
      referralsCount: acc.referralsCount,
      referredUsers: acc.referredUsers.slice(),
      wasReferred: this.referredBy.has(uid.toLowerCase())
    };
  }

  getLeaderboard(limit = 10) {
    return Array.from(this.accounts.values())
      .filter((a) => a.referralsCount > 0)
      .sort((a, b) => b.referralsCount - a.referralsCount || b.credits - a.credits)
      .slice(0, limit)
      .map((a) => ({
        userId: a.userId,
        referralsCount: a.referralsCount,
        credits: a.credits,
        proDays: a.proDays
      }));
  }
}

const defaultReferralEngine = new ReferralEngine();

module.exports = {
  DEFAULT_REWARD_CREDITS,
  DEFAULT_REWARD_PRO_DAYS,
  ReferralEngine,
  defaultReferralEngine
};
