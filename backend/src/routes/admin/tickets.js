// routes/admin/tickets.js — admin side of support tickets.
// GET / lists all tickets with user name/username, newest first. GET /:id
// returns one ticket with its message thread. POST /:id/reply adds an
// admin message (and marks the ticket 'answered'). PUT /:id/status
// closes or reopens a ticket.
// Rule: closed tickets disappear from the USER's ticket list but stay
// visible here, so the admin can reopen them.
// Showcase tickets (v128.43): showcase accounts live in the separate
// showcase DB, so their tickets do too — they never showed in admin
// before. The list merges both DBs (each row flagged is_showcase,
// shown with a SHOWCASE badge), and view/reply/status route to the
// right DB via is_showcase — same pattern as showcase KYC (v128.15).
// Admin notifications always live in the main DB.
const router = require('express').Router();
const { getMainDb, getShowcaseDb } = require('../../models/database');
const { authAdmin } = require('../../middleware/auth');
const { markAdminNotifRead } = require('../../services/moneyHelpers');

function ticketDb(isShowcase) { return isShowcase ? getShowcaseDb() : getMainDb(); }
function isScFlag(v) { return v === true || v === 1 || v === '1' || v === 'true'; }
function notifTypes(isShowcase) {
  return isShowcase ? ['showcase_ticket', 'showcase_ticket_reply'] : ['ticket', 'ticket_reply'];
}

// GET / — all support tickets (real + showcase) with user
// name/username, newest first. Each row carries is_showcase.
router.get('/', authAdmin, (req,res)=>{
  const {status,limit=50,offset=0}=req.query;
  const fetch=(db,isShowcase)=>{
    let q=`SELECT t.*,u.full_name,u.username,${isShowcase} AS is_showcase FROM support_tickets t JOIN users u ON t.user_id=u.id`;
    const p=[];
    if(status){q+=` WHERE t.status=?`;p.push(status);}
    q+=` ORDER BY t.updated_at DESC LIMIT ?`;
    p.push(parseInt(limit)+parseInt(offset));
    return db.prepare(q).all(...p);
  };
  const rows=[...fetch(getMainDb(),0),...fetch(getShowcaseDb(),1)]
    .sort((a,b)=>b.updated_at-a.updated_at)
    .slice(parseInt(offset),parseInt(offset)+parseInt(limit));
  res.json(rows);
});

// GET /:id?is_showcase=1 — one ticket with its full message thread.
router.get('/:id', authAdmin, (req,res)=>{
  const isShowcase=isScFlag(req.query.is_showcase);
  const db=ticketDb(isShowcase);
  const ticket=db.prepare('SELECT t.*,u.full_name,u.username,u.email FROM support_tickets t JOIN users u ON t.user_id=u.id WHERE t.id=?').get(req.params.id);
  if(!ticket) return res.status(404).json({error:'Ticket not found'});
  const messages=db.prepare('SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY created_at').all(ticket.id);
  res.json({...ticket,is_showcase:isShowcase?1:0,messages});
});

// POST /:id/reply — adds an admin message and marks the ticket
// 'answered'. Body: message, is_showcase. The user notification goes
// into the ticket's own DB so the user sees it; the admin bell rows
// are cleared from the main DB.
router.post('/:id/reply', authAdmin, (req,res)=>{
  const {message}=req.body;
  if(!message) return res.status(400).json({error:'Message required'});
  const isShowcase=isScFlag(req.body.is_showcase);
  const db=ticketDb(isShowcase);
  const ticket=db.prepare('SELECT * FROM support_tickets WHERE id=?').get(req.params.id);
  if(!ticket) return res.status(404).json({error:'Ticket not found'});
  db.prepare('INSERT INTO ticket_messages (ticket_id,sender_type,sender_id,message) VALUES (?,?,?,?)').run(ticket.id,'admin',req.adminId,message);
  db.prepare(`UPDATE support_tickets SET status='answered',updated_at=unixepoch() WHERE id=?`).run(ticket.id);
  db.prepare('INSERT INTO notifications (user_id,title,message,type,action_url) VALUES (?,?,?,?,?)')
    .run(ticket.user_id,`Support reply: ${ticket.subject}`,message.substring(0,100),'info',`/support/${ticket.id}`);
  markAdminNotifRead(getMainDb(),notifTypes(isShowcase),ticket.id);
  res.json({success:true});
});

// PUT /:id/status — closes or reopens a ticket (status 'closed' or
// 'open'). Body: status, is_showcase.
router.put('/:id/status', authAdmin, (req,res)=>{
  const {status}=req.body;
  if(!['open','answered','closed'].includes(status)) return res.status(400).json({error:'Invalid status'});
  const isShowcase=isScFlag(req.body.is_showcase);
  const db=ticketDb(isShowcase);
  const r=db.prepare('UPDATE support_tickets SET status=?,updated_at=unixepoch() WHERE id=?').run(status,req.params.id);
  if(!r.changes) return res.status(404).json({error:'Ticket not found'});
  if(status==='closed') markAdminNotifRead(getMainDb(),notifTypes(isShowcase),parseInt(req.params.id));
  res.json({success:true});
});

module.exports = router;
