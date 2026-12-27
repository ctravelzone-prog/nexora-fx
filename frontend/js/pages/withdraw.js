/*
 * pages/withdraw.js — Withdraw page (Main Balance + Profit Balance).
 * Two separate forms: Main Balance withdraw and Profit Balance withdraw.
 * Both pay out in USDT (BEP20) only, to the wallet address the user
 * enters. Withdraw requests go to the admin for approval (no auto payout).
 * Key functions:
 * - Pages.withdraw() renders both forms (api.getWithdrawInfo() for
 *   lock / fee state, api.getMe() for balances).
 * - Pages._mfee() shows the live fee preview under the Main amount field.
 * Rules / gotchas:
 * - Money is integer cents; display with utils.fmtMoney.
 * - Main Balance has a 3-month lock: early withdrawal deducts the
 *   early fee percent; after the lock there is no fee (regular fee 0%).
 * - Profit Balance withdraw needs a minimum (Money Settings "Profit
 *   Min Withdraw ($)", default $10.00) and has no fee; the button
 *   stays disabled below the minimum. GET /info returns the live value.
 * - Account activation (v128.42): until the user's approved deposits
 *   total $100, submitting a Profit withdraw shows the activation
 *   popup instead (welcome-bonus profit unlocks after the $100
 *   deposit). The server enforces the same rule
 *   (code ACCOUNT_NOT_ACTIVATED).
 * - BEP20 only: sending to another network may lose funds permanently.
 * - Money is integer cents everywhere; display with utils.fmtMoney.
 * - Balances come from GET /api/user/me; showcase accounts
 *   (is_showcase=1) show DISPLAY balances set by the admin.
 * - The ?v= cache version in script tags must be bumped on every
 *   release or browsers may serve stale code.
 */
// Renders the Withdraw page: Main Balance form (with lock banner and fee
// preview) and Profit Balance form (with $10 minimum). On success the
// user is sent to History. APIs: api.getWithdrawInfo(), api.getMe().
Pages.withdraw=async function(){
  try{
    const [info,me,addrs]=await Promise.all([api.getWithdrawInfo(),api.getMe(),api.getWithdrawAddresses().catch(()=>[])]);
// Fee for this withdraw: the early fee percent while locked, otherwise
// the regular fee percent (0% once the lock has expired).
    const b=me.balance,locked=info.is_locked,fee=locked?info.early_fee_percent:(info.regular_fee_percent||0);
    // Saved-address suggestion chips (Siam 12 Nov 2026): once a user
    // withdraws to a BEP20 address, it shows below the wallet field —
    // one tap fills it. Typing a different address still works.
    const addrChips=(formId)=>{
      if(!addrs||!addrs.length) return '';
      return `<div class="mt-2"><p class="text-xs text-gray-400 mb-1">Saved addresses — tap to use:</p><div class="flex flex-wrap gap-2">${addrs.map(a=>`<button type="button" onclick="Pages._fillWallet('${formId}','${a}')" title="${a}" class="text-xs font-mono px-2 py-1 rounded-full border border-orange-200 bg-orange-50 text-orange-600 hover:bg-orange-100">${a.slice(0,6)}...${a.slice(-4)}</button>`).join('')}</div></div>`;
    };
    // Main withdrawal cap (v122): never more than the total deposited.
    const mainMaxCents=Math.min(b.main_cents, b.total_deposited_cents||0);
    const blocked=me.user?.blocks?.includes('withdraw');
    const wdEnabled=App.state.settings?.withdraw_enabled!=='0' && !blocked;
    // Main Balance switch (Admin Panel, v128.22/23): OFF hides the whole
    // Main section (no card, no message); Profit takes the full width.
    // ON again brings the section back. Profit keeps working either way.
    const mainEnabled=wdEnabled && App.state.settings?.main_withdraw_enabled!=='0';
    // Profit minimum (Money Settings, v128.24): the admin's Profit Min
    // Withdraw value. The page used to hardcode $10.00, so changing the
    // setting never showed to the user even though the server enforced
    // it. GET /info returns the live value.
    const profitMinCents=parseInt(info.profit_min_cents||'1000',10);
    const profitMinUsd=(profitMinCents/100).toFixed(2);
    const mainCardBody=`
          <p class="text-xs text-gray-400 mb-4">From Main Balance only — ${utils.fmtMoney(b.main_cents)} available · Max ${utils.fmtMoney(mainMaxCents)} (your total deposited)</p>
          ${locked?`<div class="alert-warning mb-3 text-sm"><strong>🔒 Locked until ${info.unlock_date||'—'}</strong> · ${info.months_remaining||0} months remaining<div class="mt-2 h-1.5 bg-gray-200 rounded-full"><div class="h-full bg-orange-500 rounded-full" style="width:${Math.max(5,100-((info.months_remaining||0)/3*100))}%"></div></div></div>`:''}
          <p class="text-sm mb-3">${locked?'<strong>'+info.early_fee_percent+'% deducted</strong> until lock expires.':(fee>0?'<strong>'+fee+'% fee applies</strong> on every withdraw.':'No fee — lock has expired.')}</p>
          <div class="mb-3 p-3 border-2 border-orange-200 rounded-xl text-sm"><strong>USDT (BEP20)</strong> — The only withdraw method</div>
          <form id="main-wd-form" class="space-y-3">
            <div><label class="input-label">Amount (USD)</label><input name="amount" type="number" step="0.01" min="0.01" max="${(mainMaxCents/100).toFixed(2)}" class="input-field" placeholder="0.00" oninput="Pages._mfee(this,${fee},${locked?1:0})"><p class="text-xs text-gray-400 mt-1">Max $${(mainMaxCents/100).toFixed(2)} — a Main withdrawal cannot exceed your total deposited amount.</p></div>
            <div id="main-fee-info" class="text-sm text-gray-500 min-h-5"></div>
            <div><label class="input-label">USDT BEP20 Wallet Address</label><input name="wallet" type="text" placeholder="0x..." class="input-field" required></div>
            ${addrChips('main-wd-form')}
            <div id="main-err" class="alert-danger hidden"></div>
            <button type="submit" id="main-btn" class="btn-primary">Submit Main Withdraw</button>
          </form>`;
    Components.layout(`<div class="max-w-4xl">
      <div class="flex items-center gap-3 mb-6"><button onclick="history.back()" class="p-2 rounded-lg hover:bg-gray-100">${svgIcons.arrow_left}</button><h1 class="text-xl font-bold">Withdraw</h1><button onclick="App.navigate('/history?tab=wd')" class="ml-auto btn-secondary text-sm" style="padding:8px 16px">Withdraw History →</button></div>
      ${!wdEnabled?`<div class="alert-warning mb-4">${blocked?'Withdrawals are disabled for your account.':'Withdrawals are currently disabled.'} Please contact support.</div>`:''}
      ${wdEnabled?`<div class="flex flex-col lg:grid ${mainEnabled?'lg:grid-cols-2':'lg:grid-cols-1'} gap-4 lg:gap-6 two-col-layout">
        ${mainEnabled?`<div class="card">
          <h2 class="font-bold mb-1">Main Balance Withdraw</h2>
          ${mainCardBody}
        </div>`:''}
        <div class="card">
          <h2 class="font-bold mb-1">Profit Balance Withdraw</h2>
          <p class="text-xs text-gray-400 mb-3">Your earned profit only — separate from Main</p>
          <div class="flex justify-end mb-3"><span class="pill pill-gray text-xs">MIN $${profitMinUsd}</span></div>
          <div class="space-y-2 text-sm mb-4">
            <div class="flex justify-between"><span class="text-gray-400">Total PnL</span><span class="profit">+${utils.fmtMoney(b.profit_cents)}</span></div>
            <div class="flex justify-between border-t pt-2"><span class="font-bold">Profit Balance</span><span class="font-bold text-green-500">${utils.fmtMoney(b.profit_cents)}</span></div>
          </div>
          ${b.profit_cents<profitMinCents?`<p class="text-sm text-orange-500 mb-3">You need ${utils.fmtMoney(profitMinCents-b.profit_cents)} more to reach $${profitMinUsd} minimum.</p>`:''}
          <form id="profit-wd-form" class="space-y-3">
            <div><label class="input-label">Amount (USD)</label><input name="amount" type="number" step="0.01" min="${profitMinUsd}" max="${(b.profit_cents/100).toFixed(2)}" class="input-field" placeholder="Min $${profitMinUsd}"><p class="text-xs text-gray-400 mt-1">Minimum $${profitMinUsd} · Max $${(b.profit_cents/100).toFixed(2)} (your Profit Balance) · USDT BEP20 only</p></div>
            <div><label class="input-label">USDT BEP20 Wallet Address</label><input name="wallet" type="text" placeholder="Paste your BEP20 address (starts with 0x...)" class="input-field" required></div>
            ${addrChips('profit-wd-form')}
            <div class="alert-warning text-xs">⚠️ BEP20 only — sending to another network may lose funds permanently.</div>
            <div id="profit-err" class="alert-danger hidden"></div>
            <button type="submit" id="profit-btn" class="btn-primary" ${b.profit_cents<profitMinCents?'disabled':''}>Submit Profit Withdraw</button>
          </form>
        </div>
      </div>` :''}</div>`,'Withdraw','');
// Main withdraw submit. API: api.withdrawMain(). Goes to History on success.
    if(mainEnabled){document.getElementById('main-wd-form').onsubmit=async(e)=>{e.preventDefault();const f=e.target,err=document.getElementById('main-err'),btn=document.getElementById('main-btn');err.classList.add('hidden');utils.loading(btn,true);const amtCents=Math.round(parseFloat(f.amount.value)*100);if(amtCents>mainMaxCents){err.textContent=mainMaxCents===b.main_cents?'Insufficient Main Balance':'Main withdrawal cannot exceed your total deposited amount ($'+(b.total_deposited_cents/100).toFixed(2)+')';err.classList.remove('hidden');utils.loading(btn,false);return;}try{await api.withdrawMain({amount:parseFloat(f.amount.value),wallet_address:f.wallet.value});utils.toast('Main withdraw submitted!','success');App.navigate('/history?tab=wd');}catch(ex){err.textContent=ex.message;err.classList.remove('hidden');}utils.loading(btn,false);};}
// Profit withdraw submit. API: api.withdrawProfit(). Goes to History on success.
// Account activation (v128.42): a user whose deposits total under $100
// gets the activation popup on submit instead of a withdrawal.
    if(wdEnabled){document.getElementById('profit-wd-form').onsubmit=async(e)=>{e.preventDefault();const f=e.target,err=document.getElementById('profit-err'),btn=document.getElementById('profit-btn');err.classList.add('hidden');if(info.account_activated===false){Pages._activationPopup(info.activation_deposit_cents);return;}utils.loading(btn,true);if(parseFloat(f.amount.value)*100<profitMinCents){err.textContent='Minimum profit withdrawal is $'+profitMinUsd;err.classList.remove('hidden');utils.loading(btn,false);return;}if(parseFloat(f.amount.value)*100>b.profit_cents){err.textContent='Insufficient Profit Balance';err.classList.remove('hidden');utils.loading(btn,false);return;}try{await api.withdrawProfit({amount:parseFloat(f.amount.value),wallet_address:f.wallet.value});utils.toast('Profit withdraw submitted!','success');App.navigate('/history?tab=wd');}catch(ex){if(ex.data&&ex.data.code==='ACCOUNT_NOT_ACTIVATED'){Pages._activationPopup(info.activation_deposit_cents);}else{err.textContent=ex.message;err.classList.remove('hidden');}}utils.loading(btn,false);};}
  }catch(e){document.getElementById('app').innerHTML=`<p class="p-8 text-red-500">${e.message}</p>`;}
};
// Live fee preview for the Main withdraw amount field: shows the fee
// (percent and dollars) and the amount the user will receive.
// The fee applies only while the lock is active; after the lock it is $0.
Pages._mfee=function(inp,feePct,isLocked){const v=parseFloat(inp.value)||0,fee=isLocked?parseFloat((v*feePct/100).toFixed(2)):0;const el=document.getElementById('main-fee-info');if(el&&v>0)el.innerHTML=`Fee: <strong class="${fee>0?'text-orange-500':'text-green-500'}">${fee>0?`${feePct}%=$${fee.toFixed(2)}`:'$0'}</strong> · Receive: <strong>$${(v-fee).toFixed(2)}</strong>`;};
// Fills a withdraw form's wallet field with a saved address (1-click
// from the suggestion chips). Typing a different address still works.
Pages._fillWallet=function(formId,addr){const f=document.getElementById(formId);if(!f)return;const inp=f.querySelector('input[name="wallet"]');if(inp){inp.value=addr;inp.focus();}};
// Account activation popup (v128.42): shown when a user whose
// deposits total under $100 submits a Profit withdraw. Depositing
// $100 activates the account; after that, profit withdrawal and all
// account features work normally.
Pages._activationPopup=function(activationCents){
  const amt='$'+((activationCents||10000)/100).toFixed(2);
  utils.showModal(`<div class="modal" style="text-align:center;max-width:400px">
    <div style="width:64px;height:64px;margin:4px auto 14px;border-radius:50%;background:#FFF3E8;display:flex;align-items:center;justify-content:center;font-size:30px">🔒</div>
    <h2 class="font-bold mb-2" style="font-size:19px">Account Activation Required</h2>
    <p class="text-sm" style="color:#6B7280;line-height:1.6">Your account is not activated yet. Deposit <strong style="color:#FF6A00">${amt}</strong> to activate your account — after activation, profit withdrawal and all account features will be unlocked.</p>
    <div class="flex gap-3" style="margin-top:20px">
      <button onclick="utils.closeModal()" class="btn-secondary flex-1">Later</button>
      <button onclick="utils.closeModal();App.navigate('/deposit')" class="btn-primary flex-1">Deposit ${amt}</button>
    </div>
  </div>`);
};
