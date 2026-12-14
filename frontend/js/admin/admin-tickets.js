/*
 * admin-tickets.js — Support Tickets list and ticket detail view.
 *
 * Renders /admin/tickets (list with priority and status) and the ticket
 * detail page: live message thread with an admin reply form and a
 * Close / Reopen button.
 * Key functions: AdminPages.tickets, AdminPages.viewTicket,
 * AdminPages._ticketMsgsHTML, AdminPages._refreshTicketMsgs,
 * AdminPages._startTicketPoll, AdminPages._stopTicketPoll.
 *
 * Gotchas:
 * - An open ticket polls every 3s for new messages; the 1s list
 *   auto-refresh in admin-app.js skips pages while a ticket is open, so
 *   the ticket's own poll is the only updater.
 * - The thread only re-renders when the message HTML changed, and only
 *   scrolls to the bottom when the admin was already near the bottom.
 * - Money is integer cents everywhere; display with utils.fmtMoney.
 * - Admin API calls go through adminApi in js/admin-api.js.
 * - Showcase tickets (v128.43): showcase accounts' tickets live in
 *   the showcase DB; the list merges them in with a SHOWCASE badge
 *   and view/reply/status pass is_showcase so the server routes to
 *   the right DB. (Showcase money stays excluded from admin totals.)
 * - Bump the ?v= cache version in script tags on every release, or
 *   browsers keep serving stale code.
 */
// Renders /admin/tickets: the support ticket list (priority, status).
  // Fetches up to 50 rows via adminApi.getTickets.
AdminPages.tickets=async function(){
  AdminPages._stopTicketPoll();
  try{
    const _gen=AdminApp._gen;
    const tickets=await adminApi.getTickets({limit:50});if(_gen!==AdminApp._gen)return;
    AdminComponents.layout(`<h2 class="font-bold text-lg mb-4">Support Tickets</h2>
    <div class="overflow-x-auto"><table class="data-table"><thead><tr><th>ID</th><th>User</th><th>Subject</th><th>Priority</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead><tbody>
      ${tickets.map(t=>`<tr><td data-label="ID">#${t.id}</td><td data-label="User">${t.full_name} (@${t.username})${t.is_showcase?' <span style="display:inline-block;font-size:10px;font-weight:700;color:#92400E;background:#FEF3C7;border:1px solid #FDE68A;border-radius:999px;padding:1px 7px;vertical-align:1px">SHOWCASE</span>':''}</td><td data-label="Subject" class="font-semibold max-w-xs truncate">${t.subject}</td><td data-label="Priority">${t.priority==='high'?'<span class="badge badge-red">High</span>':'<span class="badge badge-gray">Normal</span>'}</td><td data-label="Status">${utils.statusBadge(t.status)}</td><td data-label="Date" class="text-xs">${utils.fmtDate(t.created_at)}</td><td data-label="Actions"><button onclick="AdminPages.viewTicket(${t.id},${t.is_showcase?1:0})" class="btn-secondary text-xs" style="padding:4px 8px">View</button></td></tr>`).join('')}
      ${tickets.length===0?'<tr><td colspan="7" class="text-center py-8 text-gray-400">No tickets</td></tr>':''}
    </tbody></table></div>`,'Support Tickets');
  }catch(e){document.getElementById('admin-app').innerHTML=`<p class="p-8 text-red-500">${e.message}</p>`;}
};
// Stops the ticket message poll and clears the active ticket state.
AdminPages._stopTicketPoll=function(){if(AdminPages._ticketPoll){clearInterval(AdminPages._ticketPoll);AdminPages._ticketPoll=null;}AdminPages._activeTicketId=null;AdminPages._activeTicketStatus=null;AdminPages._activeTicketShowcase=0;AdminPages._ticketPollBusy=false;};
// Builds the chat-style message HTML: admin replies right (orange),
  // user messages left (grey), each with a timestamp.
AdminPages._ticketMsgsHTML=function(msgs){return msgs.map(m=>`<div class="flex gap-3 ${m.sender_type==='admin'?'flex-row-reverse':''}">
            <div class="w-8 h-8 rounded-full flex-shrink-0 ${m.sender_type==='admin'?'bg-orange-500 text-white':'bg-gray-200 text-gray-600'} flex items-center justify-center text-xs font-bold">${m.sender_type==='admin'?'A':'U'}</div>
            <div class="max-w-md ${m.sender_type==='admin'?'bg-orange-50 ml-auto':'bg-gray-50'} rounded-xl p-3">
              <p class="text-sm text-left leading-relaxed">${utils.formatTicketMsg(m.message)}</p><p class="text-xs text-gray-400 mt-1 ${m.sender_type==='admin'?'text-right':''}">${utils.fmtDateTime(m.created_at)}</p>
            </div></div>`).join('');};
// Poll tick: reloads one ticket via adminApi.getTicket, updates the
  // status badge if it changed, and re-renders only when messages changed.
AdminPages._refreshTicketMsgs=async function(id,forceScroll){
  const box=document.getElementById('admin-ticket-msgs');
  if(!box||AdminPages._activeTicketId!==id){AdminPages._stopTicketPoll();return;}
  if(AdminPages._ticketPollBusy)return;AdminPages._ticketPollBusy=true;
  try{
    const t=await adminApi.getTicket(id,AdminPages._activeTicketShowcase);
    if(!document.getElementById('admin-ticket-msgs')||AdminPages._activeTicketId!==id){AdminPages._stopTicketPoll();return;}
    const badge=document.getElementById('admin-ticket-status-badge');
    if(badge&&t.status!==AdminPages._activeTicketStatus){badge.innerHTML=utils.statusBadge(t.status);AdminPages._activeTicketStatus=t.status;}
    const html=AdminPages._ticketMsgsHTML(t.messages);
    if(box.innerHTML!==html){
      const nearBottom=forceScroll||(box.scrollHeight-box.scrollTop-box.clientHeight<120);
      box.innerHTML=html;
      if(nearBottom)box.scrollTop=box.scrollHeight;
    }
  }catch(e){}
  AdminPages._ticketPollBusy=false;
};
// Starts the 3s message poll for the open ticket.
AdminPages._startTicketPoll=function(id,isShowcase){
  AdminPages._stopTicketPoll();AdminPages._activeTicketId=id;AdminPages._activeTicketShowcase=isShowcase?1:0;
  AdminPages._ticketPoll=setInterval(()=>{AdminPages._refreshTicketMsgs(id);},3000); // Poll every 3s for new replies while a ticket is open.
};
// Renders one ticket: subject, live message thread, reply form and
  // Close / Reopen. Loads via adminApi.getTicket; replies go through
  // adminApi.replyTicket and status changes via updateTicketStatus.
AdminPages.viewTicket=async function(id,isShowcase){
  AdminPages._stopTicketPoll();
  try{
    const t=await adminApi.getTicket(id,isShowcase);
    AdminComponents.layout(`<div class="w-full">
      <div class="flex items-center gap-3 mb-4"><button onclick="AdminPages.tickets()" class="p-2 rounded-lg hover:bg-gray-100">\u2190 Tickets</button><h2 class="font-bold text-lg flex-1">${t.subject}${t.is_showcase?' <span style="display:inline-block;font-size:10px;font-weight:700;color:#92400E;background:#FEF3C7;border:1px solid #FDE68A;border-radius:999px;padding:1px 7px;vertical-align:2px">SHOWCASE</span>':''}</h2><span id="admin-ticket-status-badge">${utils.statusBadge(t.status)}</span><span class="text-xs text-green-600 font-semibold">\u25cf Live</span></div>
      <div class="card mb-4">
        <div id="admin-ticket-msgs" class="space-y-4 max-h-96 overflow-y-auto">
          ${AdminPages._ticketMsgsHTML(t.messages)}
        </div>
      </div>
      <div class="card">
        <h3 class="font-bold mb-3">Admin Reply</h3>
        <form id="admin-reply-form" class="space-y-3">
          <textarea id="admin-reply-msg" class="input-field" rows="3" placeholder="Type your reply..." required></textarea>
          <div id="ar-err" class="alert-danger hidden"></div>
          <div class="flex gap-3">
            <button type="submit" id="ar-btn" class="btn-primary flex-1">Send Reply</button>
            <button type="button" onclick="adminApi.updateTicketStatus(${t.id},{status:'${t.status==='closed'?'open':'closed'}',is_showcase:${t.is_showcase?1:0}}).then(()=>{utils.toast('Status updated','success');AdminPages.viewTicket(${t.id},${t.is_showcase?1:0});}).catch(e=>utils.toast(e.message,'error'))" class="btn-secondary" style="padding:10px 16px">${t.status==='closed'?'Reopen':'Close'} Ticket</button>
          </div>
        </form>
      </div>
    </div>`,'Support Ticket');
    const box=document.getElementById('admin-ticket-msgs');if(box)box.scrollTop=box.scrollHeight;
    AdminPages._startTicketPoll(id,t.is_showcase);
    AdminPages._activeTicketStatus=t.status;
    document.getElementById('admin-reply-form').onsubmit=async(e)=>{
      e.preventDefault();const msg=document.getElementById('admin-reply-msg').value,err=document.getElementById('ar-err'),btn=document.getElementById('ar-btn');
      err.classList.add('hidden');utils.loading(btn,true);
      try{await adminApi.replyTicket(t.id,{message:msg,is_showcase:t.is_showcase?1:0});document.getElementById('admin-reply-msg').value='';utils.loading(btn,false);utils.toast('Reply sent!','success');await AdminPages._refreshTicketMsgs(id,true);}
      catch(ex){err.textContent=ex.message;err.classList.remove('hidden');utils.loading(btn,false);}
    };
  }catch(e){document.getElementById('admin-app').innerHTML=`<p class="p-8 text-red-500">${e.message}</p>`;}
};
