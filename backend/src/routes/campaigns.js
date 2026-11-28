// routes/campaigns.js — public campaign endpoint (v128.26).
// GET /active — the campaign the user dashboard banner shows: switched
// ON by the admin and not yet ended. When several are live, the one
// ending soonest wins. No auth needed — it is banner content.
const router = require('express').Router();
const { getMainDb } = require('../models/database');

router.get('/active', (req, res) => {
  const now = Math.floor(Date.now() / 1000);
  const r = getMainDb().prepare("SELECT * FROM campaigns WHERE is_active=1 AND end_at>? ORDER BY end_at ASC LIMIT 1").get(now);
  if (!r) return res.json({ campaign: null });
  res.json({ campaign: { id: r.id, badge_text: r.badge_text, headline: r.headline, description: r.description, min_deposit_cents: r.min_deposit_cents, end_at: r.end_at } });
});

module.exports = router;
