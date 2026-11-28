// routes/admin/campaigns.js — admin Campaign management (v128.26).
// Campaigns are the dashboard banners: the admin creates, edits,
// enables/disables and deletes them here. The user dashboard shows the
// active campaign ending soonest (see routes/campaigns.js).
// Campaigns are global settings, so they always live in the MAIN DB.
const router = require('express').Router();
const { getMainDb } = require('../../models/database');
const { authAdmin, superAdminOnly } = require('../../middleware/auth');

function rowToCampaign(r) {
  return r ? { id: r.id, name: r.name, badge_text: r.badge_text, headline: r.headline, description: r.description, min_deposit_cents: r.min_deposit_cents, end_at: r.end_at, is_active: r.is_active, created_at: r.created_at, updated_at: r.updated_at } : null;
}

// GET / — list all campaigns, newest first.
router.get('/', authAdmin, (req, res) => {
  const rows = getMainDb().prepare('SELECT * FROM campaigns ORDER BY end_at ASC, id DESC').all();
  res.json(rows.map(rowToCampaign));
});

// POST / — create a campaign (Super Admin only).
router.post('/', authAdmin, superAdminOnly, (req, res) => {
  const { name, badge_text, headline, description, min_deposit_cents, end_at, is_active } = req.body;
  if (!name || !headline || !end_at) return res.status(400).json({ error: 'Name, headline and end date are required' });
  const minCents = Math.round(parseFloat(min_deposit_cents) || 0);
  if (minCents < 0) return res.status(400).json({ error: 'Minimum deposit cannot be negative' });
  const endAt = Math.floor(new Date(end_at).getTime() / 1000);
  if (!endAt || isNaN(endAt)) return res.status(400).json({ error: 'Invalid end date' });
  const db = getMainDb();
  const id = db.prepare('INSERT INTO campaigns (name,badge_text,headline,description,min_deposit_cents,end_at,is_active) VALUES (?,?,?,?,?,?,?)')
    .run(String(name).trim(), String(badge_text || 'CAMPAIGN').trim(), String(headline).trim(), String(description || '').trim(), minCents, endAt, is_active === 0 || is_active === '0' ? 0 : 1).lastInsertRowid;
  db.prepare('INSERT INTO audit_log (admin_id,action,entity,entity_id) VALUES (?,?,?,?)').run(req.adminId, 'campaign_create', 'campaign', id);
  res.json({ success: true, id });
});

// PUT /:id — update a campaign (Super Admin only).
router.put('/:id', authAdmin, superAdminOnly, (req, res) => {
  const db = getMainDb();
  const old = db.prepare('SELECT * FROM campaigns WHERE id=?').get(req.params.id);
  if (!old) return res.status(404).json({ error: 'Campaign not found' });
  const { name, badge_text, headline, description, min_deposit_cents, end_at, is_active } = req.body;
  const next = {
    name: name !== undefined ? String(name).trim() : old.name,
    badge_text: badge_text !== undefined ? String(badge_text).trim() : old.badge_text,
    headline: headline !== undefined ? String(headline).trim() : old.headline,
    description: description !== undefined ? String(description).trim() : old.description,
    min_deposit_cents: min_deposit_cents !== undefined ? Math.round(parseFloat(min_deposit_cents) || 0) : old.min_deposit_cents,
    end_at: end_at !== undefined ? Math.floor(new Date(end_at).getTime() / 1000) : old.end_at,
    is_active: is_active !== undefined ? (is_active === 0 || is_active === '0' || is_active === false ? 0 : 1) : old.is_active,
  };
  if (!next.name || !next.headline || !next.end_at || isNaN(next.end_at)) return res.status(400).json({ error: 'Name, headline and a valid end date are required' });
  if (next.min_deposit_cents < 0) return res.status(400).json({ error: 'Minimum deposit cannot be negative' });
  db.prepare('UPDATE campaigns SET name=?,badge_text=?,headline=?,description=?,min_deposit_cents=?,end_at=?,is_active=?,updated_at=unixepoch() WHERE id=?')
    .run(next.name, next.badge_text, next.headline, next.description, next.min_deposit_cents, next.end_at, next.is_active, req.params.id);
  db.prepare('INSERT INTO audit_log (admin_id,action,entity,entity_id) VALUES (?,?,?,?)').run(req.adminId, 'campaign_update', 'campaign', req.params.id);
  res.json({ success: true });
});

// DELETE /:id — delete a campaign (Super Admin only).
router.delete('/:id', authAdmin, superAdminOnly, (req, res) => {
  const db = getMainDb();
  const old = db.prepare('SELECT * FROM campaigns WHERE id=?').get(req.params.id);
  if (!old) return res.status(404).json({ error: 'Campaign not found' });
  db.prepare('DELETE FROM campaigns WHERE id=?').run(req.params.id);
  db.prepare('INSERT INTO audit_log (admin_id,action,entity,entity_id) VALUES (?,?,?,?)').run(req.adminId, 'campaign_delete', 'campaign', req.params.id);
  res.json({ success: true });
});

module.exports = router;
