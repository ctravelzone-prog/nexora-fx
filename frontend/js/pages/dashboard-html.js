/*
 * dashboard-html.js — Dashboard HTML, part 1 (Nexora FX).
 *
 * Builds the top half of the dashboard markup: the KYC banner, the
 * welcome row, the pending-approval strip, the Total Value band with
 * Daily PnL, and the Balance Breakdown (Main + Copy = Total).
 *
 * Key function:
 * - Pages._db(b, u, dailyPnl, total, mPct, cPct, copies, kycNeeded,
 *   pending) — returns the HTML string; the second half comes from
 *   Pages._db2 in dashboard-html2.js.
 *
 * Rules: money is integer cents; display via utils.fmtMoney. Balances
 * come from GET /api/user/me. Daily PnL is earned on Copy Invested only;
 * withdrawal is from Main Balance only. Showcase accounts
 * (is_showcase=1) show DISPLAY balances set by the admin.
 * Gotcha: the ?v= cache version in script tags must be bumped on every
 * release, or browsers may serve stale code.
 * Note: this file uses CRLF line endings — preserve them on every edit.
 */
// Dashboard HTML, part 1: KYC banner, welcome row, pending strip,
// Total Value band and Balance Breakdown. See the header for details.
Pages._db=function(b,u,dailyPnl,total,mPct,cPct,copies,kycNeeded,pending,campaign,cutNotices,userNotices){
  var f=utils.fmtMoney, html='';
  if(kycNeeded) html+='<div class="kyc-banner"><div class="kb-icon"><svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10Z"/></svg></div><div class="kb-body" style="flex:1"><h4>KYC Not Verified — action needed</h4><p>Complete KYC to unlock withdrawals.</p></div><button class="btn-kyc" onclick="App.navigate(\'/kyc\')">Complete KYC →</button></div>';
  html+='<div class="dash-welcome">'+utils.avatar(u.full_name||'',u.profile_photo,46)+'<div class="wc-text"><b>Welcome, '+u.username+'</b><span style="color:var(--muted);font-size:13px">Here is your account overview for today.</span></div><div class="head-actions"><button class="head-btn" onclick="App.navigate(\'/promotion\')">⭐ Promotion</button><button class="head-btn" onclick="App.navigate(\'/news\')">📰 News</button></div></div>';
  // Campaign banner (v128.26): the active admin campaign, unless the
  // user dismissed this one. Sits right under the welcome row.
  if(campaign&&!Pages._campaignDismissed(campaign.id)) html+=Pages._campaignBanner(campaign);
  // Trader Cut notices (v128.28): a banned trader's 72-hour notice.
  // NOT dismissible — the owner wants every affected user to see it
  // for the full 72 hours. Sits right under the campaign banner.
  html+=Pages._cmeHolidayBanner();
  if(userNotices&&userNotices.length) html+=Pages._userNoticeBanner(userNotices);
  if(cutNotices&&cutNotices.length) html+=Pages._cutNoticeBanner(cutNotices);
  if(pending&&pending.length) html+='<div class="card" style="padding:14px 16px;margin-bottom:16px;border:1px solid #FED7AA;background:#FFFBEB"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span style="font-size:16px">\u23f3</span><b style="font-size:14px">Pending Approval</b><span style="font-size:12px;color:var(--muted)">'+pending.length+' request'+(pending.length>1?'s':'')+' awaiting approval</span><button onclick="App.navigate(\'/history\')" style="margin-left:auto;background:none;border:none;color:#EA580C;font-weight:700;font-size:12px;cursor:pointer;font-family:inherit">View History \u2192</button></div>'+pending.map(function(x){return '<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;padding-top:8px"><span>'+(x.type==='deposit'?'\u2193 Deposit':(x.type||'').indexOf('withdraw')===0?'\u2191 Withdraw':(x.type||'').replace(/_/g,' '))+' \u00b7 '+utils.fmtDate(x.created_at)+'</span><span style="font-weight:800;color:'+(x.direction==='in'?'var(--green-d)':'var(--red)')+'">'+(x.direction==='in'?'+':'-')+utils.fmtMoney(x.amount_cents)+'</span></div>';}).join('')+'</div>';
  html+='<div class="value-band"><div class="vb-top"><div class="vb-main"><div class="vb-total"><small>TOTAL VALUE</small><div class="amt">'+f(total)+'<span class="unit"> USD</span></div></div>';
  html+='<div class="daily-pnl'+(dailyPnl<0?' neg':'')+'" style="margin-top:10px"><span>Daily PnL</span> <span>'+(dailyPnl>=0?'+':'')+f(dailyPnl)+'</span><span class="dp-date"> · Today</span></div></div>';
  html+='<div class="vb-actions"><button class="vb-btn vb-btn-w" onclick="App.navigate(\'/withdraw\')">↑ Withdraw<small style="display:block;font-size:10px;opacity:.7;margin-top:2px">Bep20 USDT</small></button><button class="vb-btn vb-btn-d" onclick="App.navigate(\'/deposit\')">↓ Deposit<small style="display:block;font-size:10px;opacity:.8;margin-top:2px">Binance Pay · USDT</small></button></div></div>';
  html+='<div class="vb-divider"></div><div class="vb-stats"><div class="vb-stat"><small>MAIN BALANCE · AVAILABLE</small><span class="vb-amt">'+f(b.main_cents)+'</span><span class="vb-sub">Withdraw from here only</span></div><div class="vb-stat"><small>COPY INVESTED</small><span class="vb-amt orange">'+f(b.copy_cents)+'</span><span class="vb-sub">Profit on this only</span></div><div class="vb-stat"><small>TOTAL PNL</small><span class="vb-amt '+(b.profit_cents>=0?'green':'red')+'">'+f(b.profit_cents)+'</span></div></div>';
  html+='<p class="vb-note">Daily PnL only on <b>'+f(b.copy_cents)+' Copy Invested</b>. <button onclick="App.navigate(\'/copy-trade\')" style="background:none;border:none;color:#FF9A40;font-weight:700;cursor:pointer;font-family:inherit;font-size:12px">Start Copy Trading →</button></p></div>';
  html+='<div class="card" style="padding:20px;margin-bottom:16px"><h3 style="font-size:15px;font-weight:800;color:var(--ink);margin-bottom:10px">Balance Breakdown</h3>';
  html+='<div class="bb-eq"><span class="eq-chip">Main <b>'+f(b.main_cents)+'</b></span><span class="eq-arrow">+</span><span class="eq-chip">Copy <b>'+f(b.copy_cents)+'</b></span><span class="eq-arrow">=</span><span class="eq-chip" style="background:var(--dark2);color:#fff;border-color:var(--dark2)">Total <b>'+f(total)+'</b></span></div>';
  html+='<div class="alloc" style="margin-top:14px"><div class="alloc-bar"><span class="a-main" style="width:'+mPct+'%"></span><span class="a-copy" style="width:'+cPct+'%"></span></div><div class="alloc-legend"><span><b>Main</b> '+f(b.main_cents)+' · '+mPct+'%</span><span><b>Copy</b> '+f(b.copy_cents)+' · '+cPct+'%</span></div></div>';
  html+='</div>';
  return html+Pages._db2(b,u,copies,f);
};

// Campaign banner (v128.26): dark gradient + gold, badge, headline,
// description, live countdown to the end date, Deposit button, and a
// dismiss button. Copy comes from the admin's campaign row.
Pages._campaignBanner=function(c){
  var esc=function(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
  var box='<div style="background:rgba(0,0,0,.35);border:1px solid rgba(251,191,36,.4);border-radius:10px;min-width:52px;padding:7px 4px;text-align:center">';
  var cell=function(id,label){return box+'<div id="'+id+'" style="font-size:19px;font-weight:800;color:#fbbf24">\u2013</div><div style="font-size:9px;letter-spacing:.08em;color:#fdba74">'+label+'</div></div>';};
  return '<div id="camp-banner" style="position:relative;border-radius:16px;overflow:hidden;background:linear-gradient(120deg,#0f0a08 0%,#2a130a 45%,#7c2d12 100%);color:#fff;padding:22px 20px;margin-bottom:16px;box-shadow:0 10px 30px rgba(234,88,12,.25)">'
    +'<button onclick="Pages._dismissCampaign('+c.id+')" style="position:absolute;top:10px;right:12px;background:none;border:none;color:#fcd9b8;font-size:20px;cursor:pointer;line-height:1">\u00d7</button>'
    +'<div style="display:inline-flex;align-items:center;gap:6px;background:#f97316;color:#fff;font-size:11px;font-weight:800;letter-spacing:.08em;padding:5px 10px;border-radius:999px">\uD83D\uDD25 '+esc(c.badge_text)+'</div>'
    +'<h2 style="margin:12px 0 6px;font-size:22px;line-height:1.25;font-weight:800">'+esc(c.headline)+'</h2>'
    +'<p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#fed7aa">'+esc(c.description)+'</p>'
    +'<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center"><div>'
    +'<div style="font-size:10px;letter-spacing:.1em;color:#fdba74;font-weight:700;margin-bottom:5px">OFFER ENDS IN</div>'
    +'<div style="display:flex;gap:6px">'
    +cell('camp-cd-d','DAYS')+cell('camp-cd-h','HOURS')+cell('camp-cd-m','MINS')+cell('camp-cd-s','SECS')
    +'</div></div>'
    +'<button onclick="App.navigate(\'/deposit\')" style="background:#f97316;color:#fff;border:none;font-weight:800;font-size:14px;padding:12px 22px;border-radius:999px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.35)">Deposit Now \u2192</button>'
    +'</div>'
    +'<p style="margin:12px 0 0;font-size:10px;color:#fdba74;opacity:.85">A growth target, not a guarantee. Trading involves risk.</p>'
    +'</div>';
};

// Trader Cut notice banner (v128.28): red banner for a banned
// trader, shown to the affected users for 72 hours. The notice
// text comes from the admin's cut; the custom balance (when set)
// shows as the total balance lost. No dismiss button — it stays
// until it expires.
// Pinned admin warning notice (v128.50): red banner pinned on the
// dashboard until it expires. No dismiss button.

Pages._cmeHolidayBanner=function(){
  var H={'2027-01-01':"New Year's Day",'2027-03-26':'Good Friday','2027-12-24':'Christmas Day (observed)'};
  var d=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Dhaka'}));
  var ds=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  if(!H[ds]) return '';
  return '<div style="background:linear-gradient(135deg,#1a1207,#2a1a08);border:1px solid rgba(255,106,0,.45);border-radius:16px;padding:18px 20px;margin-bottom:16px;color:#fff;text-align:center">'
    +'<div style="font-size:11px;letter-spacing:2px;color:#FFB020;font-weight:800">MARKET CLOSED TODAY</div>'
    +'<div style="font-size:18px;font-weight:800;margin:6px 0">'+H[ds]+' — CME Globex Holiday</div>'
    +'<div style="font-size:13px;color:#d8c9b8">The market is closed today, so there will be no trading and no profit added today. Regular trading resumes on the next trading day.</div>'
    +'<div style="font-size:11px;color:#FF9A40;margin-top:8px;font-weight:700">NEXORA FX</div></div>';
};
Pages._userNoticeBanner=function(notices){
  var esc=function(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
  return notices.map(function(n){
    var until=n.expires_at?new Date(n.expires_at*1000).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
    // Tone by meaning: corrected/good news = green, warning = red.
    var t=(n.title||'').toLowerCase();
    var festive=/happy new year|new year|eid|greeting|celebrat/.test(t);
    var good=/correct|reactivat(ed|ion complete)|approved|success|welcome|bonus|restored|fixed/.test(t)&&!/required|warning|banned|suspend/.test(t);
    var c=festive?{main:'#FF6A00',glow:'rgba(255,106,0,.5)',soft:'rgba(255,106,0,.12)',line:'rgba(255,106,0,.45)',badge:'linear-gradient(90deg,#FF6A00,#FFB020)',label:'\u2726 HAPPY NEW YEAR'}:good?{main:'#22C55E',glow:'rgba(34,197,94,.45)',soft:'rgba(34,197,94,.10)',line:'rgba(34,197,94,.35)',badge:'linear-gradient(90deg,#16A34A,#22C55E)',label:'\u2713 CORRECTED'}:{main:'#F43F5E',glow:'rgba(244,63,94,.45)',soft:'rgba(244,63,94,.10)',line:'rgba(244,63,94,.35)',badge:'linear-gradient(90deg,#E11D48,#F43F5E)',label:'\u26a0 IMPORTANT'};
    return '<div style="position:relative;border-radius:22px;overflow:hidden;margin-bottom:16px;background:radial-gradient(120% 160% at 100% 0%,'+c.soft+' 0%,rgba(0,0,0,0) 55%),linear-gradient(135deg,#0B0F17 0%,#111827 55%,#1A1207 100%);border:1px solid '+c.line+';box-shadow:0 18px 42px rgba(2,6,23,.35),0 0 0 1px rgba(255,255,255,.03) inset">'
      +'<div style="height:4px;background:linear-gradient(90deg,'+c.main+',#FF6A00,#FFB020)"></div>'
      +'<div style="position:absolute;top:-46px;right:-46px;width:150px;height:150px;border-radius:50%;background:'+c.glow+';filter:blur(52px);opacity:.55;pointer-events:none"></div>'
      +'<div style="position:relative;padding:20px 20px 18px">'
      +'<div style="display:flex;align-items:center;gap:11px">'
      +'<div style="width:46px;height:46px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 20px rgba(0,0,0,.35)"><img src="/assets/logo-nx-mark-transparent.png" alt="Nexora FX" style="width:32px;height:32px;object-fit:contain"></div>'
      +'<div style="line-height:1.15"><div style="font-weight:900;font-size:17px;letter-spacing:.03em;color:#fff">NEXORA <span style="color:#FF6A00">FX</span></div>'
      +'<div style="font-size:10px;font-weight:800;letter-spacing:.22em;color:#94A3B8">OFFICIAL NOTICE</div></div>'
      +'<span style="margin-left:auto;background:'+c.badge+';color:#fff;font-size:11px;font-weight:900;letter-spacing:.06em;padding:7px 12px;border-radius:999px;box-shadow:0 8px 20px '+c.glow+'">'+c.label+'</span>'
      +'</div>'
      +'<div style="display:flex;gap:14px;margin-top:18px">'
      +'<div style="flex:0 0 auto;width:52px;height:52px;border-radius:50%;background:'+c.soft+';border:2px solid '+c.main+';color:'+c.main+';display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:900;box-shadow:0 0 24px '+c.glow+'">'+(festive?'\u2726':good?'\u2713':'!')+'</div>'
      +'<div style="min-width:0">'
      +'<div style="font-weight:900;font-size:19px;line-height:1.25;color:#fff">'+esc(n.title)+'</div>'
      +'<p style="margin:8px 0 0;font-size:13.5px;line-height:1.7;color:#CBD5E1;white-space:pre-line">'+esc(n.message).replace(/\*\*([^*]+)\*\*/g,'<strong style="color:#fff">$1</strong>')+'</p>'
      +'</div></div>'
      +'<div style="display:flex;align-items:center;gap:10px;margin-top:18px;padding-top:14px;border-top:1px solid rgba(255,255,255,.10)">'
      +'<img src="/assets/logo-nx-mark-transparent.png" alt="" style="width:26px;height:26px;object-fit:contain">'
      +'<div style="line-height:1.25"><div style="font-size:13px;font-weight:900;color:#fff">Nexora FX Team</div>'
      +'<div style="font-size:11px;color:#94A3B8;font-style:italic">Trade Smarter, Not Harder.</div></div>'
      +(n.min_deposit_cents?'<span style="margin-left:auto;font-size:11px;color:#94A3B8;text-align:right">Pinned until the required<br>deposit is completed</span>':(until?'<span style="margin-left:auto;font-size:11px;color:#94A3B8;text-align:right">Pinned until<br>'+until+'</span>':''))
      +'</div></div></div>';
  }).join('');
};
Pages._cutNoticeBanner=function(notices){
  var esc=function(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
  return notices.map(function(n){
    var until=n.expires_at?new Date(n.expires_at*1000).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
    return '<div style="border-radius:16px;background:#FEF2F2;border:1px solid #FECACA;padding:18px 20px;margin-bottom:16px">'
      +'<div style="display:flex;align-items:center;gap:12px">'+utils.avatar(n.trader_name||'T',n.trader_avatar,44)+'<div><div style="font-weight:800;font-size:15px;color:#991B1B">'+esc(n.trader_name)+'</div><div style="font-size:12px;color:#B91C1C">Trader Banned — 100% Loss</div></div></div>'
      +'<p style="margin:10px 0 0;font-size:13px;line-height:1.5;color:#7F1D1D">'+esc(n.notice_text)+'</p>'
      +(n.custom_balance_cents>0?'<p style="margin:6px 0 0;font-size:13px;color:#7F1D1D">Total balance lost: <b>'+utils.fmtMoney(n.custom_balance_cents)+'</b></p>':'')
      +(until?'<p style="margin:8px 0 0;font-size:11px;color:#9CA3AF">This notice stays visible for 72 hours (until '+until+').</p>':'')
      +'</div>';
  }).join('');
};
