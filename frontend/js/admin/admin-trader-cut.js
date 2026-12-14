// admin-trader-cut.js — Trader Cut page (v128.28, percentage
// v128.42): the admin sees how much $ is copied to each trader in
// total, and can cut a trader at a chosen percentage (1-100%). The
// cut percentage of every active copy is lost, the remaining
// percentage returns to the users' Main Balance at once, Trade
// History shows -$X, the trader's plan is deleted, the trader is
// banned from Nexora, and the affected users get notifications plus a
// 72-hour dashboard notice. The real $ cut shows as Company Profit.
AdminPages.traderCut=async function(){
  const d=await adminApi.getTraderCut();
  AdminPages._cutData=d;
  const f=utils.fmtMoney;
  const rows=d.traders.map(t=>{
    const action=t.alreadyCut?'<span class="badge badge-red">Cut</span>'+(t.parts?'<div style="font-size:11px;color:var(--muted);margin-top:4px">'+t.parts.done+'/'+t.parts.total+' loss parts landed</div>':'')
      :(!t.users?'<span class="badge">No copies</span>'
      :'<button onclick="AdminPages._cutTrader('+t.id+')" class="text-sm rounded-xl px-4 py-2 font-semibold text-white" style="background:#DC2626;white-space:nowrap">Cut Trader</button>');
    const shown=(t.copiers||[]).slice(0,3);
    const more=(t.copiers||[]).length-shown.length;
    const copiers=shown.map(c=>'<div class="cut-copier-row"><span class="cut-copier-name">'+c.username+' '+AdminPages._copierBadge(c.is_showcase)+'</span><b style="white-space:nowrap">'+f(c.amount_cents)+'</b></div>').join('')+(more>0?'<div style="font-size:11px;color:var(--muted)">+'+more+' more</div>':'');
    return '<tr><td><div style="display:flex;align-items:center;gap:8px">'+utils.avatar(t.name||'',t.avatar,32)+'<div style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+t.name+'</b><div style="font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">@'+(t.username||'')+'</div></div></div></td>'
      +'<td><b>'+f(t.realTotalCents)+'</b><div style="font-size:11px;color:var(--muted)">'+t.realUsers+' user'+(t.realUsers===1?'':'s')+'</div></td>'
      +'<td>'+f(t.showcaseTotalCents)+'<div style="font-size:11px;color:var(--muted)">'+t.showcaseUsers+' user'+(t.showcaseUsers===1?'':'s')+'</div></td>'
      +'<td><b>'+f(t.totalCents)+'</b></td>'
      +'<td>'+copiers+'</td>'
      +'<td>'+action+'</td></tr>';
  }).join('');
  // Phone cards (v128.34): the table becomes one card per trader — no
  // horizontal scroll, no cut-off columns on phone.
  const cards=d.traders.map(t=>{
    const action=t.alreadyCut?'<span class="badge badge-red">Cut</span>'+(t.parts?'<div style="font-size:12px;color:var(--muted);margin-top:6px">'+t.parts.done+'/'+t.parts.total+' loss parts landed</div>':'')
      :(!t.users?'<span class="badge">No copies</span>'
      :'<button onclick="AdminPages._cutTrader('+t.id+')" class="cut-card-btn">Cut Trader</button>');
    const shown=(t.copiers||[]).slice(0,3);
    const more=(t.copiers||[]).length-shown.length;
    const copiers=shown.map(c=>'<div class="cut-copier-row"><span class="cut-copier-name">'+c.username+' '+AdminPages._copierBadge(c.is_showcase)+'</span><b style="white-space:nowrap">'+f(c.amount_cents)+'</b></div>').join('')+(more>0?'<div style="font-size:11px;color:var(--muted)">+'+more+' more</div>':'');
    return '<div class="cut-card">'
      +'<div class="cut-card-top"><div style="display:flex;align-items:center;gap:10px;min-width:0">'+utils.avatar(t.name||'',t.avatar,40)+'<div style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+t.name+'</b><div style="font-size:12px;color:var(--muted)">@'+(t.username||'')+'</div></div></div><div style="text-align:right;flex-shrink:0"><div class="cut-mini-label">Total</div><div style="font-size:18px;font-weight:800">'+f(t.totalCents)+'</div></div></div>'
      +'<div class="cut-card-stats"><div><div class="cut-mini-label">Copied (Real)</div><b>'+f(t.realTotalCents)+'</b><div style="font-size:11px;color:var(--muted)">'+t.realUsers+' user'+(t.realUsers===1?'':'s')+'</div></div><div><div class="cut-mini-label">Copied (Showcase)</div><b>'+f(t.showcaseTotalCents)+'</b><div style="font-size:11px;color:var(--muted)">'+t.showcaseUsers+' user'+(t.showcaseUsers===1?'':'s')+'</div></div></div>'
      +'<div class="cut-card-copiers"><div class="cut-mini-label" style="margin-bottom:4px">Copied by</div>'+(copiers||'<div style="font-size:12px;color:var(--muted)">No copies yet</div>')+'</div>'
      +'<div style="margin-top:12px">'+action+'</div></div>';
  }).join('');
  const hist=d.cuts.map(c=>{
    return '<tr><td style="font-size:12px">'+utils.fmtDate(c.created_at)+'</td><td><b>'+c.trader_name+'</b> <span class="badge badge-red">-'+(c.cut_percent==null?100:c.cut_percent)+'%</span>'+(c.partsTotal?'<div style="font-size:11px;color:var(--muted)">'+c.partsDone+'/'+c.partsTotal+' loss parts landed</div>':'')+'</td>'
      +'<td style="font-weight:800;color:#16A34A">'+f(c.real_cut_cents)+'</td>'
      +'<td>'+f(c.showcase_cut_cents)+'</td>'
      +'<td>'+f(c.custom_balance_cents)+'</td>'
      +'<td>'+c.activeNotices+' active</td>'
      +'<td>'+(c.activeNotices?'<button onclick="AdminPages._delCutNotices('+c.id+')" class="btn-secondary text-sm" style="width:auto;padding:6px 12px;white-space:nowrap">Remove Notice</button>':'<span style="font-size:12px;color:var(--muted)">expired</span>')+'</td></tr>';
  }).join('');
  // Phone cards for Cut History (v128.34).
  const histCards=d.cuts.map(c=>{
    return '<div class="cut-card">'
      +'<div class="cut-card-top"><div style="min-width:0"><b>'+c.trader_name+'</b> <span class="badge badge-red">-'+(c.cut_percent==null?100:c.cut_percent)+'%</span><div style="font-size:12px;color:var(--muted)">'+utils.fmtDate(c.created_at)+'</div></div><div style="text-align:right;flex-shrink:0"><div class="cut-mini-label">Balance Shown</div><div style="font-size:16px;font-weight:800">'+f(c.custom_balance_cents)+'</div></div></div>'
      +'<div class="cut-card-stats"><div><div class="cut-mini-label">Real $ Cut</div><b style="color:#16A34A">'+f(c.real_cut_cents)+'</b></div><div><div class="cut-mini-label">Showcase $ Cut</div><b>'+f(c.showcase_cut_cents)+'</b></div><div><div class="cut-mini-label">72h Notice</div><b>'+c.activeNotices+' active</b></div></div>'
      +(c.partsTotal?'<div style="font-size:12px;color:var(--muted);margin-top:12px">Loss parts: '+c.partsDone+' of '+c.partsTotal+' landed</div>':'')
      +(c.activeNotices?'<button onclick="AdminPages._delCutNotices('+c.id+')" class="cut-card-btn-secondary">Remove Notice</button>':'<div style="font-size:12px;color:var(--muted);margin-top:12px">Notice expired</div>')
      +'</div>';
  }).join('');
  AdminComponents.layout(
    '<style>.cut-table{width:100%;table-layout:fixed;border-collapse:collapse}.cut-table th{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#64748B;background:#F8FAFC;text-align:left;padding:10px 8px;border-bottom:1px solid #E2E8F0}.cut-table td{padding:12px 8px;border-bottom:1px solid #F1F5F9;vertical-align:top;font-size:14px}.cut-table tbody tr:last-child td{border-bottom:0}.cut-table tbody tr:hover{background:#F8FAFC}.cut-copier-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;padding:2px 0;white-space:nowrap;max-width:280px}.cut-copier-name{overflow:hidden;text-overflow:ellipsis;min-width:0}.cut-intro{background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.5;color:#78350F;margin-bottom:16px;max-width:640px}.cut-stats{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;max-width:640px}.cut-cards{display:none}.cut-card{background:#fff;border:1px solid #E5E7EB;border-radius:16px;padding:16px;margin-bottom:12px}.cut-card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.cut-card-stats{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px;padding-top:14px;border-top:1px solid #F1F5F9}.cut-card-copiers{margin-top:14px;padding-top:14px;border-top:1px solid #F1F5F9}.cut-mini-label{font-size:10px;font-weight:700;letter-spacing:.06em;color:#94A3B8;text-transform:uppercase}.cut-card-btn{display:block;width:100%;background:#DC2626;color:#fff;font-weight:700;font-size:14px;border:0;border-radius:12px;padding:12px;text-align:center;cursor:pointer}.cut-card-btn-secondary{display:block;width:100%;background:#fff;border:1px solid #E2E8F0;color:#334155;font-weight:600;font-size:14px;border-radius:12px;padding:10px;text-align:center;cursor:pointer;margin-top:12px}@media(max-width:1279px){.cut-table-wrap{display:none!important}.cut-cards{display:block}}@media(max-width:480px){.cut-stats{grid-template-columns:1fr}}</style>'
    +'<div class="flex items-center gap-3 mb-4"><h2 class="font-bold text-lg">Trader Cut</h2><span class="badge badge-red">Select % Loss</span></div>'
    +'<div class="cut-intro">⚠️ Cut a trader and you choose how many percent of each copy is lost (1-100%). The remaining percentage returns to the users\' Main Balance at once. The trader\'s plan is deleted and the trader is banned from Nexora. Affected users get notifications and a 72-hour dashboard notice.</div>'
    +'<div class="cut-stats">'
    +'<div class="card" style="border-top:3px solid #16A34A"><div style="font-size:12px;color:var(--muted)">COMPANY PROFIT FROM CUTS</div><div style="font-size:24px;font-weight:800;color:#16A34A">'+f(d.companyProfitCents)+'</div><div style="font-size:12px;color:var(--muted)">Real $ cut from users, all time</div></div>'
    +'<div class="card" style="border-top:3px solid #F97316"><div style="font-size:12px;color:var(--muted)">TOTAL CUTS</div><div style="font-size:24px;font-weight:800">'+d.cuts.length+'</div><div style="font-size:12px;color:var(--muted)">Traders cut so far</div></div>'
    +'</div>'
    +'<div class="card mb-4"><h3 class="font-bold mb-3">Traders — Total Copied</h3>'
    +'<div class="cut-table-wrap" style="overflow-x:auto"><table class="cut-table"><colgroup><col><col style="width:120px"><col style="width:140px"><col style="width:110px"><col style="width:300px"><col style="width:160px"></colgroup><thead><tr><th>Trader</th><th>Copied (Real)</th><th>Copied (Showcase)</th><th>Total</th><th>Copied by</th><th>Action</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
    +'<div class="cut-cards">'+cards+'</div></div>'
    +(d.cuts.length?'<div class="card"><h3 class="font-bold mb-3">Cut History</h3>'
    +'<div class="cut-table-wrap" style="overflow-x:auto"><table class="cut-table"><colgroup><col style="width:110px"><col><col style="width:110px"><col style="width:130px"><col style="width:130px"><col style="width:100px"><col style="width:150px"></colgroup><thead><tr><th>Date</th><th>Trader</th><th>Real $ Cut</th><th>Showcase $ Cut</th><th>Balance Shown</th><th>72h Notice</th><th></th></tr></thead><tbody>'+hist+'</tbody></table></div>'
    +'<div class="cut-cards">'+histCards+'</div></div>':'')
    ,'Trader Cut');
};

// Small Real / Showcase badge for a copier row (v128.30).
AdminPages._copierBadge=function(isShowcase){
  return isShowcase
    ?'<span style="display:inline-block;font-size:10px;font-weight:700;color:#92400E;background:#FEF3C7;border:1px solid #FDE68A;border-radius:999px;padding:1px 7px;vertical-align:1px">SHOWCASE</span>'
    :'<span style="display:inline-block;font-size:10px;font-weight:700;color:#166534;background:#DCFCE7;border:1px solid #BBF7D0;border-radius:999px;padding:1px 7px;vertical-align:1px">REAL</span>';
};

// Opens the Cut modal (v128.28, user list v128.30, percentage
// v128.42): shows who copied this trader (each user with a
// Real/Showcase badge and amount), the real + showcase totals, a
// loss-percentage selector (quick chips + manual input) with a live
// preview of what is lost vs returned, a custom balance to display
// in the user notice, and the 72h notice text (auto-updates with the
// percentage until the admin edits it by hand). One click on the red
// button executes the cut — there is no undo.
AdminPages._cutTrader=function(id){
  const t=AdminPages._cutData.traders.find(x=>x.id===id);
  if(!t) return;
  AdminPages._cutCurrent=t;
  const f=utils.fmtMoney;
  const totalDollars=(t.totalCents/100).toFixed(2);
  const copierRows=(t.copiers||[]).map(c=>'<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:6px 0;border-bottom:1px solid #FEE2E2"><span>'+c.username+' '+AdminPages._copierBadge(c.is_showcase)+'</span><b>'+f(c.amount_cents)+'</b></div>').join('');
  const chip=(v)=>'<button type="button" onclick="AdminPages._setCutPct('+v+')" class="btn-secondary text-sm" style="width:auto;padding:8px 14px">'+v+'%</button>';
  utils.showModal('<div class="modal"><h2 class="font-bold mb-3" style="color:#DC2626" id="cut-title">Cut '+t.name+' — 100% Loss?</h2>'
    +'<div class="card mb-3" style="background:#FEF2F2;border:1px solid #FECACA"><div class="text-sm"><b>'+t.users+' user'+(t.users===1?'':'s')+'</b> copied this trader.</div>'
    +'<div class="text-sm mt-1">Real balance: <b>'+f(t.realTotalCents)+'</b> ('+t.realUsers+' user'+(t.realUsers===1?'':'s')+') · Showcase balance: <b>'+f(t.showcaseTotalCents)+'</b> ('+t.showcaseUsers+' user'+(t.showcaseUsers===1?'':'s')+')</div>'
    +(copierRows?'<div class="mt-2"><div style="font-size:11px;font-weight:700;color:#991B1B;letter-spacing:.04em;margin-bottom:2px">COPIED BY</div>'+copierRows+'</div>':'')
    +'</div>'
    +'<label class="input-label">Loss Percentage (%) — how much of each copy is lost</label>'
    +'<div class="flex gap-2 mb-2" style="align-items:center">'+chip(25)+chip(50)+chip(75)+chip(100)
    +'<input id="cut-pct" type="number" min="1" max="100" step="1" value="100" class="input-field" style="width:90px" oninput="AdminPages._cutPctPreview()"><span style="font-weight:700">%</span></div>'
    +'<div id="cut-preview" class="text-sm mb-3" style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:12px 14px;line-height:1.6;color:#78350F"></div>'
    +'<label class="input-label">Custom Balance to Show ($) — the total shown in the user notice</label><input id="cut-cb" type="number" min="0" step="0.01" class="input-field mb-3" value="'+totalDollars+'">'
    +'<label class="input-label">Dashboard Notice (shown to affected users for 72 hours)</label><textarea id="cut-nt" rows="3" class="input-field mb-3"></textarea>'
    +'<div id="cut-e" class="alert-danger hidden mb-2"></div>'
    +'<div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button id="cut-go" onclick="AdminPages._doCutTrader('+t.id+')" class="flex-1 text-white font-semibold rounded-xl px-4 py-2" style="background:#DC2626">Cut Trader — 100% Loss</button></div></div>');
  AdminPages._cutNoticeAuto='';
  AdminPages._cutPctPreview();
};

// Quick-chip percentage pick: fills the input and refreshes the preview.
AdminPages._setCutPct=function(v){
  const inp=document.getElementById('cut-pct');
  if(inp){inp.value=v;AdminPages._cutPctPreview();}
};

// Live preview of the selected cut percentage: what is lost (real +
// showcase), what returns to Main Balance, and the staged-parts
// behaviour. Also keeps the modal title, button and (unedited)
// notice text in sync with the percentage.
AdminPages._cutPctPreview=function(){
  const t=AdminPages._cutCurrent;
  const inp=document.getElementById('cut-pct');
  if(!t||!inp) return;
  let pct=Math.round(parseFloat(inp.value));
  if(isNaN(pct)) pct=100;
  pct=Math.max(1,Math.min(100,pct));
  const f=utils.fmtMoney;
  const realLoss=Math.round(t.realTotalCents*pct/100);
  const scLoss=Math.round(t.showcaseTotalCents*pct/100);
  const returned=t.totalCents-realLoss-scLoss;
  const pv=document.getElementById('cut-preview');
  if(pv) pv.innerHTML='Each copier loses <b>'+pct+'%</b> of their copied amount. Real loss: <b>'+f(realLoss)+'</b> · Showcase loss: <b>'+f(scLoss)+'</b>.'
    +(pct<100?' The remaining <b>'+(100-pct)+'%</b> (<b>'+f(returned)+'</b> total) returns to the users\' Main Balance immediately.':' Nothing returns to Main Balance.')
    +' The trader\'s plan is deleted and the trader is banned from Nexora. The '+pct+'% loss lands in 5–6 parts over 1–2 hours, like real trading losses — each part sends its own notification with its own amount.';
  const title=document.getElementById('cut-title');
  if(title) title.textContent='Cut '+t.name+' — '+pct+'% Loss?';
  const go=document.getElementById('cut-go');
  if(go) go.textContent='Cut Trader — '+pct+'% Loss';
  const nt=document.getElementById('cut-nt');
  if(nt&&nt.value===AdminPages._cutNoticeAuto){
    AdminPages._cutNoticeAuto='⚠️ '+t.name+' lost '+pct+'% of its balance and has been banned from Nexora FX. We are working hard to recover your lost balance as quickly as possible, and we will add a new top trader for you very soon.';
    nt.value=AdminPages._cutNoticeAuto;
  }
};

// Executes the cut at the selected percentage, then reloads the page
// with the new totals.
AdminPages._doCutTrader=async function(id){
  const e=document.getElementById('cut-e');
  try{
    const pct=Math.max(1,Math.min(100,Math.round(parseFloat(document.getElementById('cut-pct').value)||100)));
    const cb=parseFloat(document.getElementById('cut-cb').value||'0');
    const nt=document.getElementById('cut-nt').value;
    const r=await adminApi.cutTrader(id,{cut_percent:pct,custom_balance_cents:Math.round(cb*100),notice_text:nt});
    utils.closeModal();
    utils.toast('Trader cut at '+pct+'% — '+r.settled+' user'+(r.settled===1?'':'s')+'. Loss lands in '+r.partsTotal+' parts over ~'+r.windowMinutes+' min.','success');
    AdminPages.traderCut();
  }catch(ex){e.textContent=ex.message;e.classList.remove('hidden');}
};

// Removes the 72h dashboard notice of one cut early (all its users).
AdminPages._delCutNotices=async function(cutId){
  if(!utils.confirm('Remove the 72-hour dashboard notice for this cut?'))return;
  try{await adminApi.deleteCutNotices(cutId);utils.toast('Notice removed.','success');AdminPages.traderCut();}
  catch(e){utils.toast(e.message,'error');}
};
