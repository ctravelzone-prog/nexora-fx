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
      userNotices = getMainDb().prepare(
        'SELECT id, title, message, expires_at FROM user_notices WHERE user_id=? AND is_showcase=? AND expires_at>? ORDER BY created_at DESC'
      ).all(req.user.id, req.user.is_showcase === 1 ? 1 : 0, Math.floor(Date.now() / 1000));
    } catch (_) { userNotices = []; }
    res.json({ notices, user_notices: userNotices });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
