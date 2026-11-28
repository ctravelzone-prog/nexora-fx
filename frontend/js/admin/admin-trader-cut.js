// admin-trader-cut.js — Trader Cut page (v128.28): the admin sees how
// much $ is copied to each trader in total, and can cut a trader at
// -100%. Cutting closes every active copy on that trader — the full
// copied amount is lost (nothing returns to Main Balance), Trade
// History shows -$X, the trader's plan is deleted, the trader is
// banned from Nexora, and the affected users get a notification plus a
// 72-hour dashboard notice. The real $ cut shows as Company Profit.
AdminPages.traderCut=async function(){
  const d=await adminApi.getTraderCut();
  AdminPages._cutData=d;
  const f=utils.fmtMoney;
  const rows=d.traders.map(t=>{
    const action=t.alreadyCut?'<span class="badge badge-red">Cut</span>'
      :(!t.users?'<span class="badge">No copies</span>'
      :'<button onclick="AdminPages._cutTrader('+t.id+')" class="text-sm rounded-xl px-4 py-2 font-semibold text-white" style="background:#DC2626;white-space:nowrap">Cut — 100% Loss</button>');
    const shown=(t.copiers||[]).slice(0,3);
    const more=(t.copiers||[]).length-shown.length;
    const copiers=shown.map(c=>'<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;padding:2px 0;white-space:nowrap"><span style="overflow:hidden;text-overflow:ellipsis;min-width:0">'+c.username+' '+AdminPages._copierBadge(c.is_showcase)+'</span><b style="white-space:nowrap">'+f(c.amount_cents)+'</b></div>').join('')+(more>0?'<div style="font-size:11px;color:var(--muted)">+'+more+' more</div>':'');
    return '<tr><td style="vertical-align:top"><div style="display:flex;align-items:center;gap:8px">'+utils.avatar(t.name||'',t.avatar,32)+'<div><b>'+t.name+'</b><div style="font-size:11px;color:var(--muted)">@'+(t.username||'')+'</div></div></div></td>'
      +'<td style="font-weight:800;vertical-align:top">'+f(t.realTotalCents)+'<div style="font-size:11px;color:var(--muted);font-weight:400">'+t.realUsers+' user'+(t.realUsers===1?'':'s')+'</div></td>'
      +'<td style="vertical-align:top">'+f(t.showcaseTotalCents)+'<div style="font-size:11px;color:var(--muted)">'+t.showcaseUsers+' user'+(t.showcaseUsers===1?'':'s')+'</div></td>'
      +'<td style="font-weight:800;vertical-align:top">'+f(t.totalCents)+'</td>'
      +'<td class="cut-copiers">'+copiers+'</td>'
      +'<td style="vertical-align:top">'+action+'</td></tr>';
  }).join('');
  const hist=d.cuts.map(c=>{
    return '<tr><td style="font-size:12px">'+utils.fmtDate(c.created_at)+'</td><td><b>'+c.trader_name+'</b></td>'
      +'<td style="font-weight:800;color:#16A34A">'+f(c.real_cut_cents)+'</td>'
      +'<td>'+f(c.showcase_cut_cents)+'</td>'
      +'<td>'+f(c.custom_balance_cents)+'</td>'
      +'<td>'+c.activeNotices+' active</td>'
      +'<td>'+(c.activeNotices?'<button onclick="AdminPages._delCutNotices('+c.id+')" class="btn-secondary text-sm" style="width:auto;padding:6px 12px;white-space:nowrap">Remove Notice</button>':'<span style="font-size:12px;color:var(--muted)">expired</span>')+'</td></tr>';
  }).join('');
  AdminComponents.layout(
    '<style>.cut-table{width:100%}.cut-stats{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;max-width:640px}.cut-copiers{vertical-align:top;min-width:200px;max-width:280px}@media(max-width:768px){.cut-table th,.cut-table td{padding:6px!important}.cut-copiers{min-width:170px;max-width:230px}}@media(max-width:480px){.cut-stats{grid-template-columns:1fr}}</style>'
    +'<div class="flex items-center gap-3 mb-4"><h2 class="font-bold text-lg">Trader Cut</h2><span class="badge badge-red">-100% Loss</span></div>'
    +'<p class="text-sm text-gray-500 mb-4" style="max-width:640px">Cut a trader and every user copying them loses the FULL copied amount that day — the principal is lost, nothing returns to Main Balance. The trader\'s plan is deleted and the trader is banned from Nexora. Affected users get a notification and a 72-hour dashboard notice.</p>'
    +'<div class="cut-stats">'
    +'<div class="card"><div style="font-size:12px;color:var(--muted)">COMPANY PROFIT FROM CUTS</div><div style="font-size:24px;font-weight:800;color:#16A34A">'+f(d.companyProfitCents)+'</div><div style="font-size:12px;color:var(--muted)">Real $ cut from users, all time</div></div>'
    +'<div class="card"><div style="font-size:12px;color:var(--muted)">TOTAL CUTS</div><div style="font-size:24px;font-weight:800">'+d.cuts.length+'</div><div style="font-size:12px;color:var(--muted)">Traders cut at -100%</div></div>'
    +'</div>'
    +'<div class="card mb-4"><h3 class="font-bold mb-3">Traders — Total Copied</h3>'
    +'<div style="overflow-x:auto"><table class="cut-table text-sm"><thead><tr><th style="text-align:left;padding:8px">Trader</th><th style="text-align:left;padding:8px">Copied (Real)</th><th style="text-align:left;padding:8px">Copied (Showcase)</th><th style="text-align:left;padding:8px">Total</th><th style="text-align:left;padding:8px">Copied by</th><th style="text-align:left;padding:8px">Action</th></tr></thead><tbody>'+rows+'</tbody></table></div></div>'
    +(d.cuts.length?'<div class="card"><h3 class="font-bold mb-3">Cut History</h3>'
    +'<div style="overflow-x:auto"><table class="cut-table text-sm"><thead><tr><th style="text-align:left;padding:8px">Date</th><th style="text-align:left;padding:8px">Trader</th><th style="text-align:left;padding:8px">Real $ Cut</th><th style="text-align:left;padding:8px">Showcase $ Cut</th><th style="text-align:left;padding:8px">Balance Shown</th><th style="text-align:left;padding:8px">72h Notice</th><th style="text-align:left;padding:8px"></th></tr></thead><tbody>'+hist+'</tbody></table></div></div>':'')
    ,'Trader Cut');
};

// Small Real / Showcase badge for a copier row (v128.30).
AdminPages._copierBadge=function(isShowcase){
  return isShowcase
    ?'<span style="display:inline-block;font-size:10px;font-weight:700;color:#92400E;background:#FEF3C7;border:1px solid #FDE68A;border-radius:999px;padding:1px 7px;vertical-align:1px">SHOWCASE</span>'
    :'<span style="display:inline-block;font-size:10px;font-weight:700;color:#166534;background:#DCFCE7;border:1px solid #BBF7D0;border-radius:999px;padding:1px 7px;vertical-align:1px">REAL</span>';
};

// Opens the Cut modal (v128.28, user list v128.30): shows who copied
// this trader (each user with a Real/Showcase badge and amount), the
// real + showcase totals separately, a custom balance to display in
// the user notice, and the 72h notice text. One click on the red
// button executes the cut — there is no undo.
AdminPages._cutTrader=function(id){
  const t=AdminPages._cutData.traders.find(x=>x.id===id);
  if(!t) return;
  const f=utils.fmtMoney;
  const totalDollars=(t.totalCents/100).toFixed(2);
  const copierRows=(t.copiers||[]).map(c=>'<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:6px 0;border-bottom:1px solid #FEE2E2"><span>'+c.username+' '+AdminPages._copierBadge(c.is_showcase)+'</span><b>'+f(c.amount_cents)+'</b></div>').join('');
  utils.showModal('<div class="modal"><h2 class="font-bold mb-3" style="color:#DC2626">Cut '+t.name+' — 100% Loss?</h2>'
    +'<div class="card mb-3" style="background:#FEF2F2;border:1px solid #FECACA"><div class="text-sm"><b>'+t.users+' user'+(t.users===1?'':'s')+'</b> will lose their full copy.</div>'
    +'<div class="text-sm mt-1">Real balance: <b>'+f(t.realTotalCents)+'</b> ('+t.realUsers+' user'+(t.realUsers===1?'':'s')+') · Showcase balance: <b>'+f(t.showcaseTotalCents)+'</b> ('+t.showcaseUsers+' user'+(t.showcaseUsers===1?'':'s')+')</div>'
    +'<div class="text-sm mt-1">Principal is LOST — nothing returns to Main Balance. Trade History shows -100%. The trader\'s plan is deleted and the trader is banned from Nexora.</div>'
    +(copierRows?'<div class="mt-2"><div style="font-size:11px;font-weight:700;color:#991B1B;letter-spacing:.04em;margin-bottom:2px">COPIED BY</div>'+copierRows+'</div>':'')
    +'</div>'
    +'<label class="input-label">Custom Balance to Show ($) — the total shown in the user notice</label><input id="cut-cb" type="number" min="0" step="0.01" class="input-field mb-3" value="'+totalDollars+'">'
    +'<label class="input-label">Dashboard Notice (shown to affected users for 72 hours)</label><textarea id="cut-nt" rows="3" class="input-field mb-3">⚠️ '+t.name+' lost 100% of its balance and has been banned from Nexora FX. We are working hard to recover your lost balance as quickly as possible, and we will add a new top trader for you very soon.</textarea>'
    +'<div id="cut-e" class="alert-danger hidden mb-2"></div>'
    +'<div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button onclick="AdminPages._doCutTrader('+t.id+')" class="flex-1 text-white font-semibold rounded-xl px-4 py-2" style="background:#DC2626">Cut Trader — 100% Loss</button></div></div>');
};

// Executes the cut, then reloads the page with the new totals.
AdminPages._doCutTrader=async function(id){
  const e=document.getElementById('cut-e');
  try{
    const cb=parseFloat(document.getElementById('cut-cb').value||'0');
    const nt=document.getElementById('cut-nt').value;
    const r=await adminApi.cutTrader(id,{custom_balance_cents:Math.round(cb*100),notice_text:nt});
    utils.closeModal();
    utils.toast('Trader cut — '+r.settled+' user'+(r.settled===1?'':'s')+' lost '+utils.fmtMoney(r.realCutCents)+' real.','success');
    AdminPages.traderCut();
  }catch(ex){e.textContent=ex.message;e.classList.remove('hidden');}
};

// Removes the 72h dashboard notice of one cut early (all its users).
AdminPages._delCutNotices=async function(cutId){
  if(!utils.confirm('Remove the 72-hour dashboard notice for this cut?'))return;
  try{await adminApi.deleteCutNotices(cutId);utils.toast('Notice removed.','success');AdminPages.traderCut();}
  catch(e){utils.toast(e.message,'error');}
};
