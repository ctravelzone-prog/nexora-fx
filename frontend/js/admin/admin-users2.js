/*
 * admin-users2.js — User detail page and user actions.
 *
 * Renders /admin/users/:id: Main / Copy / Profit cards, account facts, and
 * the action buttons Add Balance, Decrease Balance, Set Temp Password,
 * Disable / Enable,
 * Login As User, Set Profit Target and Delete User.
 * Key functions: AdminPages.viewUser, AdminPages._addBal,
 * AdminPages._decBal, AdminPages._setTmp,
 * AdminPages._doTmp, AdminPages._loginAs, AdminPages._setProfitTarget,
 * AdminPages._doProfitTarget, AdminPages._delUser, AdminPages._doDelUser.
 *
 * Gotchas:
 * - A one-time temporary password is 8 digits, valid 24 hours, single use,
 *   and works as the current password so the user can set a new one.
 * - Login As User saves the admin's own user token first, so the session
 *   can be restored afterwards.
 * - Delete User is permanent and removes balances, copies, deposits,
 *   withdrawals, transactions, tickets and referrals. Demo showcase users
 *   cannot be deleted from here.
 * - Money is integer cents everywhere; display with utils.fmtMoney.
 * - Admin API calls go through adminApi in js/admin-api.js.
 * - Showcase accounts (is_showcase=1) are demo accounts with DISPLAY
 *   balances set by the admin; they are excluded from all admin totals,
 *   ledgers and reports.
 * - Bump the ?v= cache version in script tags on every release, or
 *   browsers keep serving stale code.
 */
// Renders /admin/users/:id: Main / Copy / Profit cards, account facts
  // and the action buttons. Data comes from adminApi.getUser(id).
AdminPages.viewUser=async function(id){
  try{
    const u=await adminApi.getUser(id);
    const ban=u.ban||null;
    const banDate=ban?new Date(ban.banned_at*1000).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
    AdminComponents.layout(`<div class="flex items-center gap-3 mb-4"><button onclick="AdminPages.users()" class="p-2 rounded-lg hover:bg-gray-100">← Users</button><h2 class="font-bold text-lg">${u.full_name}</h2>${ban?'<span class="badge badge-red">Banned</span>':''}</div>
    ${ban?`<div class="card mb-4" style="border:1px solid #FECACA;background:#FEF2F2"><div class="font-bold" style="color:#991B1B">⛔ This account is banned</div><div class="text-sm mt-1"><b>Reason:</b> ${ban.reason_label||ban.reason}</div><div class="text-sm"><b>Banned on:</b> ${banDate}</div>${ban.note?`<div class="text-sm"><b>Admin note:</b> ${ban.note}</div>`:''}<div class="text-xs text-gray-400 mt-1">The user cannot log in, and all dashboard, deposit, withdraw and copy-trading access is blocked.</div></div>`:''}
    <div class="grid grid-cols-3 gap-4 mb-4">
      <div class="card"><div class="text-xs text-gray-400 uppercase mb-1">Main</div><div class="text-xl font-bold">${utils.fmtMoney(u.main_cents||0)}</div></div>
      <div class="card"><div class="text-xs text-gray-400 uppercase mb-1">Copy</div><div class="text-xl font-bold text-orange-500">${utils.fmtMoney(u.copy_cents||0)}</div></div>
      <div class="card"><div class="text-xs text-gray-400 uppercase mb-1">Profit</div><div class="text-xl font-bold profit">${utils.fmtMoney(u.profit_cents||0)}</div></div>
    </div>
    ${(u.welcome_bonuses&&u.welcome_bonuses.length)?u.welcome_bonuses.map(wb=>'<div class="card mb-4" style="border:1px solid #FDE68A;background:#FFFBEB"><div class="font-bold" style="color:#92400E">🎁 Welcome Bonus active — '+utils.fmtMoney(wb.amount_cents)+'</div><div class="text-sm mt-1">Auto-removed on <b>'+utils.fmtDate(wb.expires_at)+'</b> (1.5 months after KYC approval). Profit earned with it stays in Profit Balance.</div></div>').join(''):''}
    <div class="card mb-4 text-sm grid grid-cols-2 gap-3"><div><span class="text-gray-400">Email:</span> ${u.email}</div><div><span class="text-gray-400">KYC:</span> ${utils.statusBadge(u.kyc_status)}</div><div><span class="text-gray-400">Joined:</span> ${utils.fmtDate(u.created_at)}</div><div><span class="text-gray-400">Deposited:</span> ${utils.fmtMoney(u.total_deposited_cents||0)}</div><div><span class="text-gray-400">Profit Target:</span> ${u.profit_target_bp!=null?'<b>'+(u.profit_target_bp/100)+'%</b>':'Global default'}</div></div>
    <div class="flex flex-wrap gap-3">
      <button onclick="AdminPages._addBal(${u.id})" class="btn-primary text-sm" style="width:auto;padding:10px 16px">Add Balance</button>
      <button onclick="AdminPages._decBal(${u.id},${u.main_cents||0},${u.copy_cents||0},${u.profit_cents||0})" class="text-sm border border-red-400 text-red-500 rounded-xl px-4 py-2 font-semibold" style="padding:10px 16px">Decrease Balance</button>
      <button onclick="AdminPages._setTmp(${u.id})" class="btn-secondary text-sm" style="padding:10px 16px">Set Temp Password</button>
      <button onclick="adminApi.toggleUser(${u.id}).then(()=>{utils.toast('Done','success');AdminPages.viewUser(${u.id});}).catch(e=>utils.toast(e.message,'error'))" class="btn-secondary text-sm" style="padding:10px 16px">${u.is_active?'Disable':'Enable'}</button>
      <button onclick="AdminPages._loginAs(${u.id})" class="text-sm border border-orange-400 text-orange-500 rounded-xl px-4 py-2 font-semibold">Login As User</button>
      <button onclick="AdminPages._setProfitTarget(${u.id},${u.profit_target_bp==null?'null':u.profit_target_bp})" class="btn-secondary text-sm" style="width:auto;padding:10px 16px">Set Profit Target</button>
      ${ban?`<button onclick="AdminPages._unbanUser(${ban.id},${u.id})" class="text-sm rounded-xl px-4 py-2 font-semibold text-white" style="background:#16A34A;padding:10px 16px;width:auto">Unban User</button>`:`<button onclick="AdminPages._banUser(${u.id})" class="text-sm rounded-xl px-4 py-2 font-semibold text-white" style="background:#DC2626;padding:10px 16px;width:auto">Ban User</button>`}
      <button onclick="AdminPages._delUser(${u.id},'${(u.full_name||'').replace(/'/g,"\\'")}')" class="text-sm rounded-xl px-4 py-2 font-semibold text-white" style="background:#DC2626;padding:10px 16px;width:auto">Delete User</button>
    </div>`,'User Detail');
  }catch(e){document.getElementById('admin-app').innerHTML=`<p class="p-8 text-red-500">${e.message}</p>`;}
};
// Opens the Set Profit Target modal for one user. The field is empty
  // when the user follows the global target.
AdminPages._setProfitTarget=function(id,cur){utils.showModal(`<div class="modal"><h2 class="font-bold mb-3">Profit Target #${id}</h2><p class="text-sm text-gray-400 mb-3">22-day total for this user. Leave empty to use the global target.</p><label class="input-label">Profit Target (%)</label><input id="pt-v" type="number" step="0.1" min="0" max="100" class="input-field mb-3" value="${cur==null?'':cur/100}" placeholder="Global default"><div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button onclick="AdminPages._doProfitTarget(${id})" class="btn-primary flex-1">Save</button></div></div>`);};
// Saves the per-user profit target via adminApi.setUserProfitTarget.
  // An empty value (null) clears it back to the global target.
AdminPages._doProfitTarget=async function(id){const v=document.getElementById('pt-v').value;const bp=(v===''||v==null)?null:Math.round(parseFloat(v)*100);try{await adminApi.setUserProfitTarget(id,{profit_target_bp:bp});utils.closeModal();utils.toast('Saved!','success');AdminPages.viewUser(id);}catch(ex){utils.toast(ex.message,'error');}};
// Opens the Add Balance modal (amount, Main or Profit, notification).
// Welcome Bonus (v128.42): Main + "Welcome Bonus" notification marks
// the $10 KYC bonus — auto-removed 1.5 months after KYC approval,
// profit stays, and it does not count as a deposit.
AdminPages._addBal=function(id){utils.showModal(`<div class="modal"><h2 class="font-bold mb-3">Add Balance #${id}</h2><label class="input-label">Amount</label><input id="ba-a" type="number" step="0.01" class="input-field mb-2"><label class="input-label">Type</label><select id="ba-t" class="input-field mb-2" onchange="AdminPages._addBalHint()"><option value="main">Main</option><option value="profit">Profit</option></select><label class="input-label">Notification</label><select id="ba-n" class="input-field mb-3" onchange="AdminPages._addBalHint()"><option value="none">No notification</option><option value="bonus">Welcome Bonus</option><option value="deposit">Deposit</option><option value="refund">Refund</option><option value="correction">Transaction Correction</option></select><div id="ba-hint" class="hidden text-sm mb-3" style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:12px 14px;line-height:1.6;color:#78350F">🎁 <b>Welcome Bonus:</b> this amount stays for <b>1.5 months from the KYC approval day</b>, then it is removed automatically (Main or Copy — wherever it is). The profit earned with it stays in Profit Balance. It does not count as a deposit.</div><div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button onclick="adminApi.addBalance(${id},{amount:parseFloat(document.getElementById('ba-a').value),type:document.getElementById('ba-t').value,notify:document.getElementById('ba-n').value,reason:document.getElementById('ba-n').value==='none'?'':document.getElementById('ba-n').selectedOptions[0].text}).then(()=>{utils.closeModal();utils.toast('Added!','success');AdminPages.viewUser(${id});}).catch(e=>utils.toast(e.message,'error'))" class="btn-primary flex-1">Add</button></div></div>`);};
// Shows the Welcome Bonus hint only for Main + Welcome Bonus.
AdminPages._addBalHint=function(){const h=document.getElementById('ba-hint');if(!h)return;const show=document.getElementById('ba-n').value==='bonus'&&document.getElementById('ba-t').value==='main';h.classList.toggle('hidden',!show);};

// Opens the Decrease Balance modal (v128.44): amount, Main / Copy
// Invested / Profit, notification, optional reason. Shows the
// current balance of the chosen type and asks to confirm, since a
// decrease cannot be undone from here (Add Balance can re-credit).
AdminPages._decBal=function(id,mainC,copyC,profitC){
  AdminPages._decBalData={id:id,main:mainC,copy:copyC,profit:profitC};
  utils.showModal(`<div class="modal"><h2 class="font-bold mb-3">Decrease Balance #${id}</h2><label class="input-label">Amount</label><input id="bd-a" type="number" step="0.01" min="0" class="input-field mb-2"><label class="input-label">Type</label><select id="bd-t" class="input-field mb-2" onchange="AdminPages._decBalHint()"><option value="main">Main</option><option value="copy">Copy Invested</option><option value="profit">Profit</option></select><div id="bd-hint" class="text-sm mb-2" style="color:#6B7280"></div><label class="input-label">Notification</label><select id="bd-n" class="input-field mb-2"><option value="none">No notification</option><option value="correction">Transaction Correction</option><option value="adjustment">Balance Adjustment (states deduction)</option></select><label class="input-label">Reason (optional, shown in History)</label><input id="bd-r" type="text" class="input-field mb-3" placeholder="e.g. Correction of mistaken credit"><div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button onclick="AdminPages._doDecBal()" class="flex-1 font-semibold text-white" style="background:#DC2626;border-radius:12px;padding:10px 16px">Decrease</button></div></div>`);
  AdminPages._decBalHint();
};
// Shows the current balance for the type chosen in the Decrease modal.
AdminPages._decBalHint=function(){
  const d=AdminPages._decBalData;if(!d)return;
  const t=document.getElementById('bd-t').value;
  const label={main:'Main',copy:'Copy Invested',profit:'Profit'}[t];
  document.getElementById('bd-hint').textContent='Current '+label+' balance: '+utils.fmtMoney(d[t]||0)+(t==='copy'?' — taken from active copies, oldest first. A copy reaching $0 stops.':'');
};
// Confirms and submits the Decrease Balance modal.
AdminPages._doDecBal=function(){
  const d=AdminPages._decBalData;
  const amount=parseFloat(document.getElementById('bd-a').value);
  const type=document.getElementById('bd-t').value;
  const label={main:'Main',copy:'Copy Invested',profit:'Profit'}[type];
  if(!amount||amount<=0){utils.toast('Enter an amount','error');return;}
  if(!confirm('Decrease $'+amount.toFixed(2)+' from '+label+' Balance of user #'+d.id+'?'))return;
  adminApi.decreaseBalance(d.id,{amount:amount,type:type,notify:document.getElementById('bd-n').value,reason:document.getElementById('bd-r').value.trim()})
    .then(()=>{utils.closeModal();utils.toast('Decreased!','success');AdminPages.viewUser(d.id);})
    .catch(e=>utils.toast(e.message,'error'));
};// Opens the Set Temp Password modal (minimum 8 characters).
AdminPages._setTmp=function(id){utils.showModal(`<div class="modal"><h2 class="font-bold mb-3">Set Temp Password</h2><input id="tp" type="password" class="input-field mb-3" minlength="8" placeholder="Min 8 chars"><div id="tp-e" class="alert-danger hidden mb-2"></div><div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button onclick="AdminPages._doTmp(${id})" class="btn-primary flex-1">Set</button></div></div>`);};
// Validates the temporary password (min 8 chars), then saves it via
  // adminApi.setTempPassword.
AdminPages._doTmp=async function(id){const p=document.getElementById('tp').value,e=document.getElementById('tp-e');if(p.length<8){e.textContent='Min 8 chars';e.classList.remove('hidden');return;}try{await adminApi.setTempPassword(id,{temp_password:p});utils.closeModal();utils.toast('Set!','success');}catch(ex){e.textContent=ex.message;e.classList.remove('hidden');}};
// Logs in as the user in a new tab via adminApi.loginAsUser. The
  // admin's own user token is saved first so it can be restored.
AdminPages._loginAs=async function(id){try{const d=await adminApi.loginAsUser(id);if(d.token){const cur=api.getToken();if(cur)localStorage.setItem('nx_prev_user_token',cur);api.setToken(d.token);window.open('/dashboard','_blank');utils.toast('Logged in as user in new tab.','success');}}catch(e){utils.toast(e.message,'error');}};
// Opens the Delete User confirmation modal, listing everything that
  // will be permanently removed.
AdminPages._delUser=function(id,name){utils.showModal(`<div class="modal"><h2 class="font-bold mb-3" style="color:#DC2626">Delete User #${id}?</h2><p class="text-sm text-gray-500 mb-3">This permanently deletes <b>${name}</b> and ALL of their data — balance, copies, deposits, withdrawals, transactions, tickets and referrals. This cannot be undone.</p><div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button onclick="AdminPages._doDelUser(${id})" class="flex-1 text-white font-semibold rounded-xl px-4 py-2" style="background:#DC2626">Delete Permanently</button></div></div>`);};
// Deletes the user via adminApi.deleteUser and returns to the list.
AdminPages._doDelUser=async function(id){try{await adminApi.deleteUser(id);utils.closeModal();utils.toast('User deleted','success');AdminPages.users();}catch(e){utils.toast(e.message,'error');}};
// Opens the Ban User modal (v128.27): the admin MUST pick one of the
// three reasons; an internal note (audit record only, never shown to
// the user) is optional.
AdminPages._banUser=function(id){utils.showModal(`<div class="modal"><h2 class="font-bold mb-3" style="color:#DC2626">Ban User #${id}?</h2><p class="text-sm text-gray-500 mb-3">This blocks the whole account — no login, no dashboard, no deposit, no withdraw, no copy trading. Active sessions are invalidated. The ban is audit-logged.</p><label class="input-label">Ban Reason (required)</label><select id="ban-r" class="input-field mb-3"><option value="">— Choose a reason —</option><option value="suspicious">Suspicious Activities</option><option value="rules">Rules Break / Terms Violation</option><option value="fraud">Fraud / Scam (Protarona)</option></select><label class="input-label">Internal Note (optional — audit record only, never shown to the user)</label><textarea id="ban-n" rows="2" class="input-field mb-3" placeholder="e.g. Multiple fake deposits, evidence in ticket #12"></textarea><div id="ban-e" class="alert-danger hidden mb-2"></div><div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button onclick="AdminPages._doBanUser(${id})" class="flex-1 text-white font-semibold rounded-xl px-4 py-2" style="background:#DC2626">Ban User</button></div></div>`);};
// Bans the user via adminApi.banUser, then reloads the detail page.
AdminPages._doBanUser=async function(id){const r=document.getElementById('ban-r').value,e=document.getElementById('ban-e');if(!r){e.textContent='Choose a ban reason first.';e.classList.remove('hidden');return;}try{await adminApi.banUser({user_id:id,reason:r,note:document.getElementById('ban-n').value});utils.closeModal();utils.toast('User banned.','success');AdminPages.viewUser(id);}catch(ex){e.textContent=ex.message;e.classList.remove('hidden');}};
// Opens the Unban confirmation modal (v128.27) with an optional note.
AdminPages._unbanUser=function(banId,userId){utils.showModal(`<div class="modal"><h2 class="font-bold mb-3" style="color:#16A34A">Unban User?</h2><p class="text-sm text-gray-500 mb-3">This restores the account — the user can log in and trade again. The unban is audit-logged.</p><label class="input-label">Internal Note (optional — audit record only)</label><textarea id="unban-n" rows="2" class="input-field mb-3" placeholder="e.g. Appeal accepted, verified identity"></textarea><div class="flex gap-3"><button onclick="utils.closeModal()" class="btn-secondary flex-1">Cancel</button><button onclick="AdminPages._doUnbanUser(${banId},${userId})" class="flex-1 text-white font-semibold rounded-xl px-4 py-2" style="background:#16A34A">Unban User</button></div></div>`);};
// Unbans the user via adminApi.unbanUser, then reloads the detail page.
AdminPages._doUnbanUser=async function(banId,userId){try{await adminApi.unbanUser(banId,{note:document.getElementById('unban-n').value});utils.closeModal();utils.toast('User unbanned.','success');AdminPages.viewUser(userId);}catch(e){utils.toast(e.message,'error');}};
