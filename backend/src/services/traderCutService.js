// services/traderCutService.js — Trader Cut (v128.28): the admin cuts
// a trader at -100%. Every user with an active copy on that trader
// loses the FULL copied amount that day — the principal is LOST
// (nothing returns to Main Balance), the copy closes, Trade History
// shows -$X for that trader, and the user gets a notification. The
// trader's plan is deleted and the trader is banned (hidden) from
// Nexora. Affected users see a dashboard notice for 72 hours.
//
// Money rule (owner 29 Nov 2026): the loss is exactly the copied
// amount, once. Profit Balance is NOT touched — the earned profit
// stays there, and the principal does not come back to Main. So a
// $500 copy costs the user exactly $500, not $1,000.
const { getDb, getMainDb, getShowcaseDb } = require('../models/database');
const H = require('./moneyHelpers');

// 72 hours, in seconds — how long the banned-trader notice stays on
// the affected users' dashboards.
const NOTICE_TTL_SECONDS = 72 * 3600;

// The current year/month in Dhaka time (the profit cycle's timezone).
function dhakaYM() {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Dhaka', year: 'numeric', month: 'numeric' }).formatToParts(new Date());
  const get = t => p.find(x => x.type === t).value;
  return { year: parseInt(get('year'), 10), month: parseInt(get('month'), 10) };
}

// True when the user is a showcase (demo) account in this DB.
function isShowcase(db, userId) {
  const u = db.prepare('SELECT is_showcase FROM users WHERE id=?').get(userId);
  return !!(u && u.is_showcase === 1);
}

// Cuts every active copy of one trader in ONE database (main or
// showcase). Each copy: a -100% daily_pnl_log row (so Trade History
// shows -$X), the copy closes with status 'cut', the principal leaves
// Copy Invested and never returns to Main, a 'copy_cut' transaction
// row (real users only), and a notification to the user. The earned
// profit on the copy is untouched — it stays in Profit Balance.
// Returns {settled, totalCut, userIds}.
function cutTraderCopies(db, traderId, traderName, day, yr, mo, customBalanceCents) {
  const copies = db.prepare(`SELECT id, user_id, amount_cents FROM copies WHERE trader_id=? AND status='active' ORDER BY id`).all(traderId);
  let settled = 0, totalCut = 0;
  const userIds = [];
  const upsertLog = db.prepare(`INSERT INTO daily_pnl_log (copy_id,user_id,trader_id,cycle_year,cycle_month,day_number,rate_bp,amount_cents) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(copy_id,cycle_year,cycle_month,day_number) DO UPDATE SET rate_bp=-10000, amount_cents=excluded.amount_cents`);
  const updCopy = db.prepare(`UPDATE copies SET status='cut',daily_pnl_cents=?,stopped_at=unixepoch(),updated_at=unixepoch() WHERE id=?`);
  const insN = db.prepare("INSERT INTO notifications (user_id,title,message,type,action_url) VALUES (?,?,?,?,?)");
  const insTx = db.prepare("INSERT INTO transactions (user_id,type,amount_cents,fee_cents,net_cents,direction,status,reason,formula) VALUES (?,?,?,0,?,?,?,?,?)");
  for (const cp of copies) {
    const amount = cp.amount_cents;
    upsertLog.run(cp.id, cp.user_id, traderId, yr, mo, day, -10000, -amount);
    updCopy.run(-amount, cp.id);
    if (isShowcase(db, cp.user_id)) {
      db.prepare('UPDATE users SET showcase_copy_cents=showcase_copy_cents-? WHERE id=?').run(amount, cp.user_id);
    } else {
      db.prepare('UPDATE balances SET copy_cents=copy_cents-?,updated_at=unixepoch() WHERE user_id=?').run(amount, cp.user_id);
      insTx.run(cp.user_id, 'copy_cut', amount, -amount, 'out', 'completed',
        `Trader Cut — ${traderName} lost 100% of balance`,
        `Copy Invested -= $${H.fmtC(amount)} (100% loss — principal lost, nothing returned to Main)`);
    }
    const msg = `Your $${H.fmtC(amount)} copy on ${traderName} lost 100% of its balance. ${traderName} has been banned from Nexora FX.`;
    insN.run(cp.user_id, `${traderName} lost 100% of balance`, msg, 'warning', '/dashboard');
    db.prepare('UPDATE traders SET followers=CASE WHEN followers>0 THEN followers-1 ELSE 0 END WHERE id=?').run(traderId);
    totalCut += amount;
    settled++;
    userIds.push(cp.user_id);
  }
  return { settled, totalCut, userIds };
}

// Cuts a trader across both databases: closes every active copy at
// -100%, deletes the trader's future plan, bans (hides) the trader,
// records the cut, and creates the 72-hour dashboard notice for every
// affected user. Super Admin only (enforced by the route).
// opts: {customBalanceCents, noticeText, adminId}
function cutTrader(traderId, opts) {
  const mainDb = getMainDb();
  const scDb = getShowcaseDb();
  const trader = mainDb.prepare('SELECT * FROM traders WHERE id=?').get(traderId);
  if (!trader) { const e = new Error('Trader not found'); e.status = 404; throw e; }
  if (mainDb.prepare('SELECT id FROM trader_cuts WHERE trader_id=?').get(traderId)) {
    const e = new Error('This trader was already cut.'); e.status = 400; throw e;
  }
  const { year, month } = dhakaYM();
  // The cycle day the cut lands on: the trader's next unapplied plan
  // day (so Trade History shows the right Day N/22), else their last
  // applied day, else Day 1.
  let dayRow = mainDb.prepare('SELECT MIN(day_number) AS d FROM trader_profit_schedule WHERE trader_id=? AND cycle_year=? AND cycle_month=? AND applied=0').get(traderId, year, month);
  let day = dayRow && dayRow.d ? dayRow.d : null;
  if (!day) {
    const m = mainDb.prepare('SELECT MAX(day_number) AS d FROM trader_profit_schedule WHERE trader_id=? AND cycle_year=? AND cycle_month=? AND applied=1').get(traderId, year, month);
    day = (m && m.d) ? m.d : 1;
  }
  const customBalanceCents = Math.max(0, Math.round((opts && opts.customBalanceCents) || 0));
  const noticeText = (opts && opts.noticeText && String(opts.noticeText).trim()) || `⚠️ ${trader.name} lost 100% of its balance and has been banned from Nexora FX. We are working hard to recover your lost balance as quickly as possible, and we will add a new top trader for you very soon.`;
  const adminId = opts && opts.adminId;

  const main = mainDb.prepare(`SELECT COUNT(*) AS n FROM copies WHERE trader_id=? AND status='active'`).get(traderId).n;
  const scCount = scDb.prepare(`SELECT COUNT(*) AS n FROM copies WHERE trader_id=? AND status='active'`).get(traderId).n;
  if (main === 0 && scCount === 0) { const e = new Error('This trader has no active copies to cut.'); e.status = 400; throw e; }
  const mainRes = mainDb.transaction(() => cutTraderCopies(mainDb, traderId, trader.name, day, year, month, customBalanceCents))();
  let sc = { settled: 0, totalCut: 0, userIds: [] };
  try {
    sc = scDb.transaction(() => cutTraderCopies(scDb, traderId, trader.name, day, year, month, customBalanceCents))();
  } catch (e) { console.error('[trader-cut] showcase cut failed:', e.message); }

  // The trader's plan is gone and the trader is banned (hidden) in
  // both databases, so nobody can copy them again.
  mainDb.prepare('DELETE FROM trader_profit_schedule WHERE trader_id=? AND applied=0').run(traderId);
  mainDb.prepare('UPDATE traders SET is_hidden=1 WHERE id=?').run(traderId);
  try { scDb.prepare('UPDATE traders SET is_hidden=1 WHERE id=?').run(traderId); } catch (_) {}

  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + NOTICE_TTL_SECONDS;
  const cutId = mainDb.prepare('INSERT INTO trader_cuts (trader_id,trader_name,real_cut_cents,showcase_cut_cents,custom_balance_cents,notice_text,cut_by,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(traderId, trader.name, mainRes.totalCut, sc.totalCut, customBalanceCents, noticeText, adminId || null, now).lastInsertRowid;
  const insNotice = mainDb.prepare('INSERT INTO trader_cut_notices (cut_id,user_id,is_showcase,created_at,expires_at) VALUES (?,?,?,?,?)');
  for (const uid of mainRes.userIds) insNotice.run(cutId, uid, 0, now, expiresAt);
  for (const uid of sc.userIds) insNotice.run(cutId, uid, 1, now, expiresAt);
  mainDb.prepare('INSERT INTO audit_log (admin_id,action,entity,after_value) VALUES (?,?,?,?)')
    .run(adminId || null, 'trader_cut', `trader${traderId}/${trader.name}`, `real_cut_cents=${mainRes.totalCut} showcase_cut_cents=${sc.totalCut} users=${mainRes.settled + sc.settled} custom_balance_cents=${customBalanceCents}`);
  return {
    success: true, cutId, traderId, traderName: trader.name,
    settled: mainRes.settled + sc.settled, realCutCents: mainRes.totalCut, showcaseCutCents: sc.totalCut,
    customBalanceCents, noticeText, expiresAt,
  };
}

// Per-trader copied totals for the admin Cut page: every trader
// (including hidden ones) with the total $ currently copied to them
// (real + showcase), how many users, whether they were already cut,
// and the per-user breakdown (v128.30) — each copier's username, Real
// or Showcase badge, and their copied amount, biggest first.
function getTraderCutTotals() {
  const mainDb = getMainDb();
  const scDb = getShowcaseDb();
  const traders = mainDb.prepare('SELECT id, name, username, avatar, is_hidden FROM traders ORDER BY name').all();
  const cutIds = new Set(mainDb.prepare('SELECT trader_id FROM trader_cuts').all().map(r => r.trader_id));
  const copierRows = (db, isShowcase) => db.prepare(
    `SELECT c.trader_id, u.username, c.amount_cents FROM copies c JOIN users u ON u.id=c.user_id WHERE c.status='active' ORDER BY c.amount_cents DESC`
  ).all().map(r => ({ trader_id: r.trader_id, username: r.username, is_showcase: isShowcase ? 1 : 0, amount_cents: r.amount_cents }));
  const allCopiers = copierRows(mainDb, 0).concat(copierRows(scDb, 1));
  return traders.map(t => {
    const real = mainDb.prepare(`SELECT COALESCE(SUM(amount_cents),0) AS total, COUNT(*) AS users FROM copies WHERE trader_id=? AND status='active'`).get(t.id);
    const sc = scDb.prepare(`SELECT COALESCE(SUM(amount_cents),0) AS total, COUNT(*) AS users FROM copies WHERE trader_id=? AND status='active'`).get(t.id);
    return {
      id: t.id, name: t.name, username: t.username, avatar: t.avatar, is_hidden: t.is_hidden,
      realTotalCents: real.total, realUsers: real.users,
      showcaseTotalCents: sc.total, showcaseUsers: sc.users,
      totalCents: real.total + sc.total, users: real.users + sc.users,
      alreadyCut: cutIds.has(t.id),
      copiers: allCopiers.filter(c => c.trader_id === t.id).sort((a, b) => b.amount_cents - a.amount_cents),
    };
  });
}

// Cut history, newest first, each with how many 72h notices are still
// active. Company profit = the real $ cut (showcase $ is demo money).
function getCutHistory() {
  const mainDb = getMainDb();
  const now = Math.floor(Date.now() / 1000);
  const cuts = mainDb.prepare('SELECT * FROM trader_cuts ORDER BY created_at DESC').all();
  return cuts.map(c => ({
    ...c,
    activeNotices: mainDb.prepare('SELECT COUNT(*) AS n FROM trader_cut_notices WHERE cut_id=? AND expires_at>?').get(c.id, now).n,
  }));
}

// Deletes every 72h notice row of one cut (removes the dashboard
// banner early for all its users). Returns how many were removed.
function deleteCutNotices(cutId) {
  return getMainDb().prepare('DELETE FROM trader_cut_notices WHERE cut_id=?').run(cutId).changes;
}

// The active 72h banned-trader notices for one user (real or
// showcase), newest first. Expired notices never come back. Each
// notice carries the banned trader's avatar (v128.31) so the
// dashboard banner can show the trader's profile.
function getActiveNoticesForUser(userId, isShowcase) {
  const now = Math.floor(Date.now() / 1000);
  return getMainDb().prepare(
    `SELECT n.id, n.cut_id, n.expires_at, c.trader_name, c.notice_text, c.custom_balance_cents, t.avatar AS trader_avatar
     FROM trader_cut_notices n JOIN trader_cuts c ON c.id=n.cut_id
     LEFT JOIN traders t ON t.id=c.trader_id
     WHERE n.user_id=? AND n.is_showcase=? AND n.expires_at>? ORDER BY n.created_at DESC`
  ).all(userId, isShowcase ? 1 : 0, now);
}

module.exports = { cutTrader, cutTraderCopies, getTraderCutTotals, getCutHistory, deleteCutNotices, getActiveNoticesForUser, NOTICE_TTL_SECONDS };
