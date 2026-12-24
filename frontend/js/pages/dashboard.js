/*
 * dashboard.js — Dashboard page for Nexora FX.
 *
 * Loads the user's balances and copies, then renders the dashboard
 * through Pages._db (dashboard-html.js) and starts the live chart.
 *
 * Key function:
 * - Pages.dashboard — GET /api/user/me for balances, api.getMyCopies
 *   for copies, api.getTransactions for pending requests; renders the
 *   dashboard and loads the TradingView chart after a short delay.
 *
 * Rules: money is integer cents; display via utils.fmtMoney. Total
 * Value is Main + Copy + Profit. Daily PnL is the sum of each copy's
 * daily PnL (profit is earned on Copy Invested only). Showcase
 * accounts (is_showcase=1) show DISPLAY balances set by the admin.
 * Gotcha: the ?v= cache version in script tags must be bumped on every
 * release, or browsers may serve stale code.
 */
// Dashboard page. Loads balances, copies and pending requests, then
// renders the dashboard and starts the live TradingView chart.
Pages.dashboard=async function(){
  document.getElementById('app').innerHTML='<div class="with-sidebar"><div class="page-header"><div class="spinner page-loader"></div></div></div>';
  try{
    var me=await api.getMe();
    var copies=await api.getMyCopies().catch(function(){return[];});
    // Pending deposit/withdraw requests, shown in the approval strip.
    var pending=(await api.getTransactions({limit:100}).catch(function(){return[];})).filter(function(x){return x.status==='pending';});
    // Active campaign banner (v128.26): null when no campaign is live.
    var campaign=null;
    try{var campRes=await api.getActiveCampaign();campaign=campRes&&campRes.campaign?campRes.campaign:null;}catch(e){campaign=null;}
    // Trader Cut notices (v128.28): the 72-hour banned-trader notices
    // for this user. Empty when none are active.
    var cutNotices=[],userNotices=[];
    try{var cutRes=await api.getCutNotices();cutNotices=cutRes&&cutRes.notices?cutRes.notices:[];userNotices=cutRes&&cutRes.user_notices?cutRes.user_notices:[];}catch(e){cutNotices=[];userNotices=[];}
    App.state.user=me.user;App.state.balance=me.balance;
    var b=me.balance,u=me.user;
    // Total Value is Main + Copy + Profit (all integer cents).
    var total=b.main_cents+b.copy_cents+b.profit_cents;
    var dailyPnl=copies.reduce(function(a,c){return a+c.daily_pnl_cents;},0);
    // KYC is on when the admin enabled it, or this user was asked for it.
    var kycEnabled=(App.state.settings&&App.state.settings.kyc_enabled==='1')||u.kyc_requested===1||u.kyc_requested==='1';
    var mPct=total>0?Math.round(b.main_cents/total*100):0;
    var cPct=total>0?Math.round(b.copy_cents/total*100):0;
    Components.layout(
      Pages._db(b,u,dailyPnl,total,mPct,cPct,copies,kycEnabled&&u.kyc_status!=='approved',pending,campaign,cutNotices,userNotices),
      'Dashboard','Here is your account overview for today.'
    );
    // Load the chart after render, so its container exists first.
    setTimeout(function(){if(Pages._loadTvChart)Pages._loadTvChart();},150);
    // Start the campaign countdown, so the banner ticks live.
    if(campaign&&!Pages._campaignDismissed(campaign.id))Pages._startCampaignCountdown(campaign.end_at);
  }catch(e){document.getElementById('app').innerHTML='<p style="padding:32px;color:var(--red)">'+e.message+'</p>';}
};

// Campaign banner helpers (v128.26, dismiss fixed v128.29): dismiss is
// remembered per campaign in sessionStorage, so a dismissed banner
// stays hidden only for THIS visit — it shows again on the next login
// (a new tab/session). Before v128.29 it used localStorage, so one
// close hid the offer forever. The countdown ticks every second and
// stops when the offer ends.
Pages._campaignDismissed=function(id){
  try{var list=JSON.parse(sessionStorage.getItem('nx_dismissed_campaigns')||'[]');return list.indexOf(id)>=0;}catch(e){return false;}
};
Pages._dismissCampaign=function(id){
  try{var list=JSON.parse(sessionStorage.getItem('nx_dismissed_campaigns')||'[]');if(list.indexOf(id)<0)list.push(id);sessionStorage.setItem('nx_dismissed_campaigns',JSON.stringify(list));}catch(e){}
  var el=document.getElementById('camp-banner');if(el)el.style.display='none';
};
Pages._startCampaignCountdown=function(endAt){
  var end=endAt*1000;
  var pad=function(n){return String(n).padStart(2,'0');};
  var tick=function(){
    var diff=Math.max(0,end-Date.now());
    var d=Math.floor(diff/86400000),h=Math.floor(diff/3600000)%24,m=Math.floor(diff/60000)%60,s=Math.floor(diff/1000)%60;
    var set=function(id,v){var el=document.getElementById(id);if(el)el.textContent=v;};
    set('camp-cd-d',d);set('camp-cd-h',pad(h));set('camp-cd-m',pad(m));set('camp-cd-s',pad(s));
    if(diff<=0&&Pages._campTimer){clearInterval(Pages._campTimer);Pages._campTimer=null;}
  };
  if(Pages._campTimer)clearInterval(Pages._campTimer);
  tick();Pages._campTimer=setInterval(tick,1000);
};
