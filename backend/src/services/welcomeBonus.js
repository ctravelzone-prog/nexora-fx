// services/welcomeBonus.js — Welcome Bonus + account activation
// (v128.42, owner 14 Dec 2026).
//
// Welcome Bonus: the $10 the admin adds by hand after KYC approval
// (Admin Panel → Add Balance → Main, with the "Welcome Bonus"
// notification) stays for 1.5 months (45 days) from the KYC approval
// day, then it is removed automatically — from Main Balance first,
// then from active copies (wherever it sits). The profit (PnL) the
// user earned with it is NEVER touched; it stays in Profit Balance.
// A warning notification goes out 3 days before the removal.
//
// The bonus does NOT count as a deposit: it never raises the Main
// withdraw cap and never starts the 3-month lock (see
// withdrawService.adminAddBalance opts.countAsDeposit).
//
// Account activation: profit withdrawal stays locked until the user
// has put in $100 — approved real deposits, or total_deposited_cents
// reaching $100 (v128.45, so earlier depositors and admin-credited
// Main money count; the welcome bonus never does). Once activated,
// the account stays activated.
const { getDb, getMainDb, getShowcaseDb } = require('../models/database');
const H = require('./moneyHelpers');

const BONUS_DAYS = 45; // 1.5 months
const WARN_BEFORE_SECONDS = 3 * 24 * 3600;
const ACTIVATION_DEPOSIT_CENTS = 10000; // $100 of real deposits

// True when the user has put in $100 or more — the account is
// activated and profit withdrawal is unlocked. Counts approved real
// deposits AND total_deposited_cents (v128.45): users who deposited
// before the activation gate existed, or whose money Siam added by
// hand from the admin panel (Main credits count as deposited since
// v128.13, but leave no deposits row), were wrongly blocked. The
// welcome bonus never raises total_deposited_cents, so bonus-only
// users stay unactivated until they really deposit $100.
function isAccountActivated(db, userId) {
  const dep = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS total FROM deposits WHERE user_id=? AND status='approved'").get(userId);
  if ((dep.total || 0) >= ACTIVATION_DEPOSIT_CENTS) return true;
  const bal = db.prepare('SELECT total_deposited_cents FROM balances WHERE user_id=?').get(userId);
  return !!bal && (bal.total_deposited_cents || 0) >= ACTIVATION_DEPOSIT_CENTS;
}

// Records a welcome bonus grant (admin Add Balance, Main credit with
// the "Welcome Bonus" notification). Expiry = KYC approval day + 45
// days. When the KYC date is missing, or the bonus is added after
// that window has already passed, the 45 days count from the grant
// itself so the user always gets the full period. Runs on the
// request DB (getDb) — the same DB the money was credited to.
function recordWelcomeBonus(userId, amountCents, adminId) {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const kyc = db.prepare("SELECT MAX(reviewed_at) AS t FROM kyc_submissions WHERE user_id=? AND status='approved'").get(userId);
  let expiresAt = (kyc && kyc.t) ? kyc.t + BONUS_DAYS * 86400 : now + BONUS_DAYS * 86400;
  if (expiresAt <= now) expiresAt = now + BONUS_DAYS * 86400;
  const id = db.prepare('INSERT INTO welcome_bonuses (user_id,amount_cents,granted_at,expires_at,granted_by) VALUES (?,?,?,?,?)')
    .run(userId, amountCents, now, expiresAt, adminId || null).lastInsertRowid;
  return { id, expiresAt };
}

// Dhaka calendar date for user-facing text, e.g. "28 Jan 2027".
function dhakaDate(epochSeconds) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(epochSeconds * 1000));
}

// Removes one expired bonus from wherever the money sits: Main
// Balance first, then active copies oldest-first (a copy reduced to
// $0 closes as stopped). Profit Balance is never touched. If part of
// the bonus is already gone (lost in a Trader Cut, withdrawn), only
// what is actually there is removed — balances never go negative.
// Returns the cents actually removed.
function expireBonus(db, bonus, now) {
  return db.transaction(() => {
    const userId = bonus.user_id;
    const u = db.prepare('SELECT is_showcase, showcase_main_cents FROM users WHERE id=?').get(userId);
    if (!u) { // user already deleted — just close the row
      db.prepare("UPDATE welcome_bonuses SET status='expired',expired_at=? WHERE id=?").run(now, bonus.id);
      return 0;
    }
    const show = u.is_showcase === 1;
    let remaining = bonus.amount_cents;
    let cut = 0;
    // 1) Main Balance first.
    if (show) {
      const take = Math.min(u.showcase_main_cents || 0, remaining);
      if (take > 0) {
        db.prepare('UPDATE users SET showcase_main_cents=showcase_main_cents-? WHERE id=?').run(take, userId);
        remaining -= take; cut += take;
      }
    } else {
      db.prepare('INSERT OR IGNORE INTO balances (user_id) VALUES (?)').run(userId);
      const bal = db.prepare('SELECT main_cents FROM balances WHERE user_id=?').get(userId);
      const take = Math.min(bal.main_cents || 0, remaining);
      if (take > 0) {
        db.prepare('UPDATE balances SET main_cents=main_cents-?,updated_at=unixepoch() WHERE user_id=?').run(take, userId);
        remaining -= take; cut += take;
      }
    }
    // 2) Then active copies, oldest first.
    if (remaining > 0) {
      const copies = db.prepare("SELECT id, trader_id, amount_cents FROM copies WHERE user_id=? AND status='active' ORDER BY id").all(userId);
      for (const cp of copies) {
        if (remaining <= 0) break;
        const take = Math.min(cp.amount_cents, remaining);
        if (take <= 0) continue;
        const newAmt = cp.amount_cents - take;
        if (newAmt <= 0) {
          db.prepare("UPDATE copies SET amount_cents=0,status='stopped',daily_pnl_cents=0,stopped_at=?,updated_at=? WHERE id=?").run(now, now, cp.id);
          db.prepare('UPDATE traders SET followers=CASE WHEN followers>0 THEN followers-1 ELSE 0 END WHERE id=?').run(cp.trader_id);
        } else {
          db.prepare('UPDATE copies SET amount_cents=?,updated_at=? WHERE id=?').run(newAmt, now, cp.id);
        }
        if (show) db.prepare('UPDATE users SET showcase_copy_cents=showcase_copy_cents-? WHERE id=?').run(take, userId);
        else db.prepare('UPDATE balances SET copy_cents=copy_cents-?,updated_at=unixepoch() WHERE user_id=?').run(take, userId);
        remaining -= take; cut += take;
      }
    }
    db.prepare("UPDATE welcome_bonuses SET status='expired',cut_cents=?,expired_at=? WHERE id=?").run(cut, now, bonus.id);
    if (cut > 0) {
      if (!show) {
        db.prepare('INSERT INTO transactions (user_id,type,amount_cents,fee_cents,net_cents,direction,status,reason,formula) VALUES (?,?,?,0,?,?,?,?,?)')
          .run(userId, 'bonus_expired', cut, -cut, 'out', 'completed',
            `Welcome bonus expired — $${H.fmtC(cut)} removed after 1.5 months; your profit stays in Profit Balance`,
            `Bonus -$${H.fmtC(cut)} (Main / Copy Invested); Profit Balance untouched`);
      }
      db.prepare("INSERT INTO notifications (user_id,title,message,type,action_url,action_label) VALUES (?,?,?,?,?,?)")
        .run(userId, 'Welcome Bonus Expired',
          `Your $${H.fmtC(bonus.amount_cents)} welcome bonus period (1.5 months) has ended, so $${H.fmtC(cut)} has been removed from your account. Your earned profit stays in your Profit Balance. Deposit $${H.fmtC(ACTIVATION_DEPOSIT_CENTS)} to activate your account, keep copy trading and unlock profit withdrawal.`,
          'warning', '/deposit', 'Deposit Now →');
    }
    return cut;
  })();
}

// Scheduler job (autoProfit tick, every 5 minutes): expires due
// bonuses and sends the 3-days-before warning, in both databases.
// Each bonus is handled in its own transaction; one bad row never
// blocks the rest. Returns {expired, warned}.
function processWelcomeBonuses(nowEpoch) {
  const now = nowEpoch || Math.floor(Date.now() / 1000);
  let expired = 0, warned = 0;
  for (const db of [getMainDb(), getShowcaseDb()]) {
    const due = db.prepare("SELECT * FROM welcome_bonuses WHERE status='active' AND expires_at<=? ORDER BY expires_at").all(now);
    for (const bonus of due) {
      try { expireBonus(db, bonus, now); expired++; }
      catch (e) { console.error('[welcome-bonus] expire failed:', e.message); }
    }
    const warnDue = db.prepare("SELECT * FROM welcome_bonuses WHERE status='active' AND warned_at IS NULL AND expires_at>? AND expires_at<=?").all(now, now + WARN_BEFORE_SECONDS);
    for (const bonus of warnDue) {
      try {
        db.transaction(() => {
          db.prepare('UPDATE welcome_bonuses SET warned_at=? WHERE id=?').run(now, bonus.id);
          db.prepare("INSERT INTO notifications (user_id,title,message,type,action_url,action_label) VALUES (?,?,?,?,?,?)")
            .run(bonus.user_id, 'Welcome Bonus Expiring Soon',
              `Your $${H.fmtC(bonus.amount_cents)} welcome bonus will be removed on ${dhakaDate(bonus.expires_at)} (1.5 months after KYC approval). Your earned profit will stay in your Profit Balance. Deposit $${H.fmtC(ACTIVATION_DEPOSIT_CENTS)} to activate your account and keep copy trading.`,
              'warning', '/deposit', 'Deposit Now →');
        })();
        warned++;
      } catch (e) { console.error('[welcome-bonus] warn failed:', e.message); }
    }
  }
  return { expired, warned };
}

module.exports = { recordWelcomeBonus, processWelcomeBonuses, isAccountActivated, BONUS_DAYS, ACTIVATION_DEPOSIT_CENTS };
