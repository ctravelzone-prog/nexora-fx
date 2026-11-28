/*
 * admin-campaigns.js — Campaigns page (v128.26).
 *
 * Renders /admin/campaigns: the admin creates, edits, enables/disables
 * and deletes dashboard banner campaigns. The user dashboard shows the
 * active campaign ending soonest (see routes/campaigns.js).
 * Key functions: AdminPages.campaigns, AdminPages._campEdit,
 * AdminPages._campSave, AdminPages._campToggle, AdminPages._campDelete.
 *
 * Gotchas:
 * - Campaigns are Super Admin only and every change is audit-logged.
 * - The end date is stored as unixepoch seconds; the form uses a
 *   datetime-local input, so it is converted both ways here.
 * - A campaign shows on the user dashboard only while it is ON and its
 *   end date is still in the future.
 */
AdminPages.campaigns = async function() {
  try {
    const list = await adminApi.getCampaigns();
    const now = Math.floor(Date.now() / 1000);
    const fmtEnd = (ts) => {
      const d = new Date(ts * 1000);
      return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };
    const statusOf = (c) => {
      if (!c.is_active) return '<span class="pill pill-gray text-xs">OFF</span>';
      if (c.end_at <= now) return '<span class="pill pill-gray text-xs">Ended</span>';
      return '<span class="pill text-xs" style="background:#DCFCE7;color:#15803D">Live</span>';
    };
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    AdminComponents.layout(`<h2 class="font-bold text-lg mb-4">Campaigns</h2>
    <div class="alert-warning mb-4 text-sm">Dashboard banners — the active campaign ending soonest shows to all users. Changes are audit-logged. Super Admin only.</div>
    <div class="card space-y-4 mb-6">
      <h3 class="font-bold" id="camp-form-title">New Campaign</h3>
      <form id="camp-form" class="space-y-4">
        <input type="hidden" name="id" value="">
        <div class="grid grid-cols-2 gap-4">
          <div><label class="input-label">Campaign Name (internal)</label><input name="name" type="text" class="input-field" placeholder="e.g. Double Grow Up — $1,000" required></div>
          <div><label class="input-label">Badge Text</label><input name="badge" type="text" class="input-field" placeholder="e.g. 30-DAY CAMPAIGN" value="30-DAY CAMPAIGN"></div>
          <div class="col-span-2"><label class="input-label">Headline (shown on the banner)</label><input name="headline" type="text" class="input-field" placeholder="e.g. Deposit $1,000 — Double Grow Up" required></div>
          <div class="col-span-2"><label class="input-label">Description</label><textarea name="desc" rows="2" class="input-field" placeholder="e.g. Deposit $1,000 or more and Nexora FX will try to double grow up your balance within 30 days."></textarea></div>
          <div><label class="input-label">Minimum Deposit ($)</label><input name="mindep" type="number" step="0.01" min="0" value="1000" class="input-field"></div>
          <div><label class="input-label">End Date &amp; Time</label><input name="end" type="datetime-local" class="input-field" required></div>
          <div><label class="input-label">Status</label><label class="nx-sw"><input type="checkbox" name="active" checked><span class="nx-sw-track"><span class="nx-sw-knob"></span></span><span class="nx-sw-state">ON</span></label></div>
        </div>
        <p class="text-xs text-gray-400">The banner shows the headline, description, a live countdown to the end date, and a Deposit button. Users can dismiss it with × — it comes back for a new campaign.</p>
        <div id="camp-err" class="alert-danger hidden"></div>
        <div class="flex gap-2">
          <button type="submit" id="camp-btn" class="btn-primary">Create Campaign</button>
          <button type="button" id="camp-cancel" class="btn-secondary hidden" onclick="AdminPages._campReset()">Cancel Edit</button>
        </div>
      </form>
    </div>
    <div class="card">
      <h3 class="font-bold mb-3">All Campaigns (${list.length})</h3>
      ${list.length ? `<div class="overflow-x-auto"><table class="w-full text-sm">
        <thead><tr class="text-left text-gray-400 border-b"><th class="py-2 pr-3">Campaign</th><th class="py-2 pr-3">Min Deposit</th><th class="py-2 pr-3">Ends</th><th class="py-2 pr-3">Status</th><th class="py-2">Actions</th></tr></thead>
        <tbody>${list.map((c) => `<tr class="border-b">
          <td class="py-2 pr-3"><div class="font-bold">${esc(c.name)}</div><div class="text-xs text-gray-400">${esc(c.badge_text)} · ${esc(c.headline)}</div></td>
          <td class="py-2 pr-3">$${(c.min_deposit_cents / 100).toFixed(2)}</td>
          <td class="py-2 pr-3">${fmtEnd(c.end_at)}</td>
          <td class="py-2 pr-3">${statusOf(c)}</td>
          <td class="py-2"><div class="flex gap-2 flex-wrap">
            <button class="btn-secondary text-xs" style="padding:6px 12px" onclick="AdminPages._campEdit(${c.id})">Edit</button>
            <button class="btn-secondary text-xs" style="padding:6px 12px" onclick="AdminPages._campToggle(${c.id},${c.is_active ? 0 : 1})">${c.is_active ? 'Turn OFF' : 'Turn ON'}</button>
            <button class="btn-secondary text-xs" style="padding:6px 12px;color:#DC2626" onclick="AdminPages._campDelete(${c.id})">Delete</button>
          </div></td>
        </tr>`).join('')}</tbody>
      </table></div>` : '<p class="text-sm text-gray-400">No campaigns yet — create the first one above.</p>'}
    </div>
    <style>.nx-sw{display:inline-flex;align-items:center;gap:10px;cursor:pointer;padding:8px 0}.nx-sw input{display:none}.nx-sw-track{width:54px;height:28px;border-radius:999px;background:#cbd5e1;position:relative;transition:background .2s;flex:none}.nx-sw-knob{position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .2s;box-shadow:0 1px 3px rgba(0,0,0,.3)}.nx-sw input:checked + .nx-sw-track{background:#f97316}.nx-sw input:checked + .nx-sw-track .nx-sw-knob{left:29px}.nx-sw-state{font-weight:700;font-size:14px}</style>`);
    AdminPages._campList = list;
    document.getElementById('camp-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, err = document.getElementById('camp-err'), btn = document.getElementById('camp-btn');
      err.classList.add('hidden'); utils.loading(btn, true);
      try {
        const d = {
          name: f.name.value.trim(),
          badge_text: f.badge.value.trim() || 'CAMPAIGN',
          headline: f.headline.value.trim(),
          description: f.desc.value.trim(),
          min_deposit_cents: Math.round(parseFloat(f.mindep.value || '0') * 100),
          end_at: f.end.value ? new Date(f.end.value).toISOString() : '',
          is_active: f.active.checked ? 1 : 0,
        };
        if (f.id.value) await adminApi.updateCampaign(f.id.value, d);
        else await adminApi.createCampaign(d);
        utils.toast(f.id.value ? 'Campaign updated!' : 'Campaign created!', 'success');
        AdminPages.campaigns();
      } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); }
      utils.loading(btn, false);
    };
  } catch (e) { AdminComponents.layout(`<p class="p-8 text-red-500">${e.message}</p>`); }
};
// Fill the form with one campaign for editing.
AdminPages._campEdit = function(id) {
  const c = (AdminPages._campList || []).find((x) => x.id === id);
  if (!c) return;
  const f = document.getElementById('camp-form');
  if (!f) return;
  f.id.value = c.id;
  f.name.value = c.name;
  f.badge.value = c.badge_text;
  f.headline.value = c.headline;
  f.desc.value = c.description || '';
  f.mindep.value = (c.min_deposit_cents / 100).toFixed(2);
  const d = new Date(c.end_at * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  f.end.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  f.active.checked = !!c.is_active;
  document.getElementById('camp-form-title').textContent = 'Edit Campaign';
  document.getElementById('camp-btn').textContent = 'Save Changes';
  document.getElementById('camp-cancel').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
};
// Reset the form back to "New Campaign".
AdminPages._campReset = function() {
  const f = document.getElementById('camp-form');
  if (!f) return;
  f.reset();
  f.id.value = '';
  f.badge.value = '30-DAY CAMPAIGN';
  f.mindep.value = '1000';
  f.active.checked = true;
  document.getElementById('camp-form-title').textContent = 'New Campaign';
  document.getElementById('camp-btn').textContent = 'Create Campaign';
  document.getElementById('camp-cancel').classList.add('hidden');
};
// Turn one campaign ON or OFF.
AdminPages._campToggle = async function(id, on) {
  if (!utils.confirm(on ? 'Turn this campaign ON? It will show on the user dashboard.' : 'Turn this campaign OFF? It will disappear from the user dashboard.')) return;
  try { await adminApi.updateCampaign(id, { is_active: on }); utils.toast(on ? 'Campaign is live!' : 'Campaign turned off.', 'success'); AdminPages.campaigns(); }
  catch (ex) { utils.toast(ex.message, 'error'); }
};
// Delete one campaign (with confirmation).
AdminPages._campDelete = async function(id) {
  if (!utils.confirm('Delete this campaign? Users will no longer see its banner.')) return;
  try { await adminApi.deleteCampaign(id); utils.toast('Campaign deleted.', 'success'); AdminPages.campaigns(); }
  catch (ex) { utils.toast(ex.message, 'error'); }
};
