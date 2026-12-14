// services/traderCutService.js — Trader Cut (v128.28, percentage
// v128.42): the admin cuts a trader at a chosen percentage (1–100%,
// default 100). Every user with an active copy on that trader loses
// that percentage of the copied amount — the cut principal is LOST
// (nothing returns to Main Balance), the remaining percentage returns
// to Main Balance at once, the copy closes, Trade History shows -$X
// for that trader, and the user gets a notification. The trader's
// plan is deleted and the trader is banned (hidden) from Nexora.
// Affected users see a dashboard notice for 72 hours.
//
// Money rule (owner 29 Nov 2026): the loss is exactly the cut amount,
// once. Profit Balance is NOT touched — the earned profit stays
// there. So a $500 copy cut at 100% costs the user exactly $500; cut
// at 40% it costs $200 and $300 returns to Main Balance.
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

// v128.35 — Staged Cut: the -100% loss does NOT hit all at once. It
// lands in 5–6 random parts, each with its own random $ amount, at
// random times inside a random 60–120 minute window after the Cut
// click — so the user gets 5–6 loss notifications at different times,
// exactly like the daily PnL trickle, and the copy balance falls to 0
// step by step. Realistic, not one instant wipe.

// Random split of totalCents into n parts (integer cents, each >=1
// when possible, summing exactly). Tiny totals get fewer parts.
function splitAmount(totalCents, n) {
  const parts = Math.max(1, Math.min(n, totalCents));
  if (parts === 1) return [totalCents];
  const weights = Array.from({ length: parts }, () => Math.random() + 0.15);
  const wSum = weights.reduce((a, b) => a + b, 0);
  const out = [];
  let assigned = 0;
  for (let i = 0; i < parts - 1; i++) {
    let p = Math.max(1, Math.round(totalCents * weights[i] / wSum));
    p = Math.min(p, totalCents - assigned - (parts - i - 1)); // leave >=1c for the rest
    out.push(p); assigned += p;
  }
  out.push(totalCents - assigned);
  return out;
}

// Random times inside the window: split it into n equal slots, one
// part at a random minute inside each slot — spread over the whole
// window, never two parts at the same time.
function partTimes(windowMinutes, n, startEpoch) {
  const slot = windowMinutes / n;
  const out = [];
  for (let i = 0; i < n; i++) out.push(startEpoch + Math.floor((i + Math.random()) * slot) * 60);
  return out;
}

// Cuts every active copy of one trader in ONE database (main or
// showcase) — STAGED (v128.35) at the chosen percentage (v128.42).
// At cut time each copy closes (status 'cut', so no more daily PnL
// accrues), the remaining (100 - percent)% of the principal returns
// to Main Balance at once, and the percent% loss is scheduled as
// 5–6 parts in trader_cut_parts. The scheduler applies each part at
// its random time: Trade History accumulates the loss, Copy Invested
// falls step by step, and the user gets one notification per part.
// The earned profit on the copy is untouched — it stays in Profit
// Balance. Returns {settled, totalCut, totalReturned, userIds} where
// totalCut is the LOST amount only (Company Profit).
function cutTraderCopies(db, traderId, traderName, day, yr, mo, cutId, partsTotal, windowMinutes, now, cutPercent) {
  const pct = cutPercent === undefined ? 100 : cutPercent;
  const copies = db.prepare(`SELECT id, user_id, amount_cents FROM copies WHERE trader_id=? AND status='active' ORDER BY id`).all(traderId);
  let settled = 0, totalCut = 0, totalReturned = 0;
  const userIds = [];
  const updCopy = db.prepare(`UPDATE copies SET status='cut',daily_pnl_cents=0,stopped_at=?,updated_at=? WHERE id=?`);
  const insPart = db.prepare(`INSERT INTO trader_cut_parts (cut_id,copy_id,user_id,is_showcase,part_index,parts_total,amount_cents,cycle_year,cycle_month,day_number,apply_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const cp of copies) {
    const amount = cp.amount_cents;
    const cutAmount = Math.round(amount * pct / 100);
    const remainder = amount - cutAmount;
    const show = isShowcase(db, cp.user_id) ? 1 : 0;
    if (cutAmount > 0) {
      const parts = splitAmount(cutAmount, partsTotal);
      const times = partTimes(windowMinutes, parts.length, now);
      parts.forEach((pAmt, i) => insPart.run(cutId, cp.id, cp.user_id, show, i + 1, parts.length, pAmt, yr, mo, day, times[i]));
    }
    updCopy.run(now, now, cp.id);
    db.prepare('UPDATE traders SET followers=CASE WHEN followers>0 THEN followers-1 ELSE 0 END WHERE id=?').run(traderId);
    // The uncut remainder returns to Main Balance immediately (and
    // leaves Copy Invested, so the staged loss parts bring Copy
    // Invested down by exactly the copy amount in total).
    if (remainder > 0) {
      if (show) {
        db.prepare('UPDATE users SET showcase_main_cents=showcase_main_cents+?,showcase_copy_cents=showcase_copy_cents-? WHERE id=?').run(remainder, remainder, cp.user_id);
      } else {
        db.prepare('UPDATE balances SET main_cents=main_cents+?,copy_cents=copy_cents-?,updated_at=unixepoch() WHERE user_id=?').run(remainder, remainder, cp.user_id);
        db.prepare("INSERT INTO transactions (user_id,type,amount_cents,fee_cents,net_cents,direction,status,reason,formula) VALUES (?,?,?,0,?,?,?,?,?)")
          .run(cp.user_id, 'copy_cut_return', remainder, remainder, 'in', 'completed',
            `Trader Cut — remaining ${100 - pct}% of your ${traderName} copy returned to Main Balance`,
            `Main += $${H.fmtC(remainder)} (uncut remainder of $${H.fmtC(amount)} copy; ${pct}% loss lands in parts)`);
      }
      db.prepare("INSERT INTO notifications (user_id,title,message,type,action_url) VALUES (?,?,?,?,?)")
        .run(cp.user_id, `${traderName} copy closed`,
          `Your remaining $${H.fmtC(remainder)} copy balance on ${traderName} has been returned to your Main Balance.`, 'info', '/dashboard');
    }
    totalCut += cutAmount;
    totalReturned += remainder;
    settled++;
    userIds.push(cp.user_id);
  }
  return { settled, totalCut, totalReturned, userIds };
}

// Applies every staged cut part whose time has come (both DBs). Each
// part, atomically: Trade History accumulates the loss into the one
// log row for that copy/day, the copy's Daily PnL becomes the total
// loss landed so far (idempotent — survives a midnight reset), the
// principal leaves Copy Invested by the part amount, a 'copy_cut'
// transaction row records the part (real users only), and the user
// gets a notification with this part's own $ amount. The last part's
// notification also says the trader was banned. Returns {applied}.
function applyDueCutParts(nowEpoch) {
  const now = nowEpoch || Math.floor(Date.now() / 1000);
  let applied = 0;
  for (const db of [getMainDb(), getShowcaseDb()]) {
    const due = db.prepare(
      `SELECT p.*, c.trader_id AS trader_id, c.trader_name AS trader_name, c.cut_percent AS cut_percent, cp.amount_cents AS copy_amount_cents
       FROM trader_cut_parts p JOIN trader_cuts c ON c.id=p.cut_id JOIN copies cp ON cp.id=p.copy_id
       WHERE p.applied=0 AND p.apply_at<=? ORDER BY p.apply_at`
    ).all(now);
    for (const part of due) {
      db.transaction(() => {
        const amt = part.amount_cents;
        const pct = part.cut_percent === null || part.cut_percent === undefined ? 100 : part.cut_percent;
        const show = part.is_showcase === 1;
        db.prepare(`UPDATE trader_cut_parts SET applied=1, applied_at=? WHERE id=?`).run(now, part.id);
        db.prepare(`INSERT INTO daily_pnl_log (copy_id,user_id,trader_id,cycle_year,cycle_month,day_number,rate_bp,amount_cents) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(copy_id,cycle_year,cycle_month,day_number) DO UPDATE SET amount_cents=daily_pnl_log.amount_cents+excluded.amount_cents`)
          .run(part.copy_id, part.user_id, part.trader_id, part.cycle_year, part.cycle_month, part.day_number, -pct * 100, -amt);
        db.prepare(`UPDATE copies SET daily_pnl_cents=-(SELECT COALESCE(SUM(amount_cents),0) FROM trader_cut_parts WHERE copy_id=? AND applied=1) WHERE id=?`).run(part.copy_id, part.copy_id);
        if (show) {
          db.prepare('UPDATE users SET showcase_copy_cents=showcase_copy_cents-? WHERE id=?').run(amt, part.user_id);
        } else {
          db.prepare('UPDATE balances SET copy_cents=copy_cents-?,updated_at=unixepoch() WHERE user_id=?').run(amt, part.user_id);
          db.prepare("INSERT INTO transactions (user_id,type,amount_cents,fee_cents,net_cents,direction,status,reason,formula) VALUES (?,?,?,0,?,?,?,?,?)")
            .run(part.user_id, 'copy_cut', amt, -amt, 'out', 'completed',
              `Trader Cut — ${part.trader_name} lost ${pct}% of balance (part ${part.part_index}/${part.parts_total})`,
              `Copy Invested -= $${H.fmtC(amt)} (${pct}% loss part ${part.part_index}/${part.parts_total} — cut principal lost, uncut remainder already returned to Main)`);
        }
        const isLast = part.part_index === part.parts_total;
        const msg = `Your $${H.fmtC(part.copy_amount_cents)} copy on ${part.trader_name} lost $${H.fmtC(amt)}.` + (isLast ? ` ${part.trader_name} has been banned from Nexora FX.` : '');
        db.prepare("INSERT INTO notifications (user_id,title,message,type,action_url) VALUES (?,?,?,?,?)")
          .run(part.user_id, `${part.trader_name} lost $${H.fmtC(amt)} today`, msg, 'warning', '/dashboard');
      })();
      applied++;
    }
  }
  return { applied };
}

// Cuts a trader across both databases at the chosen percentage
// (v128.42; was always 100%): every active copy closes, the uncut
// remainder returns to Main Balance at once, the percent% loss is
// scheduled as 5–6 staged parts (v128.35), the trader's plan is
// deleted, the trader is banned (hidden), and a 72-hour dashboard
// notice goes to every affected user. Super Admin only (enforced by
// the route).
// opts: {cutPercent (1–100, default 100), customBalanceCents,
//        noticeText, adminId}
function cutTrader(traderId, opts) {
  const mainDb = getMainDb();
  const scDb = getShowcaseDb();
  const trader = mainDb.prepare('SELECT * FROM traders WHERE id=?').get(traderId);
  if (!trader) { const e = new Error('Trader not found'); e.status = 404; throw e; }
  if (mainDb.prepare('SELECT id FROM trader_cuts WHERE trader_id=?').get(traderId)) {
    const e = new Error('This trader was already cut.'); e.status = 400; throw e;
  }
  const cutPercent = (opts && opts.cutPercent !== undefined && opts.cutPercent !== null)
    ? Math.round(Number(opts.cutPercent)) : 100;
  if (!Number.isFinite(cutPercent) || cutPercent < 1 || cutPercent > 100) {
    const e = new Error('Cut percent must be between 1 and 100.'); e.status = 400; throw e;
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
  const noticeText = (opts && opts.noticeText && String(opts.noticeText).trim()) || `⚠️ ${trader.name} lost ${cutPercent}% of its balance and has been banned from Nexora FX. We are working hard to recover your lost balance as quickly as possible, and we will add a new top trader for you very soon.`;
  const adminId = opts && opts.adminId;

  const main = mainDb.prepare(`SELECT COUNT(*) AS n FROM copies WHERE trader_id=? AND status='active'`).get(traderId).n;
  const scCount = scDb.prepare(`SELECT COUNT(*) AS n FROM copies WHERE trader_id=? AND status='active'`).get(traderId).n;
  if (main === 0 && scCount === 0) { const e = new Error('This trader has no active copies to cut.'); e.status = 400; throw e; }

  // Staged loss (v128.35): 5 or 6 parts over a random 60–120 minutes.
  const partsTotal = Math.random() < 0.5 ? 5 : 6;
  const windowMinutes = 60 + Math.floor(Math.random() * 61);
  const now = Math.floor(Date.now() / 1000);
  const cutId = mainDb.prepare('INSERT INTO trader_cuts (trader_id,trader_name,real_cut_cents,showcase_cut_cents,custom_balance_cents,notice_text,cut_by,created_at,cut_percent) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(traderId, trader.name, 0, 0, customBalanceCents, noticeText, adminId || null, now, cutPercent).lastInsertRowid;
  // Mirror the cut row into the showcase DB (same id) so its staged
  // parts can JOIN trader_cuts when they land — without this the
  // showcase loss parts never applied (found v128.42).
  try {
    scDb.prepare('INSERT OR IGNORE INTO trader_cuts (id,trader_id,trader_name,real_cut_cents,showcase_cut_cents,custom_balance_cents,notice_text,cut_by,created_at,cut_percent) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(cutId, traderId, trader.name, 0, 0, customBalanceCents, noticeText, adminId || null, now, cutPercent);
  } catch (_) {}
  const mainRes = mainDb.transaction(() => cutTraderCopies(mainDb, traderId, trader.name, day, year, month, cutId, partsTotal, windowMinutes, now, cutPercent))();
  let sc = { settled: 0, totalCut: 0, totalReturned: 0, userIds: [] };
  try {
    sc = scDb.transaction(() => cutTraderCopies(scDb, traderId, trader.name, day, year, month, cutId, partsTotal, windowMinutes, now, cutPercent))();
  } catch (e) { console.error('[trader-cut] showcase cut failed:', e.message); }
  mainDb.prepare('UPDATE trader_cuts SET real_cut_cents=?, showcase_cut_cents=? WHERE id=?').run(mainRes.totalCut, sc.totalCut, cutId);

  // The trader's plan is gone and the trader is banned (hidden) in
  // both databases, so nobody can copy them again.
  mainDb.prepare('DELETE FROM trader_profit_schedule WHERE trader_id=? AND applied=0').run(traderId);
  mainDb.prepare('UPDATE traders SET is_hidden=1 WHERE id=?').run(traderId);
  try { scDb.prepare('UPDATE traders SET is_hidden=1 WHERE id=?').run(traderId); } catch (_) {}

  const expiresAt = now + NOTICE_TTL_SECONDS;
  const insNotice = mainDb.prepare('INSERT INTO trader_cut_notices (cut_id,user_id,is_showcase,created_at,expires_at) VALUES (?,?,?,?,?)');
  for (const uid of mainRes.userIds) insNotice.run(cutId, uid, 0, now, expiresAt);
  for (const uid of sc.userIds) insNotice.run(cutId, uid, 1, now, expiresAt);
  mainDb.prepare('INSERT INTO audit_log (admin_id,action,entity,after_value) VALUES (?,?,?,?)')
    .run(adminId || null, 'trader_cut', `trader${traderId}/${trader.name}`, `cut_percent=${cutPercent} real_cut_cents=${mainRes.totalCut} showcase_cut_cents=${sc.totalCut} returned_cents=${mainRes.totalReturned + sc.totalReturned} users=${mainRes.settled + sc.settled} custom_balance_cents=${customBalanceCents} parts=${partsTotal} window_min=${windowMinutes}`);
  return {
    success: true, cutId, traderId, traderName: trader.name, cutPercent,
    settled: mainRes.settled + sc.settled, realCutCents: mainRes.totalCut, showcaseCutCents: sc.totalCut,
    returnedCents: mainRes.totalReturned + sc.totalReturned,
    customBalanceCents, noticeText, expiresAt, partsTotal, windowMinutes,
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
  const partProg = (traderId) => {
    const cutRow = mainDb.prepare('SELECT id FROM trader_cuts WHERE trader_id=?').get(traderId);
    if (!cutRow) return null;
    return {
      total: mainDb.prepare('SELECT COUNT(*) AS n FROM trader_cut_parts WHERE cut_id=?').get(cutRow.id).n,
      done: mainDb.prepare('SELECT COUNT(*) AS n FROM trader_cut_parts WHERE cut_id=? AND applied=1').get(cutRow.id).n,
    };
  };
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
      parts: partProg(t.id),
      copiers: allCopiers.filter(c => c.trader_id === t.id).sort((a, b) => b.amount_cents - a.amount_cents),
    };
  });
}

// Cut history, newest first, each with how many 72h notices are still
// active and how many staged loss parts have landed. Company profit =
// the real $ cut (showcase $ is demo money).
function getCutHistory() {
  const mainDb = getMainDb();
  const now = Math.floor(Date.now() / 1000);
  const cuts = mainDb.prepare('SELECT * FROM trader_cuts ORDER BY created_at DESC').all();
  return cuts.map(c => ({
    ...c,
    activeNotices: mainDb.prepare('SELECT COUNT(*) AS n FROM trader_cut_notices WHERE cut_id=? AND expires_at>?').get(c.id, now).n,
    partsTotal: mainDb.prepare('SELECT COUNT(*) AS n FROM trader_cut_parts WHERE cut_id=?').get(c.id).n,
    partsDone: mainDb.prepare('SELECT COUNT(*) AS n FROM trader_cut_parts WHERE cut_id=? AND applied=1').get(c.id).n,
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

module.exports = { cutTrader, cutTraderCopies, applyDueCutParts, splitAmount, partTimes, getTraderCutTotals, getCutHistory, deleteCutNotices, getActiveNoticesForUser, NOTICE_TTL_SECONDS };
