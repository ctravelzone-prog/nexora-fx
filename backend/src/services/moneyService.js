// services/moneyService.js — deposit approval and referral payout.
// applyDeposit: an admin-approved deposit credits the user's Main Balance
// (and marks the pending History row completed), sets the user's
// first_deposit_at on their first deposit, and pays the referrer.
// payRef: pays the referrer a one-time 4% of the referred user's FIRST
// deposit only (never on later deposits, never on profit) and records it
// in referrals.
// Rule: all money is integer cents. The deposit itself is submitted by
// the user in routes/deposit.js; this file only settles it.
const { getDb, getMainDb } = require('../models/database');
const H = require('./moneyHelpers');

// Pays the referrer once, on the user's FIRST deposit only: 4% of the
// deposit, added to the referrer's REFERRAL balance (not Profit — the
// user moves it to Profit with the transfer option when they want it),
// with the referrals row marked 'paid'. Does nothing when there is no
// referrer or the referral was already paid.
function payRef(userId, depCents, db, s) {
  const ref = db.prepare(`SELECT * FROM referrals WHERE referred_user_id=? AND status='pending'`).get(userId);
  if (!ref) return;
  const c = Math.floor(depCents * s.referralBp / 10000);
  db.prepare(`UPDATE referrals SET deposit_amount_cents=?,commission_cents=?,status='paid',paid_at=unixepoch() WHERE id=?`).run(depCents, c, ref.id);
  H.getOrCreateBalance(ref.referrer_user_id);
  db.prepare('UPDATE balances SET referral_cents=referral_cents+?,updated_at=unixepoch() WHERE user_id=?').run(c, ref.referrer_user_id);
  db.prepare('INSERT INTO transactions (user_id,type,amount_cents,fee_cents,net_cents,direction,status,reason,formula) VALUES (?,?,?,0,?,?,?,?,?)')
    .run(ref.referrer_user_id, 'referral_commission', c, c, 'in', 'completed', 'Referral commission — 4% of deposit', `Referral += 4% x $${H.fmtC(depCents)} = $${H.fmtC(c)} (transfer to Profit when you like)`);
  db.prepare('INSERT INTO notifications (user_id,title,message,type) VALUES (?,?,?,?)')
    .run(ref.referrer_user_id, 'Referral commission', `You earned $${H.fmtC(c)} referral commission (4% of a $${H.fmtC(depCents)} deposit). It is in your Referral Bonus — transfer it to Profit whenever you like.`, 'success');
}

// Approves a pending deposit: sets first_deposit_at on the user's first
// deposit, adds the amount to Main Balance, marks the deposits row
// 'approved', marks the pending History row completed (or inserts one
// for deposits submitted before pending rows existed), then pays the
// referrer via payRef.
// Showcase deposit: the money is DISPLAY money — it goes to the user's
// showcase_main_cents (never a balances row, never the admin totals).
// No referral is paid (showcase users have no referrer in the main DB).
// The admin notification goes to the MAIN DB (the admin bell reads it)
// with reference_type 'showcase_deposit' so its id cannot collide with
// a real deposit's id. The user notification stays in the showcase DB.
function applyDeposit(userId, depositId, amountCents, approverId) {
  const db = getDb(), s = H.getMoneySettings();
  const u = db.prepare('SELECT is_showcase FROM users WHERE id=?').get(userId);
  if (u && u.is_showcase === 1) {
    return db.transaction(() => {
      db.prepare('UPDATE users SET showcase_main_cents=showcase_main_cents+? WHERE id=?').run(amountCents, userId);
      db.prepare(`UPDATE deposits SET status='approved',approved_by=?,approved_at=unixepoch(),updated_at=unixepoch() WHERE id=?`).run(approverId, depositId);
      const upd = db.prepare(`UPDATE transactions SET status='completed' WHERE reference=?`).run(`DEP-${depositId}`);
      if (!upd.changes) {
        db.prepare('INSERT INTO transactions (user_id,type,amount_cents,fee_cents,net_cents,direction,status,reference,reason,formula) VALUES (?,?,?,0,?,?,?,?,?,?)')
          .run(userId, 'deposit', amountCents, amountCents, 'in', 'completed', `DEP-${depositId}`, 'Deposit approved', `Showcase Main += $${H.fmtC(amountCents)}`);
      }
      H.createAdminNotif(getMainDb(), 'deposit', `Deposit approved $${H.fmtC(amountCents)}`, depositId, 'showcase_deposit', 'deposits');
      db.prepare('INSERT INTO notifications (user_id,title,message,type) VALUES (?,?,?,?)')
        .run(userId, 'Deposit approved', `Your deposit of $${H.fmtC(amountCents)} has been approved and added to your Main Balance.`, 'success');
    })();
  }
  return db.transaction(() => {
    H.getOrCreateBalance(userId);
    db.prepare('UPDATE balances SET main_cents=main_cents+?,total_deposited_cents=total_deposited_cents+?,first_deposit_at=COALESCE(first_deposit_at,unixepoch()),updated_at=unixepoch() WHERE user_id=?')
      .run(amountCents, amountCents, userId);
    db.prepare(`UPDATE deposits SET status='approved',approved_by=?,approved_at=unixepoch(),updated_at=unixepoch() WHERE id=?`).run(approverId, depositId);
    // The pending row was created at submit time — flip it to completed.
    // Fall back to INSERT for deposits submitted before this change.
    const upd = db.prepare(`UPDATE transactions SET status='completed' WHERE reference=?`).run(`DEP-${depositId}`);
    if (!upd.changes) {
      db.prepare('INSERT INTO transactions (user_id,type,amount_cents,fee_cents,net_cents,direction,status,reference,reason,formula) VALUES (?,?,?,0,?,?,?,?,?,?)')
        .run(userId, 'deposit', amountCents, amountCents, 'in', 'completed', `DEP-${depositId}`, 'Deposit approved', `Main += $${H.fmtC(amountCents)}`);
    }
    payRef(userId, amountCents, db, s);
    H.createAdminNotif(db, 'deposit', `Deposit approved $${H.fmtC(amountCents)}`, depositId, 'deposit', 'deposits');
    // The user must see this on their dashboard bell right away.
    db.prepare('INSERT INTO notifications (user_id,title,message,type) VALUES (?,?,?,?)')
      .run(userId, 'Deposit approved', `Your deposit of $${H.fmtC(amountCents)} has been approved and added to your Main Balance.`, 'success');
    // Deposit-conditioned notice (v128.57): reaching the required total
    // deposited removes the pinned notice and lifts the withdraw block.
    try {
      const bal = db.prepare('SELECT total_deposited_cents FROM balances WHERE user_id=?').get(userId);
      const done = getMainDb().prepare('SELECT id FROM user_notices WHERE user_id=? AND min_deposit_cents IS NOT NULL AND min_deposit_cents<=?')
        .all(userId, bal ? bal.total_deposited_cents : 0);
      if (done.length) {
        for (const n of done) getMainDb().prepare('DELETE FROM user_notices WHERE id=?').run(n.id);
        try { db.prepare("DELETE FROM user_blocks WHERE user_id=? AND kind='withdraw'").run(userId); } catch (_) {}
        db.prepare('INSERT INTO notifications (user_id,title,message,type) VALUES (?,?,?,?)')
          .run(userId, 'Account Reactivated - Nexora FX', 'Your required deposit has been completed. The restriction notice has been removed and withdrawals are now enabled on your account.', 'success');
      }
    } catch (_) {}
  })();
}

module.exports = { applyDeposit };
