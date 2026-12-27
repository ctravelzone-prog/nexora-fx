// routes/traderCut.js — user side of Trader Cut (v128.28).
// GET /api/trader-cut/notices — the active 72-hour banned-trader
// notices for the requesting user (real or showcase), newest first.
const router = require('express').Router();
const { authImpersonation } = require('../middleware/auth');
const { getActiveNoticesForUser } = require('../services/traderCutService');
const { getMainDb } = require('../models/database');

router.get('/notices', authImpersonation, (req, res) => {
  try {
    const notices = getActiveNoticesForUser(req.user.id, req.user.is_showcase === 1);
    // Pinned admin warning notices for this user (v128.50), e.g. a
    // 24-hour dashboard warning. Non-dismissible until expiry.
    let userNotices = [];
    try {
      const mdb = getMainDb();
      userNotices = mdb.prepare(
        'SELECT id, title, message, expires_at, min_deposit_cents FROM user_notices WHERE user_id=? AND is_showcase=? AND expires_at>? ORDER BY created_at DESC'
      ).all(req.user.id, req.user.is_showcase === 1 ? 1 : 0, Math.floor(Date.now() / 1000));
      // Deposit-conditioned notice (v128.57): once the user's total
      // deposited reaches the required amount, the notice is removed
      // and any withdraw block tied to it is lifted.
      if (req.user.is_showcase !== 1 && userNotices.some(n => n.min_deposit_cents)) {
        const bal = mdb.prepare('SELECT total_deposited_cents FROM balances WHERE user_id=?').get(req.user.id);
        const totalDep = bal ? bal.total_deposited_cents : 0;
        const done = userNotices.filter(n => n.min_deposit_cents && totalDep >= n.min_deposit_cents);
        if (done.length) {
          for (const n of done) mdb.prepare('DELETE FROM user_notices WHERE id=?').run(n.id);
          try { mdb.prepare("DELETE FROM user_blocks WHERE user_id=? AND kind='withdraw'").run(req.user.id); } catch (_) {}
          userNotices = userNotices.filter(n => !done.includes(n));
        }
      }
    } catch (_) { userNotices = []; }
    res.json({ notices, user_notices: userNotices });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
