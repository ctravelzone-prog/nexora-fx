// routes/admin/traderCut.js — Trader Cut (v128.28): the admin cuts a
// trader at -100% and bans them from Nexora.
// GET / — per-trader copied totals + cut history + company profit.
// POST /:id/cut — cuts the trader (Super Admin only): every active
// copy loses 100%, the trader's plan is deleted, the trader is
// hidden, and a 72-hour dashboard notice goes to the affected users.
// DELETE /cuts/:id/notices — removes the 72h notice early.
const router = require('express').Router();
const { authAdmin, superAdminOnly } = require('../../middleware/auth');
const { cutTrader, getTraderCutTotals, getCutHistory, deleteCutNotices } = require('../../services/traderCutService');

router.get('/', authAdmin, (req, res) => {
  try {
    const traders = getTraderCutTotals();
    const cuts = getCutHistory();
    const companyProfitCents = cuts.reduce((a, c) => a + (c.real_cut_cents || 0), 0);
    res.json({ traders, cuts, companyProfitCents });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/:id/cut', authAdmin, superAdminOnly, (req, res) => {
  try {
    const customBalanceCents = req.body && req.body.custom_balance_cents !== undefined
      ? Math.max(0, Math.round(Number(req.body.custom_balance_cents) || 0)) : 0;
    const noticeText = req.body && req.body.notice_text ? String(req.body.notice_text) : undefined;
    const result = cutTrader(parseInt(req.params.id, 10), { customBalanceCents, noticeText, adminId: req.adminId });
    res.json(result);
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

router.delete('/cuts/:id/notices', authAdmin, superAdminOnly, (req, res) => {
  try {
    const removed = deleteCutNotices(parseInt(req.params.id, 10));
    res.json({ success: true, removed });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
