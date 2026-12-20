/* On-site ops: standalone platform layer.
   Replaces the Claude page services (database, file storage, downloads, assistant)
   with Supabase and your own server, and adds staff sign-in. */
(function(){
  'use strict';
  var CFG = window.ONSITE_CONFIG || {};
  var ready = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
  var sb = ready ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}) : null;
  var session = null, profile = null, signedIn, signedInP = new Promise(function(r){ signedIn = r; });
  var BUCKET = 'files';
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function uid(){return (crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2))}

  /* ---------- sign-in screen ---------- */
  var css = '#og{position:fixed;inset:0;z-index:100;background:#f5f5f2;display:flex;align-items:center;justify-content:center;padding:20px;font:16px/1.5 system-ui,sans-serif;color:#111}'+
    '#og .bx{background:#fff;border:1px solid #ddd;border-radius:16px;padding:24px;max-width:380px;width:100%;box-shadow:0 8px 30px rgb(0 0 0/.08)}'+
    '#og h1{font-size:22px;margin:0 0 4px}#og p{margin:6px 0 14px;color:#555;font-size:14px}#og label{display:block;font-size:14px;margin:10px 0 4px}'+
    '#og input{width:100%;box-sizing:border-box;font-size:16px;padding:10px 12px;border:1px solid #ccc;border-radius:10px}'+
    '#og button{width:100%;margin-top:14px;min-height:46px;border:0;border-radius:10px;background:#0b0b0b;color:#fff;font-weight:700;font-size:16px}'+
    '#og .lk{background:none;color:#0b0b0b;text-decoration:underline;font-weight:500;min-height:36px}#og .er{color:#b00020;font-size:14px;min-height:20px}'+
    '#acctBox{margin:12px;padding:10px;border-top:1px solid rgb(127 127 127/.3);font-size:13px}#acctBox button{margin-top:6px;border:1px solid rgb(127 127 127/.4);background:none;border-radius:8px;padding:6px 10px;color:inherit}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var gate = document.createElement('div'); gate.id = 'og'; gate.setAttribute('role','dialog'); gate.setAttribute('aria-label','Sign in');
  function showGate(mode, msg){
    var h;
    if(!ready){ h='<div class="bx"><h1>Setup needed</h1><p>This app can\u2019t reach its database. Add SUPABASE_URL and SUPABASE_ANON_KEY in your hosting settings, then redeploy. The setup guide walks through it.</p></div>'; }
    else if(mode==='setpw'){ h='<div class="bx"><h1>Choose your password</h1><p>You\u2019ll use it with your email to sign in.</p><form id="ogf"><label for="ogp">New password (at least 10 characters)</label><input id="ogp" type="password" autocomplete="new-password" minlength="10" required><div class="er" id="oge"></div><button type="submit">Save password</button></form></div>'; }
    else if(mode==='reset'){ h='<div class="bx"><h1>Reset your password</h1><p>We\u2019ll email you a link.</p><form id="ogf"><label for="oge2">Email</label><input id="oge2" type="email" autocomplete="email" required><div class="er" id="oge">'+esc(msg||'')+'</div><button type="submit">Send reset link</button></form><button class="lk" id="ogback">Back to sign in</button></div>'; }
    else { h='<div class="bx"><h1>On-site ops</h1><p>Sign in with the account your manager set up for you.</p><form id="ogf"><label for="oge2">Email</label><input id="oge2" type="email" autocomplete="email" required><label for="ogp">Password</label><input id="ogp" type="password" autocomplete="current-password" required><div class="er" id="oge">'+esc(msg||'')+'</div><button type="submit">Sign in</button></form><button class="lk" id="ogreset">Forgot password?</button></div>'; }
    gate.innerHTML = h; if(!gate.parentNode) document.body.appendChild(gate);
    var f = document.getElementById('ogf'), er = function(t){var e=document.getElementById('oge'); if(e) e.textContent=t;};
    var r = document.getElementById('ogreset'); if(r) r.onclick = function(){ showGate('reset'); };
    var b = document.getElementById('ogback'); if(b) b.onclick = function(){ showGate('signin'); };
    if(!f) return;
    f.onsubmit = function(ev){ ev.preventDefault();
      if(mode==='setpw'){ var p=document.getElementById('ogp').value; if(p.length<10){er('Use at least 10 characters.');return}
        sb.auth.updateUser({password:p}).then(function(x){ if(x.error) er(x.error.message); else { history.replaceState(null,'',location.pathname); onSession(x.data && session); } }); return; }
      if(mode==='reset'){ sb.auth.resetPasswordForEmail(document.getElementById('oge2').value.trim(),{redirectTo:location.origin+location.pathname}).then(function(x){ er(x.error?x.error.message:'If that email has an account, a reset link is on its way.'); }); return; }
      sb.auth.signInWithPassword({email:document.getElementById('oge2').value.trim(),password:document.getElementById('ogp').value}).then(function(x){ if(x.error) er('That email and password didn\u2019t match.'); });
    };
    var first = gate.querySelector('input'); if(first) setTimeout(function(){first.focus()},30);
  }
  function onSession(){
    if(!session) return;
    sb.from('profiles').select('id,email,full_name,role').eq('id',session.user.id).maybeSingle().then(function(r){
      profile = r.data || {email:session.user.email, role:'staff'};
      if(gate.parentNode) gate.parentNode.removeChild(gate);
      try{ if(!localStorage.getItem('onsite-me') && profile.full_name) localStorage.setItem('onsite-me', profile.full_name); }catch(e){}
      addAccountBox(); signedIn(true);
    });
  }
  function addAccountBox(){
    var nav = document.getElementById('nav'); if(!nav || document.getElementById('acctBox')) return;
    var d = document.createElement('div'); d.id='acctBox';
    d.innerHTML = 'Signed in as '+esc(profile.full_name||profile.email)+' \u00b7 '+(profile.role==='admin'?'Manager':'Staff')+'<br><button type="button" id="signOut">Sign out</button>';
    nav.appendChild(d);
    document.getElementById('signOut').onclick = function(){ sb.auth.signOut().then(function(){ location.reload(); }); };
  }
  function start(){
    if(!ready){ showGate(); return; }
    var hash = location.hash || '';
    var needPw = /type=(invite|recovery)/.test(hash);
    sb.auth.onAuthStateChange(function(ev, s){
      session = s;
      if(ev==='PASSWORD_RECOVERY'){ showGate('setpw'); return; }
      if(ev==='SIGNED_OUT'){ showGate('signin'); return; }
      if(s && (ev==='SIGNED_IN'||ev==='INITIAL_SESSION'||ev==='TOKEN_REFRESHED') && !profile){ if(needPw){ needPw=false; showGate('setpw'); } else onSession(); }
      if(!s && ev==='INITIAL_SESSION') showGate('signin');
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', start); else start();

  /* ---------- database (same shape the app already uses) ---------- */
  var listeners = {};    // kind -> [fn]
  var docListeners = {}; // path -> [fn]
  var cache = {};        // kind -> {path: data}
  var loaded = {};
  var channel = null;
  function isPriv(path){ return path.indexOf('private/')===0; }
  function kindOf(path){ return path.split('/')[0]; }
  function emitKind(kind){
    var rows = cache[kind] || {};
    var snap = {docs:Object.keys(rows).map(function(p){var d=rows[p];return {id:p.slice(kind.length+1), data:function(){return JSON.parse(JSON.stringify(d))}}}), metadata:{fromCache:!loaded[kind]}};
    (listeners[kind]||[]).forEach(function(fn){ try{fn(snap)}catch(e){console.error(e)} });
    Object.keys(docListeners).forEach(function(p){ if(kindOf(p)===kind){ var d=rows[p]; (docListeners[p]||[]).forEach(function(fn){ try{fn({exists:!!d, data:function(){return d?JSON.parse(JSON.stringify(d)):undefined}})}catch(e){console.error(e)} }); } });
  }
  function loadKind(kind){
    var all = {}, from = 0, size = 1000;
    function page(){
      return sb.from('records').select('path,data').eq('kind',kind).range(from, from+size-1).then(function(r){
        if(r.error) throw r.error;
        r.data.forEach(function(x){ all[x.path]=x.data; });
        if(r.data.length===size){ from+=size; return page(); }
        cache[kind]=all; loaded[kind]=true; emitKind(kind);
      });
    }
    return page();
  }
  function subscribe(){
    if(channel) return;
    channel = sb.channel('records-all').on('postgres_changes',{event:'*',schema:'public',table:'records'},function(p){
      var row = p.new && p.new.path ? p.new : p.old; if(!row || !row.path) return;
      var kind = row.kind || kindOf(row.path); cache[kind] = cache[kind] || {};
      if(p.eventType==='DELETE') delete cache[kind][row.path]; else cache[kind][row.path] = p.new.data;
      emitKind(kind);
    }).subscribe();
  }
  function errWrap(e){ var x = new Error((e&&e.message)||'Request failed'); x.code = (e&&e.code==='42501')?'invalid_argument':'failed'; return x; }
  var db = {
    collection: function(kind){ return {
      onSnapshot: function(fn, onErr){
        (listeners[kind]=listeners[kind]||[]).push(fn);
        subscribe();
        if(loaded[kind]) emitKind(kind); else loadKind(kind).catch(function(e){ if(onErr) onErr(errWrap(e)); });
        return function(){ listeners[kind]=listeners[kind].filter(function(f){return f!==fn}); };
      }}; },
    doc: function(path){ return {
      set: function(data){
        if(isPriv(path)) return sb.from('private_records').upsert({path:path, data:data, updated_at:new Date().toISOString()}).then(function(r){ if(r.error) throw errWrap(r.error); });
        var kind = kindOf(path); cache[kind]=cache[kind]||{}; cache[kind][path]=data;
        return sb.from('records').upsert({path:path, kind:kind, data:data, updated_at:new Date().toISOString()}).then(function(r){ if(r.error) throw errWrap(r.error); });
      },
      delete: function(){
        if(isPriv(path)) return sb.from('private_records').delete().eq('path',path).then(function(r){ if(r.error) throw errWrap(r.error); });
        var kind = kindOf(path); if(cache[kind]) delete cache[kind][path];
        return sb.from('records').delete().eq('path',path).then(function(r){ if(r.error) throw errWrap(r.error); });
      },
      get: function(){
        var t = isPriv(path)?'private_records':'records';
        return sb.from(t).select('data').eq('path',path).maybeSingle().then(function(r){ if(r.error) throw errWrap(r.error); var d=r.data&&r.data.data; return {exists:!!d, data:function(){return d}}; });
      },
      onSnapshot: function(fn, onErr){
        (docListeners[path]=docListeners[path]||[]).push(fn); subscribe();
        var kind = kindOf(path);
        if(loaded[kind]) emitKind(kind); else loadKind(kind).catch(function(e){ if(onErr) onErr(errWrap(e)); });
        return function(){};
      }}; }
  };

  /* ---------- files ---------- */
  var EXT = {'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','text/csv':'csv','text/plain':'txt','video/mp4':'mp4','video/webm':'webm','audio/mpeg':'mp3','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/wav':'wav','audio/x-wav':'wav','audio/webm':'weba','audio/ogg':'ogg'};
  function upload(file, opts, priv){
    var type = (opts&&opts.type) || file.type || 'application/octet-stream';
    if(file.size > 50*1024*1024) return Promise.reject(Object.assign(new Error('That file is over 50 MB.'),{code:'too_large'}));
    var name = (priv?'private/':'')+uid()+'.'+(EXT[type]||'bin');
    return sb.storage.from(BUCKET).upload(name, file, {contentType:type, upsert:false}).then(function(r){
      if(r.error) throw Object.assign(new Error(r.error.message),{code:'failed'});
      return {id:name, contentType:type, sizeBytes:file.size};
    });
  }
  var assets = { upload:function(f,o){return upload(f,o,false)}, uploadPrivate:function(f,o){return upload(f,o,true)} };
  // The app links files as /_blob/<id>. Swap those for short-lived signed links.
  var signed = {};
  function resolve(el, attr){
    var v = el.getAttribute(attr); if(!v || v.indexOf('/_blob/')!==0) return;
    var id = decodeURIComponent(v.slice(7)); el.setAttribute('data-blob', id);
    if(attr==='href') el.setAttribute('href','#');
    else el.removeAttribute(attr);
    var hit = signed[id]; if(hit && hit.exp > Date.now()){ el.setAttribute(attr, hit.url); return; }
    sb.storage.from(BUCKET).createSignedUrl(id, 3600).then(function(r){
      if(r.error || !r.data) { if(attr==='href') el.setAttribute('title','You don\u2019t have access to this file.'); return; }
      signed[id] = {url:r.data.signedUrl, exp:Date.now()+50*60*1000}; el.setAttribute(attr, r.data.signedUrl);
    });
  }
  function scan(root){
    if(!root.querySelectorAll) return;
    if(root.getAttribute){ ['src','href'].forEach(function(a){ if(root.getAttribute(a)&&root.getAttribute(a).indexOf('/_blob/')===0) resolve(root,a); }); }
    root.querySelectorAll('[src^="/_blob/"]').forEach(function(e){resolve(e,'src')});
    root.querySelectorAll('[href^="/_blob/"]').forEach(function(e){resolve(e,'href')});
  }
  new MutationObserver(function(ms){ ms.forEach(function(m){ if(m.type==='attributes') scan(m.target); else m.addedNodes.forEach(function(n){ if(n.nodeType===1) scan(n); }); }); })
    .observe(document.documentElement, {subtree:true, childList:true, attributes:true, attributeFilter:['src','href']});

  /* ---------- downloads ---------- */
  var downloads = { save: function(o){ return new Promise(function(res){
    var blob = o.data instanceof Blob ? o.data : new Blob([o.data], {type: /\.csv$/i.test(o.filename)?'text/csv':/\.html?$/i.test(o.filename)?'text/html':'application/octet-stream'});
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = o.filename; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); res(); }, 500);
  }); } };

  /* ---------- assistant ---------- */
  function sample(msgs, opts){
    opts = opts || {};
    return sb.auth.getSession().then(function(r){
      var tok = r.data && r.data.session && r.data.session.access_token;
      return fetch('/api/ai', {method:'POST', signal:opts.signal, headers:{'Content-Type':'application/json','Authorization':'Bearer '+tok}, body:JSON.stringify({messages:msgs})});
    }).then(function(res){
      return res.json().catch(function(){return {}}).then(function(j){
        if(!res.ok){ var e = new Error(j.error||'failed'); e.code = res.status===429?'rate_limited':'failed'; e.text = j.error; throw e; }
        if(opts.onText) opts.onText({text:j.text});
        return {text:j.text||'', truncated:!!j.truncated};
      });
    }).catch(function(e){ if(e && e.name==='AbortError'){ var c=new Error('Stopped'); c.code='cancelled'; throw c; } throw e; });
  }
  sample.limits = function(){ return Promise.resolve({tools:false}); };

  /* ---------- what the app calls ---------- */
  window.claude = {
    use: function(name){
      if(!ready) return Promise.resolve(null);
      return signedInP.then(function(){
        if(name==='db') return db;
        if(name==='assets') return assets;
        if(name==='downloads') return downloads;
        if(name==='sample') return sample;
        return null;
      });
    },
    hot: null
  };
  window.ONSITE_PROFILE = function(){ return profile; };
})();
