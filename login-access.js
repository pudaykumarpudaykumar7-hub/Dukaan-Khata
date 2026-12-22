(function(){
  function getSB(){
    if(window.dkSupabase)return window.dkSupabase;
    if(window.supabase&&window.supabase.createClient){
      window.dkSupabase=window.supabase.createClient(
        "https://nzsldzyjpxwyyrdwkphp.supabase.co",
        "sb_publishable_k3ZPG1Wuqm3KFzoQAXnByA_YTMLkUG-",
        {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}
      );
    }
    return window.dkSupabase;
  }
  function esc2(v){
    return String(v??"").replace(/[&<>"']/g,function(c){return({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])});
  }
  function phone2(v){
    let d=String(v??"").replace(/\D/g,"");
    if(d.length===12&&d.startsWith("91"))d=d.slice(2);
    if(d.length===13&&d.startsWith("0091"))d=d.slice(4);
    return d;
  }
  function money2(v){
    if(typeof window.money==="function")return window.money(v);
    return "₹"+Number(v||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
  }
  function closeCustomer2(){
    document.getElementById("dkCustomerFullScreen")?.remove();
    document.body.classList.remove("dk-customer-mode");
    loginAccess2();
  }

  function renderGlobalCustomerAccounts2(accounts,customerPhone,customerPin){
    const root=document.getElementById("dkCustomerFullScreen");
    if(!root)return;
    root.className="dk-customer-fullscreen";
    root.style.cssText="position:fixed;inset:0;z-index:2147483001;background:#f8fafc;display:block;padding:0;overflow:auto;";
    const safe=Array.isArray(accounts)?accounts:[];
    const esc=esc2;
    const money=money2;
    const date=t=>{const d=new Date(t?.date||t?.created_at||Date.now());return Number.isNaN(d.getTime())?"—":d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})};
    const itemRows=t=>{
      let raw=t?.lines??t?.items??t?.itemLines??t?.products??t?.productItems??[];
      if(typeof raw==="string"){try{raw=JSON.parse(raw)}catch(e){raw=[]}}
      if(!Array.isArray(raw)&&raw&&typeof raw==="object")raw=[raw];
      if(!Array.isArray(raw)||!raw.length)return "";
      return raw.map(i=>'<div class="dk-exec-record"><div class="dk-record-icon">🛍️</div><div class="dk-record-main"><b>'+esc(i?.name??i?.itemName??i?.productName??i?.title??"Item")+'</b><small>Qty: '+Math.max(1,Number(i?.qty??i?.quantity??1)||1)+' • '+date(t)+'</small></div><strong>'+money(Number(i?.total??i?.amount)||((Number(i?.price??i?.rate??i?.unitPrice)||0)*(Number(i?.qty??i?.quantity)||1)))+'</strong></div>').join("");
    };
    const accountCards=safe.map((a,index)=>{
      const c=a.customer||{},shop=a.shop||{},tx=Array.isArray(a.transactions)?a.transactions:[];
      const sales=tx.filter(t=>t.type==="sale"),payments=tx.filter(t=>t.type==="payment"&&Number(t.amount)>0);
      const total=sales.reduce((n,t)=>n+(Number(t.total)||0),0),paid=payments.reduce((n,t)=>n+(Number(t.amount)||0),0),due=Math.max(0,total-paid);
      const normalized=phone2(shop.phone),tel=normalized.length===10?"+91"+normalized:(String(shop.phone||"").trim());
      const items=sales.slice().reverse().map(t=>itemRows(t)).join("")||'<div class="dk-empty">No item details recorded</div>';
      const bills=sales.slice().reverse().map(t=>'<div class="dk-exec-record"><div class="dk-record-icon">🧾</div><div class="dk-record-main"><b>Bill</b><small>'+date(t)+'</small></div><strong>'+money(Number(t.total)||0)+'</strong></div>').join("")||'<div class="dk-empty">No bills found</div>';
      const paymentRows=payments.slice().reverse().map(t=>'<div class="dk-exec-record"><div class="dk-record-icon">💳</div><div class="dk-record-main"><b>Payment received</b><small>'+date(t)+(t.mode?" • "+esc(t.mode):"")+'</small></div><strong class="dk-customer-paid">+'+money(Number(t.amount)||0)+'</strong></div>').join("")||'<div class="dk-empty">No payments recorded</div>';
      return '<section class="dk-customer-login-card" style="max-width:900px;text-align:left;margin:0 auto 18px"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><span class="dk-login-badge">REGISTERED SHOP '+(index+1)+'</span><h2 style="margin:8px 0 3px">'+esc(shop.name||"Dukaan")+'</h2><p style="margin:0;color:#64748b">'+esc(shop.address||"")+'</p><small>Customer: '+esc(c.name||"Customer")+'</small></div>'+(tel.replace(/\D/g,"").length>=10?'<a class="dk-customer-call-owner" href="tel:'+esc(tel)+'">☎ Call Owner</a>':'<span class="dk-customer-call-owner-unavailable">Owner phone not available</span>')+'</div><div class="dk-customer-summary dk-exec-summary"><div><small>TOTAL TAKEN</small><b>'+money(total)+'</b></div><div><small>TOTAL PAID</small><b class="dk-customer-paid">'+money(paid)+'</b></div><div><small>TOTAL DUE</small><b class="dk-customer-due">'+money(due)+'</b></div></div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>🛍️</span><div><h3>Items Taken</h3></div></div>'+items+'</div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>🧾</span><div><h3>My Bills</h3></div></div>'+bills+'</div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>💳</span><div><h3>Payment History</h3></div></div>'+paymentRows+'</div></section>';
    }).join("");
    root.innerHTML='<div class="dk-customer-home"><header class="dk-customer-home-head"><button class="dk-customer-home-back" id="dkGlobalBack" type="button">←</button><div class="dk-customer-brand"><div class="dk-customer-brand-icon">👤</div><div><b>Dukaan Khata</b><small>My Customer Space</small></div></div><div style="display:flex;align-items:center;gap:8px"><button id="dkCustomerNotificationBell2" type="button" aria-label="Customer notifications" style="position:relative;border:1px solid #d7e1eb;border-radius:12px;padding:10px 13px;background:#fff;font-size:20px;cursor:pointer">🔔 <span id="dkCustomerNotificationDot2" style="display:none;position:absolute;right:7px;top:6px;width:8px;height:8px;border-radius:50%;background:#dc2626"></span></button><span class="dk-customer-secure">🔒 Read Only</span></div></header><main class="dk-customer-home-main" style="max-width:1000px"><div class="dk-customer-welcome"><span class="dk-login-badge">CUSTOMER ACCESS</span><h1>My <strong>Shops & Khata</strong></h1><p>'+safe.length+' registered shop account(s) found for your verified mobile number.</p></div>'+(safe.length?accountCards:'<section class="dk-customer-login-card"><h2>No shop records found</h2><p>No shop has registered this verified mobile number yet. Ask your shopkeeper to check the number saved in your customer record.</p></section>')+'<button type="button" class="dk-login-close" id="dkCustomerLogout2">↪ Sign out</button></main></div>';
    root.querySelector("#dkGlobalBack")?.addEventListener("click",()=>openCustomer2(true));
    root.querySelector("#dkCustomerNotificationBell2")?.addEventListener("click",async()=>{
      let panel=root.querySelector("#dkCustomerNotificationPanel2");
      if(panel){panel.remove();return}
      panel=document.createElement("section");panel.id="dkCustomerNotificationPanel2";
      panel.style.cssText="position:fixed;inset:0;z-index:2147483005;background:#f8fafc;overflow:auto;padding:18px;box-sizing:border-box";
      panel.innerHTML='<div style="max-width:760px;margin:0 auto"><header style="display:flex;align-items:center;justify-content:space-between;gap:12px"><div><small style="font-weight:800;color:#176b4d">DUKAAN KHATA</small><h2 style="margin:4px 0 12px">My Notifications</h2></div><button id="dkCustomerNotificationClose2" type="button" style="border:1px solid #dbe3ea;border-radius:10px;background:white;padding:10px 14px">← Back</button></header><p style="color:#64748b">Bill, item, payment and outstanding updates for this mobile number.</p><div class="dk-push-setting"><div class="dk-push-setting-copy"><span class="dk-push-setting-icon">🔔</span><span><strong>Phone notifications</strong><small id="dkPushStateLabel2">Checking status…</small></span></div><button id="dkCustomerNotificationEnable2" class="dk-push-switch" type="button" role="switch" aria-checked="false" aria-label="Phone notifications"><span></span></button></div><div id="dkCustomerNotificationStatus2" role="status" style="margin:12px 0"></div><div id="dkCustomerNotificationRows2"></div><p style="font-size:12px;color:#64748b">Your PIN is the shared customer PIN 2007. It is not unique proof of identity.</p></div>';
      root.appendChild(panel);
      const status=panel.querySelector("#dkCustomerNotificationStatus2"),rows=panel.querySelector("#dkCustomerNotificationRows2");
      panel.querySelector("#dkCustomerNotificationClose2")?.addEventListener("click",()=>panel.remove());
      const load=async()=>{
        if(!window.dkFetchCustomerNotifications){status.textContent="Notification service is loading. Refresh and try again.";return}
        status.textContent="Loading notifications…";
        try{
          const result=await window.dkFetchCustomerNotifications(customerPhone,customerPin);
          const list=Array.isArray(result.notifications)?result.notifications:[];
          status.textContent=list.length?list.length+" notification(s)":"No notifications yet.";
          rows.innerHTML='<div style="display:flex;justify-content:flex-end;margin:10px 0"><button id="dkCustomerClearAll2" type="button" '+(list.length?'':'disabled')+' style="border:1px solid #fecaca;background:#fff1f2;color:#b91c1c;border-radius:10px;padding:9px 13px;font-weight:800">Clear All</button></div>'+ (list.length?list.map(n=>'<article data-customer-notice-id="'+esc(n.id||"")+'" style="background:white;border:1px solid #e2e8f0;border-radius:14px;padding:14px;margin:10px 0;touch-action:pan-y;user-select:none;-webkit-user-select:none"><b>'+esc(n.title||"Account update")+'</b><p style="margin:7px 0;color:#334155">'+esc(n.body||"Your account has been updated.")+'</p><small style="color:#64748b">'+esc(n.createdAt?new Date(n.createdAt).toLocaleString("en-IN"):"")+'</small><small style="display:block;color:#94a3b8;margin-top:8px">Long press to delete</small></article>').join(""):'<div style="text-align:center;padding:28px 12px;color:#64748b">✓<h3 style="color:#334155">No notifications</h3><p>You’re all caught up.</p></div>');
          panel.querySelector("#dkCustomerClearAll2")?.addEventListener("click",async()=>{
            if(!list.length||!confirm("Clear all notifications? This will not delete your bills or customer data."))return;
            status.textContent="Clearing notifications…";
            try{const response=await fetch("https://us-central1-dukaan-khata-a517c.cloudfunctions.net/clearCustomerNotifications",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({phone:customerPhone,pin:customerPin})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not clear notifications.");await load();}
            catch(error){status.textContent=error.message||"Could not clear notifications."}
          });
          let pressTimer=null,pressedCard=null;
          const cancelPress=()=>{if(pressTimer)clearTimeout(pressTimer);pressTimer=null;pressedCard=null};
          rows.querySelectorAll("[data-customer-notice-id]").forEach(card=>{
            card.addEventListener("pointerdown",()=>{cancelPress();pressedCard=card;pressTimer=setTimeout(async()=>{
              const id=card.getAttribute("data-customer-notice-id");if(!id)return;
              if(!confirm("Delete this notification?"))return;
              status.textContent="Deleting notification…";
              try{const response=await fetch("https://us-central1-dukaan-khata-a517c.cloudfunctions.net/deleteCustomerNotification",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({phone:customerPhone,pin:customerPin,notificationId:id})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not delete notification.");await load();}
              catch(error){status.textContent=error.message||"Could not delete notification."}
            },650)});
            ["pointerup","pointerleave","pointercancel"].forEach(event=>card.addEventListener(event,cancelPress));
            card.addEventListener("contextmenu",event=>event.preventDefault());
          });
        }catch(e){status.textContent=e.message||"Could not load notifications."}
      };
      const pushToggle=panel.querySelector("#dkCustomerNotificationEnable2");
      const pushLabel=panel.querySelector("#dkPushStateLabel2");
      const syncPushToggle=()=>{let saved=null;try{saved=localStorage.getItem("dk_customer_push_enabled");}catch(e){}const permission=window.Notification?.permission;const on=permission==="granted"&&saved!=="off";pushToggle?.setAttribute("aria-checked",String(on));pushToggle?.classList.toggle("is-on",on);if(pushLabel)pushLabel.textContent=on?"On · saved on this device":(permission==="denied"?"Blocked in browser settings":"Off · tap to enable");};
      syncPushToggle();
      pushToggle?.addEventListener("click",async()=>{
        if(window.Notification?.permission==="granted"){let saved="on";try{saved=localStorage.getItem("dk_customer_push_enabled")||"on";}catch(e){}if(saved==="on"){status.textContent="Phone notifications are already enabled. To disable them, use Android Settings → Apps → Chrome → Notifications.";return;}try{localStorage.setItem("dk_customer_push_enabled","on");}catch(e){}syncPushToggle();status.textContent="Phone notifications are on.";return;}
        status.textContent="Requesting notification permission…";
        try{await window.dkEnableCustomerNotifications(customerPhone,customerPin);try{localStorage.setItem("dk_customer_push_enabled","on");}catch(e){}status.textContent="Notifications are enabled on this device and this preference is saved.";syncPushToggle();}
        catch(e){status.textContent=e.message||"Could not enable phone notifications.";syncPushToggle();}
      });
      await load();
    });
    
    root.querySelector("#dkCustomerLogout2")?.addEventListener("click",async()=>{try{await getCustomerSB()?.auth.signOut()}catch(e){};openCustomer2(true)});
  }
  function openCustomer2(hideBack){
    document.getElementById("modal")?.classList.add("hidden");
    document.getElementById("dkCustomerFullScreen")?.remove();
    document.getElementById("dkLoginAccessStandalone")?.remove();

    const root=document.createElement("div");
    root.id="dkCustomerFullScreen";
    root.className="dk-login-access-overlay";
    root.style.cssText="position:fixed;inset:0;z-index:2147483001;background:rgba(7,12,24,.78);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto";
    root.innerHTML='<div class="dk-access-shell" style="width:min(520px,100%);max-height:calc(100vh - 40px);overflow:auto;position:relative"><div class="dk-access-head"><div class="dk-access-icon">👤</div><div><span class="dk-login-badge">DUKAAN KHATA</span><h2>Customer Login</h2><p>View your items, bills, payments and outstanding balance.</p></div></div><section style="padding:4px 0 0"><label class="dk-customer-label">Mobile number<input id="customerLoginPhone" class="search dk-customer-phone-input" inputmode="tel" autocomplete="tel" placeholder="Enter registered mobile number" style="width:100%;box-sizing:border-box"></label><label class="dk-customer-label" style="display:block;margin-top:12px">Common customer PIN<input id="customerLoginPin" class="search dk-customer-phone-input" inputmode="numeric" autocomplete="current-password" type="password" maxlength="4" placeholder="Enter 4-digit PIN" style="width:100%;box-sizing:border-box"></label><button id="dkCustomerViewBtn" class="dk-login-action dk-login-primary dk-customer-view-btn" type="button" style="width:100%;margin-top:16px">View My Khata <span>→</span></button><div id="dkCustomerStatus" role="status" style="margin-top:12px;min-height:20px;font-weight:700;font-size:13px"></div><div class="dk-customer-home-features" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px"><span>🛍️ Items Taken</span><span>🧾 Bills</span><span>₹ Taken / Paid / Due</span><span>☎ Call Shop Owners</span></div></section><button type="button" class="dk-login-close" id="dkCustomerBack" style="margin-top:14px">← Back</button></div>';
    document.body.appendChild(root);
    const input=root.querySelector("#customerLoginPhone"),pinInput=root.querySelector("#customerLoginPin"),btn=root.querySelector("#dkCustomerViewBtn"),status=root.querySelector("#dkCustomerStatus");
    root.querySelector("#dkCustomerBack")?.addEventListener("click",()=>{root.remove();loginAccess2()});

    async function lookup(){
      const q=phone2(input?.value),pin=String(pinInput?.value||"").trim();
      if(!q||q.length!==10){status.textContent="Enter a valid 10-digit Indian mobile number.";input?.focus();return}
      if(pin!=="2007"){status.textContent="Incorrect customer PIN.";pinInput?.focus();return}
      const sb=getSB();if(!sb){status.textContent="Customer access is still loading. Please try again.";return}
      btn.disabled=true;status.textContent="Loading your Khata…";
      try{
        const {data,error}=await sb.functions.invoke("customer-pin-portal",{body:{action:"login",phone:q,pin}});
        if(error||data?.error)throw new Error(data?.error||"Could not load your Khata.");
        const accounts=Array.isArray(data?.accounts)?data.accounts:[];
        if(!accounts.length){status.textContent="No shop records found for this mobile number.";return}
        renderGlobalCustomerAccounts2(accounts,q,pin);
      }catch(e){status.textContent=e?.message||"Could not connect. Please try again."}
      finally{btn.disabled=false}
    }
    btn?.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();lookup()});
    input?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();lookup()}});
    pinInput?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();lookup()}});
    setTimeout(()=>input?.focus(),100);
  }

  async function customerPinManager2(){
    const sb=getSB();
    if(!sb){alert("Owner login is still loading.");return}
    const {data:{session}}=await sb.auth.getSession();
    if(!session){alert("Please sign in as the shop owner first.");return}
    window.modal('<div class="dk-login-shell"><div class="dk-login-top"><div class="dk-login-icon">🔐</div><div><span class="dk-login-badge">OWNER TOOLS</span><h2>Customer PINs</h2></div></div><p class="dk-login-sub">Set a 4–6 digit PIN for each customer. Customers use their registered mobile number and this PIN to view only matching Khata records.</p><div id="dkPinManagerStatus">Loading customer list…</div><div id="dkPinManagerList"></div><button class="dk-login-close" onclick="openOwnerLogin()">← Back</button></div>');
    const status=document.getElementById("dkPinManagerStatus"),list=document.getElementById("dkPinManagerList");
    try{
      const {data,error}=await sb.functions.invoke("customer-pin-portal",{body:{action:"list_customers"}});
      if(error||data?.error)throw new Error(data?.error||"Could not load customers.");
      const customers=Array.isArray(data?.customers)?data.customers:[];
      if(!customers.length){status.textContent="No synced customers with valid 10-digit mobile numbers were found. Open the owner dashboard online and sync your data first.";return}
      status.textContent="Choose a customer and save a PIN.";
      list.innerHTML=customers.map((c,i)=>'<div style="border:1px solid #e2e8f0;border-radius:14px;padding:12px;margin:10px 0"><b>'+esc2(c.name)+'</b><div style="color:#64748b;font-size:13px;margin:3px 0 9px">+'+'91 '+esc2(c.phone)+'</div><div style="display:flex;gap:8px"><input class="search" type="password" inputmode="numeric" maxlength="6" placeholder="Set 4–6 digit PIN" id="dkPinValue'+i+'" style="min-width:0;flex:1"><button type="button" class="dk-login-action dk-login-primary" data-index="'+i+'" style="width:auto;padding:10px 14px">Save PIN</button></div><div id="dkPinStatus'+i+'" style="font-size:12px;margin-top:6px"></div></div>').join("");
      list.querySelectorAll("button[data-index]").forEach(button=>button.addEventListener("click",async()=>{
        const i=Number(button.dataset.index),c=customers[i],field=document.getElementById("dkPinValue"+i),note=document.getElementById("dkPinStatus"+i),pin=String(field?.value||"").trim();
        if(!/^\d{4,6}$/.test(pin)){note.textContent="Enter 4–6 digits.";return}
        button.disabled=true;note.textContent="Saving securely…";
        try{
          const {data,error}=await sb.functions.invoke("customer-pin-portal",{body:{action:"set_pin",customerId:c.id,pin}});
          if(error||data?.error)throw new Error(data?.error||"Could not save PIN.");
          field.value="";note.textContent="PIN saved. Share it privately with the customer.";
        }catch(e){note.textContent=e.message||"Could not save PIN."}
        finally{button.disabled=false}
      }));
    }catch(e){status.textContent=e.message||"Could not load customer list."}
  }

  async function owner2(){
    const sb=getSB();
    if(!sb){alert("Owner login is still loading. Please try again.");return}
    const {data:{session}}=await sb.auth.getSession();
    if(session?.user){
      const u=session.user, name=u.user_metadata?.full_name||u.user_metadata?.name||u.email?.split("@")[0]||"Owner";
      window.modal('<div class="dk-login-shell dk-login-signed"><div class="dk-login-top"><div class="dk-login-icon">👤</div><span class="dk-login-badge">OWNER ACCOUNT</span></div><h2>'+esc2(name)+'</h2><p class="dk-login-sub">'+esc2(u.email||"Google account")+'</p><button class="dk-login-action dk-login-primary" id="dkOpenDashboard">⌂ Open Full Dashboard <span>→</span></button><button class="dk-login-action" id="dkOtherOwner">⇄ Login with another owner account <span>→</span></button><button class="dk-login-action dk-logout" id="dkOwnerLogout">↪ Logout</button><button class="dk-login-close" onclick="closeModal()">× Close</button></div>');
      document.getElementById("dkOpenDashboard")?.addEventListener("click",()=>{window.showPage?.("home");window.closeModal?.()});
      document.getElementById("dkOtherOwner")?.addEventListener("click",()=>startOwnerGoogle2());;

      document.getElementById("dkOwnerLogout")?.addEventListener("click",async()=>{await sb.auth.signOut({scope:"local"});window.closeModal?.();window.toast?.("Logged out")});
      return;
    }
    window.modal('<div class="dk-login-shell"><div class="dk-login-top"><div class="dk-login-icon">🏪</div><div><span class="dk-login-badge">OWNER LOGIN</span><h2>Full Access</h2></div></div><p class="dk-login-sub">Sign in with the owner Google account to access the complete dashboard.</p><button class="dk-login-action dk-google" id="dkOwnerGoogle"><span class="dk-google-logo">G</span><span><b>Continue with Google</b><small>Fast • Secure • No password</small></span><strong>→</strong></button><button class="dk-login-close" onclick="openDukaanLogin()">← Back</button></div>');
    document.getElementById("dkOwnerGoogle")?.addEventListener("click",startOwnerGoogle2);
  }
  async function startOwnerGoogle2(){
    const sb=getSB();
    if(!sb){alert("Google login is still loading.");return}
    // Do not sign out before starting OAuth: the immediate SIGNED_OUT event
    // can interrupt the login UI. Google account selection is forced instead.
    sessionStorage.setItem("dk_owner_login_pending","1");
    sessionStorage.setItem("dk_login_role","owner");
    const redirectTo=window.location.origin+window.location.pathname;
    const {error}=await sb.auth.signInWithOAuth({provider:"google",options:{redirectTo,queryParams:{prompt:"select_account"}}});
    if(error){sessionStorage.removeItem("dk_owner_login_pending");sessionStorage.removeItem("dk_login_role");alert("Google login could not start: "+error.message)}
  }

  function customerPortal2(customerId){
    const customers=Array.isArray(window.state?.customers)?window.state.customers:[];
    const c=customers.find(x=>String(x.id)===String(customerId));
    if(!c){alert("Customer record not found.");return}
    const tx=Array.isArray(window.state?.tx)?window.state.tx.filter(t=>String(t.customerId)===String(c.id)||String(t.customer_id)===String(c.id)):[];
    const sales=tx.filter(t=>t.type==="sale");
    const payments=tx.filter(t=>t.type==="payment"&&Number(t.amount)>0);
    const salesTotal=sales.reduce((s,t)=>s+(Number(t.total)||0),0);
    const paid=payments.reduce((s,t)=>s+(Number(t.amount)||0),0);
    const due=Math.max(0,salesTotal-paid);
    const date=t=>new Date(t.date||Date.now()).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});

    function itemList2(t){
      let raw=t?.lines??t?.items??t?.itemLines??t?.products??t?.productItems??[];
      if(typeof raw==="string"){
        try{raw=JSON.parse(raw)}catch(e){raw=[]}
      }
      if(!Array.isArray(raw)&&raw&&typeof raw==="object")raw=[raw];
      return Array.isArray(raw)?raw.filter(Boolean):[];
    }
    function itemName2(i){return i?.name??i?.itemName??i?.productName??i?.title??"Item"}
    function itemQty2(i){return Math.max(1,Number(i?.qty??i?.quantity??1)||1)}
    function itemUnit2(i){return Number(i?.price??i?.rate??i?.cost??i?.unitPrice??0)||0}
    function itemTotal2(i){
      const explicit=Number(i?.total??i?.amount);
      const unit=itemUnit2(i),qty=itemQty2(i);
      return Number.isFinite(explicit)&&explicit>0?explicit:unit*qty;
    }

    /* Allocate recorded payments FIFO across taken items so the customer can
       see which items are paid and which item value is still outstanding. */
    let paymentPool=paid;
    const takenItems=[];
    sales.slice().sort((a,b)=>new Date(a.date||0)-new Date(b.date||0)).forEach(t=>{
      // Dukaan Khata stores Add Many Items as t.lines. Keep t.items as a legacy fallback.
      const rawItems=itemList2(t);
      const items=rawItems.length?rawItems:[{name:"Items",qty:1,price:Number(t.total)||0,total:Number(t.total)||0}];
      items.forEach(i=>{
        const qty=itemQty2(i);
        const unit=itemUnit2(i);
        const itemTotal=itemTotal2(i);
        const value=itemTotal>0?itemTotal:0;
        const paidHere=Math.min(paymentPool,value);
        paymentPool=Math.max(0,paymentPool-paidHere);
        const remaining=Math.max(0,value-paidHere);
        takenItems.push({name:itemName2(i),qty,unit,value,paidHere,remaining,date:date(t)});
      });
    });
    const paidItems=takenItems.filter(i=>i.value>0&&i.paidHere>0);
    const dueItems=takenItems.filter(i=>i.value>0&&i.remaining>0);

    const itemRow=(i,mode)=>{
      const amount=mode==="paid"?i.paidHere:i.remaining;
      const unit=i.unit>0?money2(i.unit):"—";
      const title=esc2(i.name)+" "+unit;
      return '<div class="dk-exec-record"><div class="dk-record-icon">'+(mode==="paid"?"🟢":"🔴")+'</div><div class="dk-record-main"><b style="font-size:17px">'+title+'</b><small>Qty: '+i.qty+' • '+i.date+' • Item total: '+money2(i.value)+'</small></div><strong class="'+(mode==="paid"?"dk-customer-paid":"dk-customer-due")+'">'+money2(amount)+'</strong></div>';
    };

    const allItemRows=takenItems.length?takenItems.slice().reverse().map(i=>'<div class="dk-exec-record"><div class="dk-record-icon">🛍️</div><div class="dk-record-main"><b>'+esc2(i.name)+'</b><small>Qty: '+i.qty+' • Unit price: '+(i.unit>0?money2(i.unit):"—")+' • '+i.date+'</small></div><strong>'+money2(i.value)+'</strong></div>').join(""):'<div class="dk-empty">No items found</div>';
    const dueItemRows=dueItems.length?dueItems.slice().reverse().map(i=>itemRow(i,"due")).join(""):'<div class="dk-empty">No due items 🎉</div>';
    const paidItemRows=paidItems.length?paidItems.slice().reverse().map(i=>itemRow(i,"paid")).join(""):'<div class="dk-empty">No paid items yet</div>';

    const billRows=sales.length?sales.slice().reverse().map(t=>{
      const rawItems=itemList2(t);
      const items=rawItems.map(i=>esc2(itemName2(i))+" — "+money2(itemUnit2(i))).join(" • ");
      return '<div class="dk-exec-record"><div class="dk-record-icon">🧾</div><div class="dk-record-main"><b>Bill</b><small>'+date(t)+(items?" • "+items:"")+'</small></div><strong>'+money2(Number(t.total)||0)+'</strong></div>';
    }).join(""):'<div class="dk-empty">No bills found</div>';
    const khataItemRows=sales.slice().reverse().map(t=>{
      const rawItems=Array.isArray(t.lines)&&t.lines.length?t.lines:(Array.isArray(t.items)?t.items:[]);
      if(!rawItems.length)return '<div class="dk-exec-record"><div class="dk-record-icon">🧾</div><div class="dk-record-main"><b>Khata Bill</b><small>'+date(t)+'</small></div><strong>'+money2(Number(t.total)||0)+'</strong></div>';
      return rawItems.map(i=>'<div class="dk-exec-record"><div class="dk-record-icon">🛍️</div><div class="dk-record-main"><b>'+esc2(i.name||"Item")+'</b><small>Qty: '+(itemQty2(i))+' • '+date(t)+'</small></div><strong>'+money2(itemTotal2(i))+'</strong></div>').join("");
    }).join("")||'<div class="dk-empty">No khata items found</div>';
    const paymentRows=payments.length?payments.slice().reverse().map(t=>'<div class="dk-exec-record"><div class="dk-record-icon">✓</div><div class="dk-record-main"><b>Payment Received</b><small>'+date(t)+(t.mode?" • "+esc2(t.mode):"")+'</small></div><strong class="dk-customer-paid">+'+money2(Number(t.amount)||0)+'</strong></div>').join(""):'<div class="dk-empty">No paid payments found</div>';

    document.getElementById("dkCustomerFullScreen")?.remove();
    document.body.classList.remove("dk-customer-mode");
    const root=document.createElement("div");
    root.id="dkCustomerFullScreen";
    root.className="dk-customer-fullscreen";
    root.innerHTML='<div class="dk-customer-home"><header class="dk-customer-home-head"><button class="dk-customer-home-back" id="dkPortalBack" type="button">←</button><div class="dk-customer-brand"><div class="dk-customer-brand-icon">👤</div><div><b>Dukaan Khata</b><small>My Customer Khata</small></div></div><span class="dk-customer-secure">🔒 Read Only</span></header><main class="dk-customer-home-main"><div class="dk-customer-owner-contact">'+(function(){const raw=String(window.state?.shop?.phone||"").trim();const digits=raw.replace(/\D/g,"");const normalized=raw.startsWith("+")?"+"+digits:(digits.length===10?"+91"+digits:(digits.length===12&&digits.startsWith("91")?"+"+digits:digits));return digits.length>=7?'<a class="dk-customer-call-owner" href="tel:'+esc2(normalized)+'">☎ Call Shop Owner</a>':'<div class="dk-customer-call-owner-unavailable">☎ Call Shop Owner <small>Owner contact number has not been added in Shop Profile.</small></div>'})()+'</div><section class="dk-customer-login-card" style="max-width:900px;text-align:left"><div style="display:flex;align-items:center;gap:14px;margin-bottom:20px"><div class="dk-customer-card-icon" style="margin:0">👤</div><div><span class="dk-login-badge">MY KHATA</span><h2 style="margin:6px 0 3px">'+esc2(c.name)+'</h2><p style="margin:0;color:#64748b">📱 '+esc2(c.phone||"")+'</p></div></div><div class="dk-customer-summary dk-exec-summary"><div><small>TOTAL TAKEN</small><b>'+money2(salesTotal)+'</b></div><div><small>TOTAL PAID</small><b class="dk-customer-paid">'+money2(paid)+'</b></div><div><small>TOTAL DUE</small><b class="dk-customer-due">'+money2(due)+'</b></div></div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>🛍️</span><div><h3>All Taken Items</h3><small>Every item taken, with quantity and price</small></div></div>'+allItemRows+'</div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>🔴</span><div><h3>Due Items</h3><small>Items/value still outstanding</small></div></div>'+dueItemRows+'</div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>🟢</span><div><h3>Paid Items</h3><small>Items/value covered by recorded payments</small></div></div>'+paidItemRows+'</div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>📒</span><div><h3>My Khata</h3><small>Every product taken with its price</small></div></div>'+khataItemRows+(payments.length?payments.slice().reverse().map(t=>'<div class="dk-exec-record"><div class="dk-record-icon">✓</div><div class="dk-record-main"><b>Paid Payment</b><small>'+date(t)+(t.mode?" • "+esc2(t.mode):"")+'</small></div><strong class="dk-customer-paid">+'+money2(Number(t.amount)||0)+'</strong></div>').join(""):"")+'</div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>🧾</span><div><h3>My Bills</h3><small>All bills linked to your account</small></div></div>'+billRows+'</div><div class="dk-exec-section"><div class="dk-exec-section-title"><span>💳</span><div><h3>Paid Payments</h3><small>Payments recorded for this account</small></div></div>'+paymentRows+'</div><div class="dk-exec-private">🔐 <span>This customer view is read-only. Other customers and owner controls are hidden.</span></div></section></main></div>';
    document.body.appendChild(root);
    document.body.classList.add("dk-customer-mode");
    root.querySelector("#dkPortalBack")?.addEventListener("click",openCustomer2);
  }

  function loginAccess2(){
    document.getElementById("dkLoginAccessStandalone")?.remove();
    document.getElementById("modal")?.classList.add("hidden");
    const root=document.createElement("div");
    root.id="dkLoginAccessStandalone";
    root.style.cssText="position:fixed;inset:0;z-index:2147483000;background:rgba(7,12,24,.78);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto";
    root.innerHTML='<div class="dk-access-shell" style="width:min(520px,100%);max-height:calc(100vh - 40px);overflow:auto;position:relative"><div class="dk-access-head"><div class="dk-access-icon">🏪</div><div><span class="dk-login-badge">DUKAAN KHATA</span><h2>Owner Login</h2><p>Sign in to manage your shop, customers, bills and payments.</p></div></div><button type="button" class="dk-access-card owner" id="dkOwnerAccessBtn" style="width:100%"><span>🏪</span><div><b>Continue with Owner Login</b><small>Secure Google sign-in</small></div><strong>→</strong></button><button type="button" class="dk-access-card" id="dkCustomerAccessBtn" style="width:100%;margin-top:12px"><span>👤</span><div><b>Customer Login</b><small>Bills • Payments • Outstanding balance</small></div><strong>→</strong></button></div>';
    document.body.appendChild(root);
    root.querySelector("#dkOwnerAccessBtn")?.addEventListener("click",()=>{root.remove();owner2()});
    root.querySelector("#dkCustomerAccessBtn")?.addEventListener("click",()=>{root.remove();openCustomer2()});
  }

  function startupLogin2(){
    if(document.getElementById("dkLoginAccessStandalone")||document.getElementById("dkCustomerFullScreen"))return;
    const splash=document.getElementById("uvmsLaunchSplash");
    if(splash && !splash.classList.contains("uvms-launch-hide")){
      if(!window.__dkLoginWaitingForLaunch){
        window.__dkLoginWaitingForLaunch=true;
        window.addEventListener("uvms-launch-complete",()=>{window.__dkLoginWaitingForLaunch=false;setTimeout(startupLogin2,50)},{once:true});
      }
      return;
    }
    loginAccess2();
  }
  // All entry points open the same Owner / Customer choice popup.
  window.openDukaanLogin=loginAccess2;
  window.openOwnerLogin=loginAccess2;
  window.openCustomerPortal=openCustomer2;
  window.addEventListener("DOMContentLoaded",function(){setTimeout(startupLogin2,80)});
})();