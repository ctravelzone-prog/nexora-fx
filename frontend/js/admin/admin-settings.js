/*
 * admin-settings.js — Site Settings / CMS page.
 *
 * Renders /admin/settings: hero title/subtitle, announcement bar, header
 * and top bar (brand name with one color picker per word, tagline, header
 * background, Log In / Sign Up toggles) and the Media Library (logo, hero
 * image and favicon uploads).
 * Key functions: AdminPages.settings, AdminPages._renderBrandColors,
 * AdminPages._upMedia, AdminPages._resetFavicon.
 *
 * Gotchas:
 * - Brand word colors are stored as a JSON array of hex colors, one per
 *   word; typing a new brand name keeps picks by word index, and the last
 *   word defaults to orange (#f97316).
 * - Resetting the favicon saves an empty favicon_url, which restores the
 *   default /assets/favicon.ico.
 * - Money is integer cents everywhere; display with utils.fmtMoney.
 * - Admin API calls go through adminApi in js/admin-api.js.
 * - Showcase accounts (is_showcase=1) are demo accounts with DISPLAY
 *   balances set by the admin; they are excluded from all admin totals,
 *   ledgers and reports.
 * - Bump the ?v= cache version in script tags on every release, or
 *   browsers keep serving stale code.
 */
// Renders /admin/settings: hero text, header / top bar controls and the
  // Media Library. Loads current values via adminApi.getSettings.
AdminPages.settings=async function(){
  try{
    const s=await adminApi.getSettings();
    AdminComponents.layout(`<h2 class="font-bold text-lg mb-4">Site Settings / CMS</h2>
    <form id="settings-form" class="space-y-4">
      <div class="card space-y-3"><h3 class="font-bold mb-2">Hero / Landing</h3>
        <div><label class="input-label">Hero Title</label><input name="hero_title" type="text" value="${s.hero_title||''}" class="input-field"></div>
        <div><label class="input-label">Hero Subtitle</label><input name="hero_subtitle" type="text" value="${s.hero_subtitle||''}" class="input-field"></div>
        <div><label class="input-label">Announcement Bar</label><input name="announcement_bar" type="text" value="${s.announcement_bar||''}" class="input-field" placeholder="Leave empty to hide"></div>
        <div><label class="input-label">Footer About Text</label><textarea name="footer_about" class="input-field" rows="2">${s.footer_about||''}</textarea></div>
      </div>
      <div class="card space-y-3"><h3 class="font-bold mb-2">Ban Appeal Text</h3>
        <p class="text-xs text-gray-400">Shown on the Account Banned screen when a banned user tries to log in. Leave empty to use the default text.</p>
        <div><label class="input-label">Support / Appeal Text</label><textarea name="ban_appeal_text" class="input-field" rows="2" placeholder="If you believe this is a mistake, please contact Nexora FX Support.">${(s.ban_appeal_text||'').replace(/</g,'&lt;')}</textarea></div>
      </div>
      <div class="card space-y-3"><h3 class="font-bold mb-2">Header / Top Bar</h3>
        <p class="text-xs text-gray-400">Controls the top header bar (logo, brand name, Log In / Sign Up buttons) on the landing and public pages.</p>
        <div><label class="input-label">Brand Name</label><input name="header_brand_name" type="text" value="${(s.header_brand_name||'Nexora FX').replace(/"/g,'&quot;')}" class="input-field" placeholder="Nexora FX" oninput="AdminPages._renderBrandColors()"></div>
        <div><label class="input-label">Brand Name Word Colors — pick a color for each word</label><div id="brand-colors" class="space-y-2"></div></div>
        <div><label class="input-label">Tagline (under brand name — leave empty to hide)</label><input name="header_tagline" type="text" value="${(s.header_tagline===undefined?'COPY TRADING PLATFORM':s.header_tagline).replace(/"/g,'&quot;')}" class="input-field" placeholder="COPY TRADING PLATFORM"></div>
        <div><label class="input-label">Header Background Color</label><input name="header_bg" type="color" value="${s.header_bg||'#ffffff'}" class="input-field" style="height:44px;padding:4px"></div>
        <label class="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" name="header_show_login" ${s.header_show_login!=='0'?'checked':''} class="accent-orange-500"> Show Log In button</label>
        <label class="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" name="header_show_signup" ${s.header_show_signup!=='0'?'checked':''} class="accent-orange-500"> Show Sign Up button</label>
      </div>
      <div class="card space-y-3"><h3 class="font-bold mb-2">Media Library</h3>
        <div><label class="input-label">Logo Upload (PNG with transparency)</label><input type="file" id="logo-file" accept="image/png" class="input-field"><button type="button" onclick="AdminPages._upMedia('logo','/api/admin/settings/logo')" class="btn-secondary text-sm mt-2" style="padding:8px 16px">Upload Logo</button>${s.logo_url?`<img src="${s.logo_url}" class="h-8 mt-2" alt="Logo">`:''}</div>
        <div><label class="input-label">Hero Image Upload</label><input type="file" id="hero-file" accept="image/*" class="input-field"><button type="button" onclick="AdminPages._upMedia('hero','/api/admin/settings/hero-image')" class="btn-secondary text-sm mt-2" style="padding:8px 16px">Upload Hero Image</button>${s.hero_image_url?`<img src="${s.hero_image_url}" class="h-16 mt-2 rounded" alt="Hero">`:''}</div>
        <div><label class="input-label">Favicon Upload (ICO or PNG — browser tab icon)</label><input type="file" id="favicon-file" accept=".ico,.png,.jpg,.jpeg" class="input-field"><button type="button" onclick="AdminPages._upMedia('favicon','/api/admin/settings/favicon')" class="btn-secondary text-sm mt-2" style="padding:8px 16px">Upload Favicon</button>${s.favicon_url?`<div class="flex items-center gap-3 mt-2"><img src="${s.favicon_url}" class="h-8 w-8" alt="Favicon"><button type="button" onclick="AdminPages._resetFavicon()" class="btn-secondary text-sm" style="padding:6px 12px">Reset to default</button></div>`:''}</div>
      </div>
      <div id="set-err" class="alert-danger hidden"></div>
      <button type="submit" id="set-btn" class="btn-primary">Save Settings</button>
    </form>`,'Site Settings / CMS');
    // Brand word colors: one color picker per word of the brand name.
    // First render uses the saved colors; typing a new brand name keeps picks by index.
    let _savedColors=null;
    try{ _savedColors=JSON.parse(s.header_brand_word_colors||'null'); }catch(e){ _savedColors=null; }
    AdminPages._renderBrandColors(_savedColors);
    document.getElementById('settings-form').onsubmit=async(e)=>{
      e.preventDefault();const f=e.target,err=document.getElementById('set-err'),btn=document.getElementById('set-btn');
      err.classList.add('hidden');utils.loading(btn,true);
      const _cols=[...document.querySelectorAll('#brand-colors input[type="color"]')].map(c=>c.value);
      try{await adminApi.saveSettings({hero_title:f.hero_title.value,hero_subtitle:f.hero_subtitle.value,announcement_bar:f.announcement_bar.value,footer_about:f.footer_about.value,ban_appeal_text:f.ban_appeal_text.value,header_brand_name:f.header_brand_name.value,header_brand_word_colors:JSON.stringify(_cols),header_tagline:f.header_tagline.value,header_bg:f.header_bg.value,header_show_login:f.header_show_login.checked?'1':'0',header_show_signup:f.header_show_signup.checked?'1':'0'});utils.toast('Settings saved!','success');}
      catch(ex){err.textContent=ex.message;err.classList.remove('hidden');}
      utils.loading(btn,false);
    };
  }catch(e){document.getElementById('admin-app').innerHTML=`<p class="p-8 text-red-500">${e.message}</p>`;}
};
// Builds one color picker per word of the brand name. Saved colors are
  // reused by word index; the last word defaults to orange (#f97316),
  // other words to near-black (#111827).
AdminPages._renderBrandColors=function(saved){
  const inp=document.querySelector('#settings-form input[name="header_brand_name"]');
  const box=document.getElementById('brand-colors');
  if(!inp||!box) return;
  const words=(inp.value.trim()||'Nexora FX').split(/\s+/);
  const prev=Array.isArray(saved)&&saved.length===words.length?saved.map(c=>String(c||'').toLowerCase()):[...box.querySelectorAll('input[type="color"]')].map(c=>c.value);
  box.innerHTML=words.map((w,i)=>{
    const def=i===words.length-1?'#f97316':'#111827';
    const val=(prev[i]&&/^#[0-9a-f]{6}$/.test(prev[i]))?prev[i]:def;
    return '<label class="flex items-center gap-3 text-sm"><span class="w-24 font-medium truncate">'+w.replace(/</g,'&lt;')+'</span><input type="color" value="'+val+'" class="w-12 h-8 cursor-pointer" style="padding:2px" oninput="this.nextElementSibling.textContent=this.value"><span class="text-gray-400 text-xs">'+val+'</span></label>';
  }).join('');
};
// Uploads the chosen logo / hero / favicon file as FormData to the
  // given endpoint via api.upload, then reloads the settings page.
AdminPages._upMedia=async function(field,ep){
  const fi=document.getElementById(`${field}-file`);
  if(!fi?.files[0]){utils.toast('Select file first','error');return;}
  const fd=new FormData();fd.append(field,fi.files[0]);
  try{await api.upload(ep,fd,true);utils.toast('Uploaded!','success');AdminPages.settings();}
  catch(e){utils.toast(e.message,'error');}
};
// Clears favicon_url via adminApi.saveSettings, which restores the
  // default /assets/favicon.ico, then reloads the settings page.
AdminPages._resetFavicon=async function(){
  try{await adminApi.saveSettings({favicon_url:''});utils.toast('Favicon reset to default','success');AdminPages.settings();}
  catch(e){utils.toast(e.message,'error');}
};
