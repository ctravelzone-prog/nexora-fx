/*
 * auth.js — Authentication pages for Nexora FX.
 *
 * Renders the register, login, forgot-password, reset-password and
 * email-verification screens, and wires up their forms.
 *
 * Key pages:
 * - Pages.register — calls api.register; requires Terms acceptance,
 *   matching passwords and a minimum of 8 characters.
 * - Pages.login — calls api.login; supports an optional 2FA authenticator
 *   code, forced password change, and a saved redirect destination.
 * - Pages.forgotPassword — reset with an authenticator code, or message
 *   the admin for a 24-hour one-time OTP (no email/SMTP reset link).
 * - Pages.resetPassword — sets a new password from a reset link token.
 * - Pages.verifyEmail — confirms an email verification token.
 *
 * Gotcha: the ?v= cache version in script tags must be bumped on every
 * release, or browsers may serve stale code.
 */
// Toggle password visibility for the input next to the clicked button.
Pages._pw=function(btn){const i=btn.previousElementSibling;if(i)i.type=i.type==='password'?'text':'password';};

// Register page. Validates the form, then calls api.register.
Pages.register=function(){
  document.getElementById('app').innerHTML=Templates.register();
  // Referral link: /register?ref=CODE — auto-fill the referral field so
  // the referrer gets counted (a bare link visit left it empty before).
  // A code that came from a link is LOCKED: the new user cannot change or
  // clear it — readonly + blur on focus, so a click does nothing — while
  // a manually typed code stays editable. Readonly still submits the code.
  try{
    const refCode=new URLSearchParams(window.location.search).get('ref')||new URLSearchParams(window.location.search).get('referral_code');
    if(refCode){const el=document.querySelector('#reg-form [name="ref"]');if(el){el.value=refCode;el.readOnly=true;el.setAttribute('tabindex','-1');el.style.background='#F1F5F9';el.addEventListener('focus',function(){el.blur();});var note=document.createElement('p');note.className='text-xs text-gray-400 mt-1';note.textContent="🔒 Locked — from your friend's referral link.";el.parentNode.insertBefore(note,el.nextSibling);}}
  }catch(e){}
  // Live username check: only a-z, 0-9, - and _ are allowed. While the
  // name is invalid, fetch a free suggestion and show it as a button.
  const _uname=document.querySelector('#reg-form [name="username"]');
  const _sugBox=document.getElementById('reg-user-suggest');
  let _sugTimer=null;
  if(_uname&&_sugBox){
    _uname.addEventListener('input',()=>{
      clearTimeout(_sugTimer);
      const v=_uname.value;
      if(!v||/^[a-z0-9_-]+$/.test(v)){_sugBox.classList.add('hidden');_sugBox.innerHTML='';return;}
      _sugTimer=setTimeout(async()=>{
        try{
          const d=await api.suggestUsername(v);
          if(!d.suggestions||!d.suggestions.length) return;
          _sugBox.innerHTML='Try: '+d.suggestions.map(s=>`<button type="button" class="text-orange-500 font-semibold" onclick="Pages._useUsername('${s}')">${s}</button>`).join(' &middot; ');
          _sugBox.classList.remove('hidden');
        }catch(e){}
      },300);
    });
  }
  document.getElementById('reg-form').onsubmit=async(e)=>{
    e.preventDefault();const f=e.target,err=document.getElementById('reg-err');err.classList.add('hidden');
    if(!document.getElementById('terms-ck').checked){err.textContent='Please accept Terms & Condition';err.classList.remove('hidden');return;}
    if(f.password.value!==f.cpw.value){err.textContent='Passwords do not match';err.classList.remove('hidden');return;}
    if(f.password.value.length<8){err.textContent='Password must be at least 8 characters';err.classList.remove('hidden');return;}
    const btn=document.getElementById('reg-btn');utils.loading(btn,true);
    try{
      await api.register({full_name:f.full_name.value,username:f.username.value,email:f.email.value,phone:f.phone.value,country_code:f.country_code.value,password:f.password.value,referral_code:f.ref.value});
      utils.toast('Registration successful! Please check your email.','success');
      App.navigate('/login');
    }catch(ex){err.textContent=ex.message;err.classList.remove('hidden');if(ex.suggestion){err.innerHTML=ex.message+' &mdash; Try: <button type="button" class="text-orange-500 font-semibold" onclick="Pages._useUsername(\''+ex.suggestion+'\')">'+ex.suggestion+'</button>';}}
    utils.loading(btn,false);
  };
};
// Fills the register username field with a suggested name.
Pages._useUsername=function(u){const el=document.querySelector('#reg-form [name="username"]');if(el)el.value=u;const b=document.getElementById('reg-user-suggest');if(b){b.classList.add('hidden');b.innerHTML='';}};

// Login page. Calls api.login, handles 2FA, forced password change,
// then loads the balance and redirects to the saved destination.
// A banned account (v128.27) gets the Account Banned screen instead.
Pages.login=function(){
  // Session invalidated by a ban while logged in (api.request saved
  // the ban info and redirected here): show the banned screen at once.
  // v128.37: do NOT consume the flag here. api.request ALSO hard-
  // navigates to /login, so Pages.login() renders once in-page and
  // once more after the reload — the old removeItem() ate the flag on
  // the first render and the reload showed the plain login form
  // instead of the banner (reported 1 Dec: "banner dekhachhe na").
  // The flag is cleared by the banner's Back to Login button instead.
  try{const saved=JSON.parse(sessionStorage.getItem('nx_banned')||'null');if(saved&&saved.banned){Pages._showBanned(saved);return;}}catch(e){}
  document.getElementById('app').innerHTML=Templates.login();
  document.getElementById('login-form').onsubmit=async(e)=>{
    e.preventDefault();
    const f=e.target,err=document.getElementById('login-err');
    err.classList.add('hidden');
    const btn=document.getElementById('login-btn');
    utils.loading(btn,true);
    try{
      const d=await api.login({username:f.username.value,password:f.password.value,totp_code:f.totp_code?.value||undefined});
      // Login succeeded but 2FA is required: reveal the code row.
      if(d.require_2fa){
        document.getElementById('login-2fa').classList.remove('hidden');
        document.getElementById('login-hint').textContent='Enter your 6-digit authenticator code.';
        if(Pages._initCodeRow){
          Pages._initCodeRow('login-code-row');
          document.getElementById('login-code-row').addEventListener('input',()=>{
            const h=document.getElementById('totp_hidden');if(h)h.value=Pages._getCode('login-code-row');
          });
        }
        utils.loading(btn,false);
        return;
      }
      api.setToken(d.token);
      document.getElementById('impersonation-banner')?.remove(); // normal login is never an impersonation
      App.state.user=d.user;
      // One-time temporary password: force the user to set a new one.
      if(d.force_password_change){
        utils.toast('Please set a new permanent password.','info');
        App.navigate('/change-password');
        return;
      }
      // Load balance
      try{const me=await api.getMe();App.state.balance=me.balance;App.state.user=me.user;}catch(e2){}
      // Redirect to saved destination or dashboard
      const redirect=sessionStorage.getItem('nx_redirect')||'/dashboard';
      sessionStorage.removeItem('nx_redirect');
      App.navigate(redirect);
    }catch(ex){
      // Banned account (v128.27): show the Account Banned screen with
      // the status, the specific reason and the appeal text.
      if(ex.data&&ex.data.banned){Pages._showBanned(ex.data);return;}
      err.textContent=ex.message;
      err.classList.remove('hidden');
    }
    utils.loading(btn,false);
  };
};

// Account Banned screen (v128.27): shown when a banned user tries to
// log in, or when a logged-in session is killed by a ban. Shows the
// account status, the specific ban reason, when it was banned, and the
// support/appeal text. The internal admin note is never shown here.
Pages._showBanned=function(ban){
  const esc=(s)=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const when=ban.banned_at?new Date(ban.banned_at*1000).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
  document.getElementById('app').innerHTML='<div style="max-width:480px;margin:60px auto 0;padding:0 16px">'
    +'<div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:16px;padding:28px 24px;text-align:center">'
    +'<div style="font-size:44px;line-height:1">⛔</div>'
    +'<h2 style="font-size:22px;font-weight:800;color:#991B1B;margin:14px 0 6px">Account Banned</h2>'
    +'<p style="font-size:14px;color:#7F1D1D;margin:0 0 18px">This account has been banned and cannot access Nexora FX.</p>'
    +'<div style="background:#fff;border:1px solid #FECACA;border-radius:12px;padding:14px 16px;text-align:left;font-size:14px">'
    +'<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0"><span style="color:#6B7280">Account Status</span><b style="color:#DC2626">Banned</b></div>'
    +'<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0"><span style="color:#6B7280">Reason</span><b style="text-align:right">'+esc(ban.reason_label||ban.reason||'—')+'</b></div>'
    +(when?'<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0"><span style="color:#6B7280">Banned On</span><b>'+when+'</b></div>':'')
    +'</div>'
    +(ban.appeal_text?'<p style="font-size:13px;color:#6B7280;line-height:1.5;margin:16px 0 0">'+esc(ban.appeal_text)+'</p>':'')
    +'<button onclick="try{sessionStorage.removeItem(\'nx_banned\')}catch(e){};Pages.login()" style="margin-top:20px;background:#DC2626;color:#fff;border:none;font-weight:700;font-size:14px;padding:11px 24px;border-radius:999px;cursor:pointer">Back to Login</button>'
    +'</div></div>';
};

// Switch the forgot-password screen between the authenticator-code
// option and the message-admin option.
Pages._showFpOpt=function(which){
  const a=document.getElementById('fp-auth-section'),m=document.getElementById('fp-msg-section');
  if(a)a.style.display=which==='auth'?'block':'none';
  if(m)m.style.display=which==='msg'?'block':'none';
  const ab=document.getElementById('fp-opt-auth'),mb=document.getElementById('fp-opt-msg');
  if(ab)ab.className=which==='auth'?'btn-primary':'btn-secondary';
  if(mb)mb.className=which==='msg'?'btn-primary':'btn-secondary';
};
// Forgot-password page. Offers two reset paths: authenticator code
// (api.resetViaAuthenticator, then api.resetPassword) or a message to
// the admin (api.forgetRequest) for a 24-hour one-time OTP.
Pages.forgotPassword=function(){
  document.getElementById('app').innerHTML=Components.topbarPublic('')
    +'<div class="min-h-screen bg-gray-50 flex items-center justify-center p-4">'
    +'<div class="w-full max-w-sm space-y-4">'
    +'<div class="bg-white rounded-2xl shadow-sm p-8">'
    +'<h1 class="text-2xl font-bold mb-2">Forgot Password</h1>'
    +'<p class="text-gray-400 text-sm mb-4">Choose how you want to reset your password:</p>'
    +'<div class="space-y-3">'
    +'<button type="button" id="fp-opt-auth" class="btn-primary" style="width:100%" onclick="Pages._showFpOpt(\'auth\')">1. Reset with Authenticator Code</button>'
    +'<button type="button" id="fp-opt-msg" class="btn-secondary" style="width:100%" onclick="Pages._showFpOpt(\'msg\')">2. Message Nexora FX for Help</button>'
    +'</div>'
    +'<p class="text-center text-sm mt-4"><a href="/login" class="text-orange-500">Back to Login</a></p>'
    +'</div>'
    +'<div id="fp-auth-section" class="bg-white rounded-2xl shadow-sm p-8">'
    +'<h2 class="text-lg font-bold mb-2">Authenticator Code</h2>'
    +'<p class="text-gray-400 text-sm mb-4">Open your authenticator app and enter the 6-digit code. This works only if you enabled authenticator before.</p>'
    +'<form id="fp-auth-form" class="space-y-4">'
    +'<div><label class="input-label">Username or Email</label><input name="account" type="text" class="input-field" placeholder="Your username or email" required></div>'
    +'<div><label class="input-label">Authenticator Code</label><input name="code" type="text" class="input-field" placeholder="6-digit code" required></div>'
    +'<div id="fp-auth-msg" class="hidden"></div>'
    +'<button type="submit" id="fp-auth-btn" class="btn-primary">Verify Code</button>'
    +'</form>'
    +'<form id="fp-newpw-form" class="space-y-4" style="display:none">'
    +'<div><label class="input-label">New Password</label><input name="password" type="password" class="input-field" required minlength="8"></div>'
    +'<div><label class="input-label">Confirm New Password</label><input name="confirm_password" type="password" class="input-field" required></div>'
    +'<div id="fp-newpw-msg" class="hidden"></div>'
    +'<button type="submit" id="fp-newpw-btn" class="btn-primary">Set New Password</button>'
    +'</form>'
    +'</div>'
    +'<div id="fp-msg-section" class="bg-white rounded-2xl shadow-sm p-8" style="display:none">'
    +'<h2 class="text-lg font-bold mb-2">Message Nexora FX for Help</h2>'
    +'<p class="text-gray-400 text-sm mb-4">Enter your registered email — a ticket opens with a live chat. Send your document there, Nexora FX will verify you and send a 24-hour OTP in the chat. The OTP works for 24 hours and you can log in with it many times until you change your password.</p>'
    +'<form id="fp-msg-form" class="space-y-4">'
    +'<div><label class="input-label">Email</label><input name="email" type="email" class="input-field" placeholder="Your registered email" required></div>'
    +'<input name="website" type="text" style="display:none" tabindex="-1" autocomplete="off">'
    +'<div id="fp-msg-result" class="hidden"></div>'
    +'<button type="submit" id="fp-msg-btn" class="btn-primary">Open Ticket</button>'
    +'</form>'
    +'<div id="fp-chat" style="display:none">'
    +'<div class="flex items-center gap-2 mb-3"><h3 class="font-bold flex-1" id="fp-chat-title">Password Help Ticket</h3><span class="text-xs text-green-600 font-semibold">● Live</span></div>'
    +'<div id="fp-chat-msgs" class="space-y-3 max-h-96 overflow-y-auto mb-3"></div>'
    +'<form id="fp-chat-form" class="space-y-3">'
    +'<textarea id="fp-chat-msg" class="input-field" rows="2" placeholder="Type your message..."></textarea>'
    +'<div class="flex items-center gap-3"><label for="fp-chat-file" class="btn-secondary text-xs" style="padding:8px 12px;cursor:pointer">📎 Attach document</label><input type="file" id="fp-chat-file" accept="image/*,.pdf" style="display:none"><span id="fp-chat-file-name" class="text-xs text-gray-400"></span></div>'
    +'<div id="fp-chat-err" class="alert-danger hidden"></div>'
    +'<button type="submit" id="fp-chat-btn" class="btn-primary">Send</button>'
    +'</form></div></div>'
    +'</div></div>';
  Pages._fpResetToken=null;
  document.getElementById('fp-auth-form').onsubmit=async(e)=>{
    e.preventDefault();const f=e.target,btn=document.getElementById('fp-auth-btn'),msg=document.getElementById('fp-auth-msg');utils.loading(btn,true);
    try{const r=await api.resetViaAuthenticator({account:f.account.value,code:f.code.value});Pages._fpResetToken=r.reset_token;document.getElementById('fp-auth-form').style.display='none';document.getElementById('fp-newpw-form').style.display='block';msg.className='hidden';}
    catch(ex){msg.className='alert-danger';msg.textContent=ex.message;msg.classList.remove('hidden');}
    utils.loading(btn,false);
  };
  document.getElementById('fp-newpw-form').onsubmit=async(e)=>{
    e.preventDefault();const f=e.target,btn=document.getElementById('fp-newpw-btn'),msg=document.getElementById('fp-newpw-msg');
    if(f.password.value!==f.confirm_password.value){msg.className='alert-danger';msg.textContent='Passwords do not match';msg.classList.remove('hidden');return;}
    utils.loading(btn,true);
    try{await api.resetPassword({token:Pages._fpResetToken,password:f.password.value});msg.className='alert-success';msg.textContent='Password changed successfully. You can now log in.';msg.classList.remove('hidden');document.getElementById('fp-newpw-form').style.display='none';}
    catch(ex){msg.className='alert-danger';msg.textContent=ex.message;msg.classList.remove('hidden');}
    utils.loading(btn,false);
  };
  document.getElementById('fp-msg-form').onsubmit=async(e)=>{
    e.preventDefault();const f=e.target,btn=document.getElementById('fp-msg-btn'),msg=document.getElementById('fp-msg-result');utils.loading(btn,true);
    try{const r=await api.forgetRequest({email:f.email.value,website:f.website.value});
      Pages._forgetTicket={id:r.request_id,token:r.access_token};
      try{sessionStorage.setItem('nx_forget_ticket',JSON.stringify(Pages._forgetTicket));}catch(_){}
      msg.className='hidden';Pages._openForgetChat();
    }
    catch(ex){msg.className='alert-danger';msg.textContent=ex.message;msg.classList.remove('hidden');}
    utils.loading(btn,false);
  };
  // Reopen a ticket chat started earlier in this tab.
  Pages._stopForgetPoll();
  try{const saved=JSON.parse(sessionStorage.getItem('nx_forget_ticket')||'null');if(saved&&saved.id&&saved.token){Pages._forgetTicket=saved;Pages._showFpOpt('msg');Pages._openForgetChat();}}catch(_){}
};

// Forget ticket live chat (logged-out user). Opens the ticket chat view,
// polls it every 3s, sends messages + one document (image/PDF, 5 MB).
Pages._escHtml=function(t){return String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
Pages._openForgetChat=function(){
  const t=Pages._forgetTicket;if(!t)return;
  document.getElementById('fp-msg-form').style.display='none';
  document.getElementById('fp-chat').style.display='block';
  document.getElementById('fp-chat-title').textContent='Password Help Ticket #'+t.id;
  Pages._forgetMsgCount=-1;
  Pages._refreshForgetMsgs(true);
  Pages._startForgetPoll();
  const file=document.getElementById('fp-chat-file');
  if(file)file.onchange=()=>{const n=document.getElementById('fp-chat-file-name');if(n)n.textContent=file.files[0]?file.files[0].name:'';};
  document.getElementById('fp-chat-form').onsubmit=async(e)=>{
    e.preventDefault();
    const msgEl=document.getElementById('fp-chat-msg'),fileEl=document.getElementById('fp-chat-file'),err=document.getElementById('fp-chat-err'),btn=document.getElementById('fp-chat-btn');
    err.classList.add('hidden');utils.loading(btn,true);
    try{
      const fd=new FormData();
      fd.append('token',t.token);
      if(msgEl.value.trim())fd.append('message',msgEl.value.trim());
      if(fileEl.files[0])fd.append('document',fileEl.files[0]);
      await api.sendForgetMessage(t.id,t.token,fd);
      msgEl.value='';fileEl.value='';document.getElementById('fp-chat-file-name').textContent='';
      utils.loading(btn,false);await Pages._refreshForgetMsgs(true);
    }catch(ex){err.textContent=ex.message;err.classList.remove('hidden');utils.loading(btn,false);}
  };
};
Pages._forgetMsgsHTML=function(msgs){return msgs.map(m=>`<div class="flex gap-3 ${m.sender_type==='admin'?'':'flex-row-reverse'}">
  <div class="w-8 h-8 rounded-full flex-shrink-0 ${m.sender_type==='admin'?'bg-orange-500 text-white':'bg-gray-200 text-gray-600'} flex items-center justify-center text-xs font-bold">${m.sender_type==='admin'?'A':'U'}</div>
  <div class="max-w-xs ${m.sender_type==='admin'?'bg-gray-50':'bg-orange-50 text-right ml-auto'} rounded-xl p-3">
    ${m.message?`<p class="text-sm">${Pages._escHtml(m.message)}</p>`:''}${m.attachment?`<p class="text-sm"><a href="${Pages._escHtml(m.attachment)}" target="_blank" class="text-orange-500 font-semibold">📎 View document</a></p>`:''}<p class="text-xs text-gray-400 mt-1">${utils.fmtDateTime(m.created_at)}</p>
  </div></div>`).join('');};
Pages._refreshForgetMsgs=async function(forceScroll){
  const t=Pages._forgetTicket,box=document.getElementById('fp-chat-msgs');
  if(!t||!box){Pages._stopForgetPoll();return;}
  try{
    const d=await api.getForgetChat(t.id,t.token);
    if(!document.getElementById('fp-chat-msgs')){Pages._stopForgetPoll();return;}
    if(d.messages.length===Pages._forgetMsgCount&&!forceScroll)return;
    const nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<100;
    box.innerHTML=Pages._forgetMsgsHTML(d.messages)||'<p class="text-center text-sm text-gray-400 py-4">No messages yet — send your document here, Nexora FX will reply.</p>';
    Pages._forgetMsgCount=d.messages.length;
    if(forceScroll||nearBottom)box.scrollTop=box.scrollHeight;
    if(d.request.status==='completed'||d.request.status==='rejected'){Pages._stopForgetPoll();}
  }catch(e){/* token/closed — poll stops silently */}
};
Pages._startForgetPoll=function(){Pages._stopForgetPoll();Pages._forgetPoll=setInterval(()=>{Pages._refreshForgetMsgs();},3000);};
Pages._stopForgetPoll=function(){if(Pages._forgetPoll){clearInterval(Pages._forgetPoll);Pages._forgetPoll=null;}};

// Reset-password page. Reads the token from the argument or the URL,
// then calls api.resetPassword. No token means show forgot-password.
Pages.resetPassword=async function(token){
  const t=token||new URLSearchParams(window.location.search).get('token');
  if(!t){Pages.forgotPassword();return;}
  document.getElementById('app').innerHTML=Components.topbarPublic('')
    +'<div class="min-h-screen bg-gray-50 flex items-center justify-center p-4">'
    +'<div class="w-full max-w-sm space-y-4">'
    +'<div class="bg-white rounded-2xl shadow-sm p-8">'
    +'<h1 class="text-2xl font-bold mb-2">Reset Password</h1>'
    +'<p class="text-gray-400 text-sm mb-4">Enter your new password below.</p>'
    +'<form id="rp-form" class="space-y-4">'
    +'<div><label class="input-label">New Password</label><input name="password" type="password" class="input-field" required minlength="8"></div>'
    +'<div><label class="input-label">Confirm Password</label><input name="confirm_password" type="password" class="input-field" required minlength="8"></div>'
    +'<div id="rp-msg" class="hidden"></div>'
    +'<button type="submit" id="rp-btn" class="btn-primary">Reset Password</button>'
    +'</form>'
    +'<p class="text-center text-sm mt-4"><a href="/login" class="text-orange-500">Back to Login</a></p>'
    +'</div></div></div>';
  document.getElementById('rp-form').onsubmit=async(e)=>{
    e.preventDefault();const f=e.target,btn=document.getElementById('rp-btn'),msg=document.getElementById('rp-msg');
    if(f.password.value!==f.confirm_password.value){msg.className='alert-danger';msg.textContent='Passwords do not match';msg.classList.remove('hidden');return;}
    utils.loading(btn,true);
    try{await api.resetPassword({token:t,password:f.password.value});msg.className='alert-success';msg.textContent='Password changed successfully. You can now log in.';msg.classList.remove('hidden');document.getElementById('rp-form').style.display='none';}
    catch(ex){msg.className='alert-danger';msg.textContent=ex.message;msg.classList.remove('hidden');}
    utils.loading(btn,false);
  };
};

// Email-verification page. Calls api.verifyEmail with the token from
// the argument or the URL and shows a success or invalid-link screen.
Pages.verifyEmail=async function(token){
  document.getElementById('app').innerHTML='<div class="min-h-screen flex items-center justify-center"><div class="text-center p-8"><div class="spinner page-loader mx-auto mb-4"></div><p>Verifying email...</p></div></div>';
  const t=token||new URLSearchParams(window.location.search).get('token');
  try{
    await api.verifyEmail(t);
    document.getElementById('app').innerHTML='<div class="min-h-screen flex items-center justify-center"><div class="bg-white rounded-2xl p-8 shadow text-center max-w-sm"><div class="text-5xl mb-4">✓</div><h1 class="text-xl font-bold mb-2">Email Verified!</h1><p class="text-gray-500 mb-6">Your email has been verified. You can now sign in.</p><a href="/login" class="btn-primary" style="display:inline-block;width:auto;padding:10px 28px">Sign In</a></div></div>';
  }catch(ex){
    document.getElementById('app').innerHTML='<div class="min-h-screen flex items-center justify-center"><div class="bg-white rounded-2xl p-8 shadow text-center max-w-sm"><div class="text-5xl mb-4">✕</div><h1 class="text-xl font-bold mb-2">Invalid Link</h1><p class="text-gray-500 mb-6">'+ex.message+'</p><a href="/login" class="btn-primary" style="display:inline-block;width:auto;padding:10px 28px">Go to Login</a></div></div>';
  }
};

