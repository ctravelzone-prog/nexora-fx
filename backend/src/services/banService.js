// services/banService.js — User Ban System (v128.27).
// A ban blocks the whole account: no dashboard, no deposit, no withdraw,
// no copy-trading, and the login is refused with the ban reason.
// Reasons (Siam, 29 Nov 2026): Suspicious Activities, Rules Break /
// Terms Violation, Fraud / Scam (Protarona). The internal admin note is
// NEVER shown to the user — it is for the audit record only.
const { getMainDb } = require('../models/database');

const BAN_REASONS = {
  suspicious: 'Suspicious Activities',
  rules: 'Rules Break / Terms Violation',
  fraud: 'Fraud / Scam (Protarona)',
};

const DEFAULT_APPEAL_TEXT = 'If you believe this is a mistake, please contact Nexora FX Support.';

// The active ban for one user, or null. Bans live in the request's DB
// (main for real users, showcase for showcase users).
function getActiveBan(db, userId) {
  return db.prepare('SELECT * FROM user_bans WHERE user_id=? AND is_active=1 ORDER BY banned_at DESC LIMIT 1').get(userId) || null;
}

// The support/appeal text shown on the banned screen. Configurable in
// Admin Panel > Site Settings; falls back to the default when unset.
function getBanAppealText() {
  try {
    const row = getMainDb().prepare("SELECT value FROM site_settings WHERE key='ban_appeal_text'").get();
    return row && row.value ? row.value : DEFAULT_APPEAL_TEXT;
  } catch (e) { return DEFAULT_APPEAL_TEXT; }
}

// The JSON payload a banned user receives (login refusal + API 403).
// Carries the reason label and appeal text, never the internal note.
function banPayload(ban) {
  return {
    banned: true,
    reason: ban.reason,
    reason_label: BAN_REASONS[ban.reason] || ban.reason,
    banned_at: ban.banned_at,
    appeal_text: getBanAppealText(),
  };
}

module.exports = { BAN_REASONS, DEFAULT_APPEAL_TEXT, getActiveBan, getBanAppealText, banPayload };
