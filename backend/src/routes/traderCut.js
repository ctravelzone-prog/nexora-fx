// routes/traderCut.js — user side of Trader Cut (v128.28).
// GET /api/trader-cut/notices — the active 72-hour banned-trader
// notices for the requesting user (real or showcase), newest first.
const router = require('express').Router();
const { authImpersonation } = require('../middleware/auth');
const { getActiveNoticesForUser } = require('../services/traderCutService');

router.get('/notices', authImpersonation, (req, res) => {
  try {
    const notices = getActiveNoticesForUser(req.user.id, req.user.is_showcase === 1);
    res.json({ notices });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
