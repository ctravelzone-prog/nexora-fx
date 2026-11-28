// routes/admin/userBans.js — User Ban System, admin side (v128.27).
// Ban blocks the whole account (dashboard, deposit, withdraw, copy
// trading) and refuses login with the ban reason. Unban restores access.
// Every ban and unban is written to the audit log (admin, timestamp,
// reason, note). Super Admin only — like Delete User, this is a
// serious account action. Bans live in the MAIN DB (real users only;
// showcase/demo accounts are managed separately and cannot be banned).
const router = require('express').Router();
const { getMainDb } = require('../../models/database');
const { authAdmin, superAdminOnly } = require('../../middleware/auth');
const { BAN_REASONS, getActiveBan, banPayload } = require('../../services/banService');

function banRow(b) {
  if (!b) return null;
  return { id: b.id, user_id: b.user_id, reason: b.reason, reason_label: BAN_REASONS[b.reason] || b.reason, note: b.note, banned_by: b.banned_by, banned_at: b.banned_at, unbanned_by: b.unbanned_by, unbanned_at: b.unbanned_at, is_active: b.is_active };
}

// GET / — all bans, newest first, with the user and the banning admin.
router.get('/', authAdmin, (req, res) => {
  const db = getMainDb();
  const rows = db.prepare(`SELECT ub.*, u.full_name, u.username, u.email, a.email AS banned_by_email
    FROM user_bans ub JOIN users u ON u.id=ub.user_id LEFT JOIN admins a ON a.id=ub.banned_by
    ORDER BY ub.banned_at DESC`).all();
  res.json(rows.map((r) => ({ ...banRow(r), full_name: r.full_name, username: r.username, email: r.email, banned_by_email: r.banned_by_email })));
});

// POST / — ban one user. Body: {user_id, reason, note?}. The reason is
// required and must be one of the three fixed reasons.
router.post('/', authAdmin, superAdminOnly, (req, res) => {
  const db = getMainDb();
  const userId = parseInt(req.body.user_id, 10);
  const reason = String(req.body.reason || '');
  const note = String(req.body.note || '').trim();
  if (!userId) return res.status(400).json({ error: 'User is required' });
  if (!BAN_REASONS[reason]) return res.status(400).json({ error: 'Choose a ban reason: Suspicious Activities, Rules Break / Terms Violation, or Fraud / Scam' });
  const user = db.prepare('SELECT id, full_name, username, is_showcase FROM users WHERE id=?').get(userId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.is_showcase) return res.status(400).json({ error: 'Showcase/demo accounts cannot be banned' });
  if (getActiveBan(db, userId)) return res.status(400).json({ error: 'This user is already banned' });
  const id = db.prepare('INSERT INTO user_bans (user_id,reason,note,banned_by) VALUES (?,?,?,?)').run(userId, reason, note || null, req.adminId).lastInsertRowid;
  db.prepare("INSERT INTO audit_log (admin_id,user_id,action,entity,entity_id,after_value) VALUES (?,?,?,?,?,?)")
    .run(req.adminId, userId, 'user_banned', 'user_ban', id, `reason: ${BAN_REASONS[reason]}${note ? ' | note: ' + note : ''}`);
  const ban = db.prepare('SELECT * FROM user_bans WHERE id=?').get(id);
  res.json({ success: true, ban: banRow(ban) });
});

// POST /:id/unban — restore one banned user's access. Body: {note?}
// (an optional unban note for the audit record).
router.post('/:id/unban', authAdmin, superAdminOnly, (req, res) => {
  const db = getMainDb();
  const ban = db.prepare('SELECT * FROM user_bans WHERE id=?').get(req.params.id);
  if (!ban) return res.status(404).json({ error: 'Ban not found' });
  if (!ban.is_active) return res.status(400).json({ error: 'This user is not banned' });
  const note = String((req.body && req.body.note) || '').trim();
  db.prepare('UPDATE user_bans SET is_active=0, unbanned_by=?, unbanned_at=unixepoch() WHERE id=?').run(req.adminId, req.params.id);
  db.prepare("INSERT INTO audit_log (admin_id,user_id,action,entity,entity_id,after_value) VALUES (?,?,?,?,?,?)")
    .run(req.adminId, ban.user_id, 'user_unbanned', 'user_ban', ban.id, `reason was: ${BAN_REASONS[ban.reason] || ban.reason}${note ? ' | note: ' + note : ''}`);
  res.json({ success: true });
});

module.exports = router;
