// Dukaan Khata — owner data syncs to the shared database for customer portal access
(function(){
  const SUPABASE_URL="https://nzsldzyjpxwyyrdwkphp.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY="sb_publishable_k3ZPG1Wuqm3KFzoQAXnByA_YTMLkUG-";
  window.DukaanKhataMode="cloud"; // Owner data is always account-scoped and cloud-backed on every device.
  window.DukaanKhataSyncVersion="2026-10-30-cloud-restore";
  window.dkSupabase=null;
  window.DukaanKhataUser=null;
  let syncTimer=null, syncing=false, syncRequested=false, cloudPollTimer=null, pollInFlight=false, cloudRealtimeChannel=null, cloudRealtimeUid="", localMutationVersion=0, sessionHandlingUid="", sessionHandlingPromise=null, sessionPopupRequestedUid="";
  const restoreFlightsByOwner=new Map();
  const SHARED_PREFERENCE_KEYS=["dukaan_khata_background_theme","dukaan_khata_pass_profile","dukaan_khata_pass_color","dukaan_khata_outstanding_color","dukaan_khata_logo_text","dukaan_khata_logo_image","dukaan_khata_global_background_v1","dukaan_khata_language"];

  function isMobileDevice(){return /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent||"");}
  window.dkIsMobileDevice=isMobileDevice;
  function client(){
    if(window.dkSupabase)return window.dkSupabase;
    if(!window.supabase?.createClient)return null;
    window.dkSupabase=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},global:{fetch:(url,options={})=>{
      const requestUrl=typeof url==="string"?url:(url?.url||String(url));
      let isOwnerStateRequest=false;
      try{
        const parsed=new URL(requestUrl,window.location.href);
        isOwnerStateRequest=parsed.origin===SUPABASE_URL&&parsed.pathname==="/rest/v1/dukaan_khata_state";
      }catch(e){}
      if(!isOwnerStateRequest||typeof AbortController!=="function")return fetch(url,{...options,cache:"no-store"});
      const controller=new AbortController();
      const upstreamSignal=options.signal;
      const abortFromUpstream=()=>controller.abort();
      if(upstreamSignal?.aborted)controller.abort();
      else upstreamSignal?.addEventListener("abort",abortFromUpstream,{once:true});
      const timeout=setTimeout(()=>controller.abort(),20000);
      return fetch(url,{...options,signal:controller.signal,cache:"no-store"})
        .catch(error=>{
          if(controller.signal.aborted&&!upstreamSignal?.aborted)
            throw new Error("Cloud database request timed out after 20 seconds. Check your internet connection and retry. Your saved records were not deleted.");
          throw error;
        })
        .finally(()=>{
          clearTimeout(timeout);
          upstreamSignal?.removeEventListener("abort",abortFromUpstream);
        });
    }}});
    window.dispatchEvent(new CustomEvent("dk:supabase-ready"));
    return window.dkSupabase;
  }
  function accountFromUser(u){
    const identities=Array.isArray(u?.identities)?u.identities:[];
    const googleIdentity=identities.find(x=>String(x?.provider||"").toLowerCase()==="google")||identities.find(x=>x?.identity_data?.picture||x?.identity_data?.avatar_url)||identities[0]||{};
    const identity=googleIdentity.identity_data||{};
    const meta=u?.user_metadata||{};
    const picture=meta.picture||meta.avatar_url||meta.photo_url||meta.profile_picture||identity.picture||identity.avatar_url||identity.photo_url||identity.profile_picture||"";
    return u?{id:u.id,name:meta.full_name||meta.name||identity.full_name||identity.name||u.email?.split("@")[0]||"Google account",email:u.email||"",picture}:null;
  }
  function paintOwnerStartProfile(account){
    const img=document.getElementById("ownerStartPhoto"),initial=document.getElementById("ownerStartInitial"),btn=document.getElementById("ownerStartProfile");
    if(!img||!initial||!btn)return;
    const picture=String(account?.picture||"").trim();
    if(picture){img.src=picture;img.hidden=false;initial.hidden=true;img.onerror=()=>{img.hidden=true;initial.hidden=false;initial.textContent=(account?.name||"O").trim().charAt(0).toUpperCase()||"O"};}
    else{img.removeAttribute("src");img.hidden=true;initial.hidden=false;initial.textContent=(account?.name||"Owner").trim().charAt(0).toUpperCase()||"O";}
    btn.title=account?.name?("Owner: "+account.name):"Owner Google profile";
    btn.setAttribute("aria-label",account?.name?("Owner Google profile: "+account.name):"Owner Google profile");
  }
  function saveAccount(user){
    // Capture which Google account owned the existing local workspace before
    // replacing the cached account profile with the newly restored session.
    // This lets us recover older unsynced drafts safely after an app restart,
    // without ever assigning one account's local records to a different owner.
    try{
      const previous=JSON.parse(localStorage.getItem("dukaan_khata_account")||"null");
      if(previous?.id)localStorage.setItem("dukaan_khata_previous_owner_id",String(previous.id));
      else localStorage.removeItem("dukaan_khata_previous_owner_id");
    }catch(e){console.warn("Could not read previous local owner identity",e)}
    window.DukaanKhataUser=accountFromUser(user);
    localStorage.setItem("dukaan_khata_account",JSON.stringify(window.DukaanKhataUser||null));
    paintOwnerStartProfile(window.DukaanKhataUser);
  }
  try{paintOwnerStartProfile(JSON.parse(localStorage.getItem("dukaan_khata_account")||"null"))}catch(e){paintOwnerStartProfile(null)}
  function mergeStates(primary, secondary){
    const a=primary&&typeof primary==="object"?primary:{};
    const b=secondary&&typeof secondary==="object"?secondary:{};
    const out={...b,...a};
    // Fresh browsers start with placeholder shop values. Do not let those
    // defaults replace a real profile already saved by this Google owner.
    const primaryShop=a.shop&&typeof a.shop==="object"?a.shop:{};
    const secondaryShop=b.shop&&typeof b.shop==="object"?b.shop:{};
    const shop={...secondaryShop,...primaryShop};
    for(const key of ["name","owner","phone","upi","address","profilePic"]){
      const primary=String(primaryShop[key]??"").trim();
      const secondary=String(secondaryShop[key]??"").trim();
      const placeholder=(key==="name"&&primary==="My Dukaan")||(key==="owner"&&primary==="Shop Owner");
      if((!primary||placeholder)&&secondary)shop[key]=secondary;
      else if(primary)shop[key]=primary;
      else if(!(key in shop))shop[key]=primaryShop[key]??secondaryShop[key]??"";
    }
    out.shop=shop;
    // A deletion tombstone must win over stale copies on every device. Never use
    // a union-only merge for customers without carrying explicit deletion IDs.
    const deletedCustomerIds=Array.from(new Set([
      ...(Array.isArray(a.deletedCustomerIds)?a.deletedCustomerIds:[]),
      ...(Array.isArray(b.deletedCustomerIds)?b.deletedCustomerIds:[])
    ].map(String)));
    const deleted=new Set(deletedCustomerIds);
    out.deletedCustomerIds=deletedCustomerIds;
    const deletedFamilyAccountIds=Array.from(new Set([
      ...(Array.isArray(a.deletedFamilyAccountIds)?a.deletedFamilyAccountIds:[]),
      ...(Array.isArray(b.deletedFamilyAccountIds)?b.deletedFamilyAccountIds:[])
    ].map(String)));
    const deletedFamilies=new Set(deletedFamilyAccountIds);
    out.deletedFamilyAccountIds=deletedFamilyAccountIds;
    const deletedRecordIds={...(b.deletedRecordIds||{}),...(a.deletedRecordIds||{})};
    for(const key of ["tx","expenses","returns","reminders"]){
      deletedRecordIds[key]=Array.from(new Set([
        ...(Array.isArray(a.deletedRecordIds?.[key])?a.deletedRecordIds[key]:[]),
        ...(Array.isArray(b.deletedRecordIds?.[key])?b.deletedRecordIds[key]:[])
      ].map(String)));
    }
    out.deletedRecordIds=deletedRecordIds;
    for(const key of ["customers","tx","expenses","returns","reminders","familyAccounts"]){
      const first=Array.isArray(a[key])?a[key]:[];
      const second=Array.isArray(b[key])?b[key]:[];
      const map=new Map();
      for(const item of second)map.set(String(item?.id??JSON.stringify(item)),item);
      for(const item of first)map.set(String(item?.id??JSON.stringify(item)),item);
      out[key]=Array.from(map.values());
    }
    out.customers=out.customers.filter(item=>!deleted.has(String(item?.id)));
    out.familyAccounts=out.familyAccounts.filter(item=>!deletedFamilies.has(String(item?.id)));
    for(const key of ["tx","expenses","returns","reminders"]){
      const ids=new Set(deletedRecordIds[key]);
      out[key]=out[key].filter(item=>!ids.has(String(item?.id)));
    }
    // Deleting a customer also deletes their linked bills and reminders. Apply
    // the customer tombstone during every merge so an older cloud copy cannot
    // bring those linked records back after refresh or the next poll.
    out.tx=out.tx.filter(item=>!deleted.has(String(item?.customerId??item?.customer_id??"")));
    out.reminders=out.reminders.filter(item=>!deleted.has(String(item?.customerId??item?.customer_id??"")));
    // Keep the validated shop merge above; a raw spread here would reintroduce placeholder overwrites.
    out.settings={...(b.settings||{}),...(a.settings||{})};
    out.cloudPreferences={...(b.cloudPreferences||{}),...(a.cloudPreferences||{})};
    return out;
  }
  // A per-owner baseline enables a three-way merge: last acknowledged cloud state,
  // this device's current state, and the latest server state. This prevents an old
  // laptop snapshot from replacing newer mobile edits while retaining offline additions.
  function cloudBaseKey(uid){return "dukaan_khata_cloud_base_"+String(uid||"")}
  function readCloudBase(uid){
    if(!uid)return null;
    try{const value=JSON.parse(localStorage.getItem(cloudBaseKey(uid))||"null");return value&&typeof value==="object"?value:null}catch(e){return null}
  }
  function saveCloudBase(uid,snapshot){
    if(!uid||!snapshot||typeof snapshot!=="object")return;
    try{localStorage.setItem(cloudBaseKey(uid),JSON.stringify(snapshot))}catch(e){console.warn("Could not store cloud sync baseline",e)}
  }
  function mergeStatesWithBase(base,local,cloud){
    const b=base&&typeof base==="object"?base:{};
    const l=local&&typeof local==="object"?local:{};
    const c=cloud&&typeof cloud==="object"?cloud:{};
    const out=mergeStates(c,l);
    for(const key of ["customers","tx","expenses","returns","reminders","familyAccounts"]){
      const bm=new Map((Array.isArray(b[key])?b[key]:[]).map(item=>[String(item?.id??JSON.stringify(item)),item]));
      const lm=new Map((Array.isArray(l[key])?l[key]:[]).map(item=>[String(item?.id??JSON.stringify(item)),item]));
      const cm=new Map((Array.isArray(c[key])?c[key]:[]).map(item=>[String(item?.id??JSON.stringify(item)),item]));
      const ids=new Set([...cm.keys(),...lm.keys(),...bm.keys()]);
      const merged=[];
      for(const id of ids){
        const before=bm.get(id),left=lm.get(id),right=cm.get(id);
        const leftChanged=!same(left,before),rightChanged=!same(right,before);
        let chosen;
        if(!bm.has(id)){
          chosen=right!==undefined?right:left;
        }else if(leftChanged&&!rightChanged){
          if(left===undefined&&right!==undefined){
            // A missing local record is not a deliberate deletion by itself.
            // Require the matching tombstone before allowing it to delete a
            // record that still exists in the cloud; this protects against a
            // fresh/default app shell being saved over a restored account.
            const idText=String(id);
            const customerDeleted=(Array.isArray(l.deletedCustomerIds)?l.deletedCustomerIds:[]).map(String).includes(idText);
            const familyDeleted=(Array.isArray(l.deletedFamilyAccountIds)?l.deletedFamilyAccountIds:[]).map(String).includes(idText);
            const recordDeleted=(Array.isArray(l.deletedRecordIds?.[key])?l.deletedRecordIds[key]:[]).map(String).includes(idText);
            const linkedCustomerDeleted=key==="tx"&&
              (Array.isArray(l.deletedCustomerIds)?l.deletedCustomerIds:[]).map(String).includes(String(before?.customerId??before?.customer_id??""));
            const deletionConfirmed=(key==="customers"&&customerDeleted)||
              (key==="familyAccounts"&&familyDeleted)||
              (["tx","expenses","returns","reminders"].includes(key)&&(recordDeleted||linkedCustomerDeleted));
            chosen=deletionConfirmed?undefined:right;
          }else{
            chosen=left;
          }
        }else if(!leftChanged&&rightChanged){
          chosen=right;
        }else if(leftChanged&&rightChanged){
          if(left===undefined&&right!==undefined)chosen=right;
          else if(right===undefined&&left!==undefined)chosen=left;
          else if(left!==undefined&&right!==undefined){
            const lt=Date.parse(left.__dkUpdatedAt||"")||0;
            const rt=Date.parse(right.__dkUpdatedAt||"")||0;
            chosen=lt>rt?left:right;
          }
        }else{
          chosen=right!==undefined?right:left;
        }
        if(chosen!==undefined)merged.push(chosen);
      }
      out[key]=merged;
    }
    for(const key of ["shop","settings","cloudPreferences"]){
      const before=b[key]&&typeof b[key]==="object"?b[key]:{};
      const left=l[key]&&typeof l[key]==="object"?l[key]:{};
      const right=c[key]&&typeof c[key]==="object"?c[key]:{};
      const value={...right};
      for(const field of new Set([...Object.keys(before),...Object.keys(left),...Object.keys(right)])){
        const lc=!same(left[field],before[field]),rc=!same(right[field],before[field]);
        if(lc&&!rc){
          if(Object.prototype.hasOwnProperty.call(left,field))value[field]=left[field];else delete value[field];
        }else if(lc&&rc&&same(left[field],right[field])){
          value[field]=right[field];
        }
      }
      out[key]=value;
    }
    return mergeStates(out,out);
  }
  function stateKey(){return "dukaan_khata_infinity_v2"}
  function ownerReady(uid=window.DukaanKhataUser?.id){return !!uid&&window.DukaanKhataOwnerReady===true&&localStorage.getItem("dukaan_khata_cloud_user_id")===uid&&localStorage.getItem("dukaan_khata_local_cloud_ready")==="1"}
  window.dkIsOwnerReady=ownerReady;
  function emptyOwnerState(){
    return {shop:{name:"My Dukaan",owner:"Shop Owner",phone:"",upi:"",address:""},customers:[],tx:[],expenses:[],returns:[],reminders:[],familyAccounts:[],deletedCustomerIds:[],deletedFamilyAccountIds:[],deletedRecordIds:{tx:[],expenses:[],returns:[],reminders:[]},settings:{theme:"light",language:"English"},cloudPreferences:{}};
  }
  function clearVisibleOwnerState(){
    clearTimeout(syncTimer);
    const ownerId=window.DukaanKhataUser?.id||localStorage.getItem("dukaan_khata_cloud_user_id");
    const cached=localState();
    if(ownerId&&localStorage.getItem("dukaan_khata_cloud_user_id")===ownerId&&localStorage.getItem("dukaan_khata_local_cloud_ready")==="1"&&cached)saveAccountBackup(ownerId,cached);
    window.DukaanKhataOwnerReady=false;
    window.DukaanKhataUser=null;
    window.state=emptyOwnerState();
    localStorage.removeItem(stateKey());
    localStorage.removeItem("dukaan_khata_local_dirty");
    localStorage.removeItem("dukaan_khata_local_cloud_ready");
    localStorage.removeItem("dukaan_khata_cloud_updated_at");
    localStorage.removeItem("dukaan_khata_cloud_user_id");
    for(const key of SHARED_PREFERENCE_KEYS)localStorage.removeItem(key);
    try{window.render?.()}catch(e){console.warn("Could not refresh signed-out empty view",e)}
  }

  function same(a,b){try{return JSON.stringify(a)===JSON.stringify(b)}catch(e){return false}}
  function localState(){
    try{
      const v=JSON.parse(localStorage.getItem(stateKey())||"null");
      if(!v||typeof v!=="object")return null;
      const prefs={...(v.cloudPreferences||{})};
      for(const key of SHARED_PREFERENCE_KEYS){
        if(!Object.prototype.hasOwnProperty.call(prefs,key)){
          const value=localStorage.getItem(key);
          if(value!==null)prefs[key]=value;
        }
      }
      return {...v,cloudPreferences:prefs};
    }catch(e){return null}
  }
  function applySharedPreferences(snapshot){
    const prefs=snapshot?.cloudPreferences;
    if(!prefs||typeof prefs!=="object")return;
    for(const key of SHARED_PREFERENCE_KEYS){
      if(!Object.prototype.hasOwnProperty.call(prefs,key))continue;
      try{if(prefs[key]===null)localStorage.removeItem(key);else if(typeof prefs[key]==="string")localStorage.setItem(key,prefs[key]);}catch(e){console.warn("Could not apply shared preference",key,e)}
    }
  }
  window.dkSaveSharedPreference=function(key,value){
    if(!SHARED_PREFERENCE_KEYS.includes(key))return false;
    const ownerId=window.DukaanKhataUser?.id;
    if(!ownerReady(ownerId)){
      console.warn("Shared preference save blocked until this owner's cloud data is restored.");
      return false;
    }
    try{
      if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,String(value));
      const current=window.state&&typeof window.state==="object"?window.state:{};
      current.cloudPreferences={...(current.cloudPreferences||{}),[key]:value===null?null:String(value)};
      window.state=current;
      localStorage.setItem(stateKey(),JSON.stringify(current));
      if(typeof window.dkQueueSync==="function")window.dkQueueSync();
      return true;
    }catch(e){console.warn("Shared preference could not be saved",key,e);return false}
  };
  // Keep a device-local safety copy per Google owner before switching accounts.
  // This is a recovery fallback only; cloud remains the shared source of truth.
  function accountBackupKey(uid){return "dukaan_khata_local_backup_"+String(uid||"")}
  function readAccountBackup(uid){
    if(!uid)return null;
    try{const v=JSON.parse(localStorage.getItem(accountBackupKey(uid))||"null");return v&&typeof v==="object"?v:null}catch(e){return null}
  }
  function saveAccountBackup(uid,snapshot){
    if(!uid||!snapshot||typeof snapshot!=="object")return;
    try{localStorage.setItem(accountBackupKey(uid),JSON.stringify(snapshot))}catch(e){console.warn("Could not save owner recovery copy on this device",e)}
  }
  async function readCloud(sb,uid){
    // A slow or stalled mobile connection must never leave the owner login
    // spinner running forever. Abort the PostgREST request where supported;
    // Promise.race still releases the UI on older browsers.
    const controller=typeof AbortController==="function"?new AbortController():null;
    const query=sb.from("dukaan_khata_state").select("state,updated_at").eq("user_id",uid);
    const request=(controller&&typeof query.abortSignal==="function"?query.abortSignal(controller.signal):query).maybeSingle();
    let timer=null;
    try{
      const result=await Promise.race([
        request,
        new Promise((_,reject)=>{
          timer=setTimeout(()=>{
            try{controller?.abort()}catch(e){}
            reject(new Error("Cloud restore timed out after 20 seconds. Check your internet connection, then tap Open Full Dashboard again. Your saved records have not been deleted."));
          },20000);
        })
      ]);
      if(result.error)throw result.error;
      return result.data||null;
    }finally{
      if(timer)clearTimeout(timer);
    }
  }
  async function writeCloud(sb,uid,data,baseUpdatedAt){
    // Optimistic concurrency: never blindly upsert a stale whole-account snapshot.
    // If another device writes between our read and write, merge its latest row
    // and retry against that exact updated_at version.
    let candidate=data&&typeof data==="object"?data:{};
    let expectedVersion=baseUpdatedAt;
    for(let attempt=0;attempt<6;attempt++){
      const current=await readCloud(sb,uid);
      if(current){
        if(expectedVersion!==undefined&&current.updated_at!==expectedVersion){
          // A concurrent device won the previous race. Preserve its version for
          // records with the same ID, while retaining unique local records and tombstones.
          candidate=mergeStates(current.state,candidate);
        }else if(expectedVersion===undefined){
          candidate=mergeStates(candidate,current.state);
        }
        const nextStamp=new Date().toISOString();
        const result=await sb.from("dukaan_khata_state")
          .update({state:candidate,updated_at:nextStamp})
          .eq("user_id",uid).eq("updated_at",current.updated_at)
          .select("updated_at").maybeSingle();
        if(result.error)throw result.error;
        if(result.data){
          const verified=await readCloud(sb,uid);
          if(!verified)throw new Error("Cloud write returned success but the saved row could not be read back. Local changes are being kept.");
          // A 200 response with no returned row is not a successful write. Confirm
          // the latest server version and retry against that exact version.
          if(!same(verified.state,candidate)){
            candidate=mergeStates(verified.state,candidate);
            expectedVersion=verified.updated_at;
            continue;
          }
          if(verified.updated_at)localStorage.setItem("dukaan_khata_cloud_updated_at",verified.updated_at);
          return verified;
        }
        // PostgREST can return HTTP 200 with an empty representation when the
        // conditional UPDATE matched zero rows (for example, a stale version).
        // Never treat that as success; re-read the row before retrying.
        const latest=await readCloud(sb,uid);
        if(!latest)throw new Error("Cloud row disappeared during sync. Local changes are being kept.");
        candidate=mergeStates(latest.state,candidate);
        expectedVersion=latest.updated_at;
        continue;
      }
      // Atomic first-row creation: if another tab/device already created this
      // owner's row, ignore the conflict instead of returning repeated 409s.
      // ignoreDuplicates is essential: an existing owner's ledger is NEVER replaced.
      const inserted=await sb.from("dukaan_khata_state")
        .upsert(
          {user_id:uid,state:candidate,updated_at:new Date().toISOString()},
          {onConflict:"user_id",ignoreDuplicates:true}
        );
      if(inserted.error)throw inserted.error;
      const row=await readCloud(sb,uid);
      if(!row)throw new Error("Your owner cloud row exists or was created, but it could not be read back. No existing owner data was overwritten. Please retry.");
      if(row.updated_at)localStorage.setItem("dukaan_khata_cloud_updated_at",row.updated_at);
      return row;
    }
    throw new Error("Cloud state changed repeatedly while saving. Local data is preserved; retry sync.");
  }
  async function compactShopPhoto(snapshot){
    const picture=snapshot?.shop?.profilePic;
    if(typeof picture!=="string"||picture.length<350000||!picture.startsWith("data:image/"))return snapshot;
    try{
      const compressed=await new Promise(resolve=>{
        const image=new Image();
        image.onerror=()=>resolve(picture);
        image.onload=()=>{
          try{
            const scale=Math.min(1,800/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height));
            const canvas=document.createElement("canvas");
            canvas.width=Math.max(1,Math.round((image.naturalWidth||image.width)*scale));
            canvas.height=Math.max(1,Math.round((image.naturalHeight||image.height)*scale));
            const ctx=canvas.getContext("2d");
            if(!ctx){resolve(picture);return}
            ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(image,0,0,canvas.width,canvas.height);
            canvas.toBlob(blob=>{
              if(!blob||blob.size*1.4>=picture.length*0.85){resolve(picture);return}
              const reader=new FileReader();
              reader.onload=()=>resolve(typeof reader.result==="string"&&reader.result.length<picture.length*0.85?reader.result:picture);
              reader.onerror=()=>resolve(picture);
              reader.readAsDataURL(blob);
            },"image/jpeg",0.76);
          }catch(e){resolve(picture)}
        };
        image.src=picture;
      });
      if(compressed===picture)return snapshot;
      return {...snapshot,shop:{...(snapshot.shop||{}),profilePic:compressed}};
    }catch(e){return snapshot}
  }
  async function compactPreferenceImage(value){
    if(typeof value!=="string"||value.length<350000||!value.startsWith("data:image/"))return value;
    try{return await new Promise(resolve=>{
      const image=new Image();
      image.onerror=()=>resolve(value);
      image.onload=()=>{
        try{
          const scale=Math.min(1,1000/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height));
          const canvas=document.createElement("canvas");
          canvas.width=Math.max(1,Math.round((image.naturalWidth||image.width)*scale));
          canvas.height=Math.max(1,Math.round((image.naturalHeight||image.height)*scale));
          const ctx=canvas.getContext("2d");if(!ctx){resolve(value);return}
          ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(image,0,0,canvas.width,canvas.height);
          canvas.toBlob(blob=>{
            if(!blob||blob.size*1.4>=value.length*0.85){resolve(value);return}
            const reader=new FileReader();
            reader.onload=()=>resolve(typeof reader.result==="string"&&reader.result.length<value.length*0.85?reader.result:value);
            reader.onerror=()=>resolve(value);reader.readAsDataURL(blob);
          },"image/jpeg",0.78);
        }catch(e){resolve(value)}
      };
      image.src=value;
    })}catch(e){return value}
  }
  async function compactSharedPreferences(snapshot){
    const prefs={...(snapshot?.cloudPreferences||{})};
    if(typeof prefs["dukaan_khata_logo_image"]==="string")
      prefs["dukaan_khata_logo_image"]=await compactPreferenceImage(prefs["dukaan_khata_logo_image"]);
    const bgKey="dukaan_khata_global_background_v1";
    if(typeof prefs[bgKey]==="string"){
      try{
        const bg=JSON.parse(prefs[bgKey]);
        if(bg&&typeof bg.image==="string"){
          const image=await compactPreferenceImage(bg.image);
          if(image!==bg.image)prefs[bgKey]=JSON.stringify({...bg,image});
        }
      }catch(e){}
    }
    return {...snapshot,cloudPreferences:prefs};
  }
  async function syncToCloud(){
    // Device-local mode: never merge, upload, or restore customer data from cloud.
    if(window.DukaanKhataMode!=="cloud")return;
    const sb=client(),userId=window.DukaanKhataUser?.id;
    if(!sb||!userId)return;
    // Serialize writes. A request arriving during a sync must trigger another pass.
    if(syncing){syncRequested=true;return;}
    if(!ownerReady(userId))return;
    syncing=true;
    const syncVersion=localMutationVersion;
    try{
      let local=localState()||window.state;
      if(!local||typeof local!=="object")return;
      const originalLocal=local;
      local=await compactShopPhoto(local);
      local=await compactSharedPreferences(local);
      if(localMutationVersion===syncVersion&&local!==originalLocal){
        // Profile photos are display assets, not ledger data. Compress oversized
        // data URLs before syncing so they cannot exhaust mobile storage or make
        // every full-state upload several megabytes.
        localStorage.setItem(stateKey(),JSON.stringify(local));
        if(window.state===originalLocal||same(window.state,originalLocal))window.state=local;
      }else if(localMutationVersion!==syncVersion){
        local=localState()||window.state||local;
      }
      const row=await readCloud(sb,userId);
      // Re-read after the network wait. If a deletion/edit happened while the
      // cloud read was in flight, merge the newest local snapshot, not the stale one.
      if(localMutationVersion!==syncVersion){
        local=localState()||window.state||local;
      }
      const base=readCloudBase(userId);
      const merged=base?mergeStatesWithBase(base,local,row?.state||{}):mergeStates(local,row?.state||{}); // Three-way merge after baseline is established.
      // Use the server-verified snapshot returned by writeCloud, not just the
      // pre-write candidate. This makes deletions/tombstones acknowledged only
      // after the durable row has been read back successfully.
      const written=await writeCloud(sb,userId,merged,row?.updated_at);
      const committed=written?.state?mergeStates(written.state,written.state):merged;
      applySharedPreferences(committed);
      saveCloudBase(userId,committed);
      localStorage.setItem("dukaan_khata_local_cloud_ready","1");
      if(localMutationVersion===syncVersion){
        // Only replace local state when no user edit occurred during the whole
        // read/merge/write. Otherwise keep the newer local state for the next pass.
        localStorage.setItem(stateKey(),JSON.stringify(committed));
        localStorage.removeItem("dukaan_khata_local_dirty");
        if(!same(window.state,committed)){
          window.state=committed;
          try{if(typeof window.render==="function")window.render()}catch(e){console.warn("Could not redraw after cloud sync",e)}
        }
      }else{
        localStorage.setItem("dukaan_khata_local_dirty","1");
        syncRequested=true;
      }
    }catch(e){
      console.error("Dukaan Khata database sync failed:",e);
      localStorage.setItem("dukaan_khata_local_dirty","1");
      if(window.toast)window.toast("Cloud sync failed. Your changes remain saved on this device and will retry automatically.");
      if(navigator.onLine){
        clearTimeout(syncTimer);
        syncTimer=setTimeout(syncToCloud,30000);
      }
    }finally{
      syncing=false;
      if(syncRequested){
        syncRequested=false;
        clearTimeout(syncTimer);
        syncTimer=setTimeout(()=>syncToCloud(),0);
      }
    }
  }
  window.dkSyncNow=syncToCloud;
  window.dkQueueSync=function(){
    if(window.DukaanKhataMode!=="cloud")return;
    localMutationVersion++;
    localStorage.setItem("dukaan_khata_local_dirty","1");
    // Keep a per-Google-owner recovery copy even before the first cloud restore
    // succeeds. This protects first-time mobile sessions from losing local edits
    // when a temporary cloud/network error occurs during initial setup.
    const ownerId=window.DukaanKhataUser?.id;
    if(ownerId){
      const snapshot=localState()||window.state;
      if(snapshot&&typeof snapshot==="object")saveAccountBackup(ownerId,snapshot);
    }
    clearTimeout(syncTimer);
    syncTimer=setTimeout(syncToCloud,500);
  };
  window.addEventListener("online",()=>{
    const ownerId=window.DukaanKhataUser?.id;
    if(ownerReady(ownerId)&&localStorage.getItem("dukaan_khata_local_dirty")==="1"){
      clearTimeout(syncTimer);
      syncTimer=setTimeout(syncToCloud,300);
    }
  });
  async function pollCloud(){
    // Hard stop: local-only mode must never read or restore remote shop data.
    if(window.DukaanKhataMode!=="cloud")return;
    const sb=client(),userId=window.DukaanKhataUser?.id;
    if(!sb||!userId||syncing||pollInFlight||localStorage.getItem("dukaan_khata_local_dirty")==="1")return;
    if(!ownerReady(userId))return;
    pollInFlight=true;
    const pollVersion=localMutationVersion;
    const hasLocalMutation=()=>localMutationVersion!==pollVersion||localStorage.getItem("dukaan_khata_local_dirty")==="1"||syncing;
    try{
      const row=await readCloud(sb,userId);
      // Polling is read-only with respect to the browser's current edits. If a
      // local save or cloud sync began while the read was pending, discard it.
      if(hasLocalMutation())return;
      if(!row?.state)return;
      let merged=mergeStates(row.state,row.state);
      let cloudUpdatedAt=row.updated_at||"";
      if(!same(merged,row.state)){
        await writeCloud(sb,userId,merged,row.updated_at);
        if(hasLocalMutation())return;
        cloudUpdatedAt=localStorage.getItem("dukaan_khata_cloud_updated_at")||cloudUpdatedAt;
      }
      if(hasLocalMutation())return;
      const last=localStorage.getItem("dukaan_khata_cloud_updated_at")||"";
      if((cloudUpdatedAt&&cloudUpdatedAt!==last)||!same(row.state,merged)){
        const local=localState()||{};
        // Never clear the dirty flag here. Only a completed syncToCloud write
        // may acknowledge local edits; a poll must not acknowledge a deletion.
        applySharedPreferences(merged);
        saveCloudBase(userId,merged);
        localStorage.setItem(stateKey(),JSON.stringify(merged));
        if(cloudUpdatedAt)localStorage.setItem("dukaan_khata_cloud_updated_at",cloudUpdatedAt);
        if(!same(local,merged)){
          window.state=merged;
          try{if(typeof window.render==="function")window.render()}catch(e){console.warn("Could not redraw cloud data",e)}
        }
      }
    }catch(e){console.error("Dukaan Khata cloud polling failed:",e)}
    finally{pollInFlight=false}
  }
  function startCloudPolling(){
    clearInterval(cloudPollTimer);
    const userId=window.DukaanKhataUser?.id;
    const sb=client();
    if(sb&&userId&&ownerReady(userId)&&cloudRealtimeUid!==userId){
      try{if(cloudRealtimeChannel)sb.removeChannel(cloudRealtimeChannel)}catch(e){}
      cloudRealtimeUid=userId;
      cloudRealtimeChannel=sb.channel("dk-shared-state-"+userId)
        .on("postgres_changes",{event:"*",schema:"public",table:"dukaan_khata_state",filter:"user_id=eq."+userId},()=>{
          if(!syncing&&!pollInFlight)pollCloud();
        })
        .subscribe(status=>{if(status==="SUBSCRIBED")pollCloud()});
    }
    // Realtime delivers normal changes; this is only a slow recovery poll for missed events.
    // A 60-second fallback avoids hammering PostgREST on every open device.
    cloudPollTimer=setInterval(pollCloud,60000);
  }
  function restoreCloudState(user,isCurrent=()=>true){
    const uid=user?.id;
    if(!uid)return Promise.resolve();
    const active=restoreFlightsByOwner.get(uid);
    if(active)return active;
    const task=restoreCloudStateOnce(user,isCurrent);
    restoreFlightsByOwner.set(uid,task);
    return task.finally(()=>{
      if(restoreFlightsByOwner.get(uid)===task)restoreFlightsByOwner.delete(uid);
    });
  }
  async function restoreCloudStateOnce(user,isCurrent=()=>true){
    // Hard stop: preserve device-local records; never import a cloud snapshot.
    if(window.DukaanKhataMode!=="cloud")return;
    const uid=user?.id;
    const restoredKey=uid?"dukaan_khata_restored_"+uid:"";
    if(!uid)return;
    // Track edits made while the initial cloud restore is waiting on the network.
    // A save during this window must never be overwritten or marked as synced.
    const restoreMutationVersion=localMutationVersion;
    let previousUid="",currentLocal=null,accountBackup=null,localOwnerVerified=false,local=null;
    window.DukaanKhataOwnerReady=false;
    // Revalidate the durable cloud row after every launch. Preserve a known-good
    // per-owner cache so a temporary network failure does not blank the dashboard.
    try{
      const sb=client();
      if(!isCurrent())return;
      previousUid=localStorage.getItem("dukaan_khata_cloud_user_id")||"";
      currentLocal=localState();
      const switchingOwner=!!(previousUid&&previousUid!==uid);
      // Preserve the previous owner's device recovery copy, then completely reset
      // the shared browser state before the next Google account is restored.
      // The old global dirty flag must never make the previous owner's state merge
      // into the newly selected owner's cloud record.
      if(switchingOwner){
        if(currentLocal&&localStorage.getItem("dukaan_khata_cloud_user_id")===previousUid&&localStorage.getItem("dukaan_khata_local_cloud_ready")==="1")saveAccountBackup(previousUid,currentLocal);
        clearTimeout(syncTimer);
        localStorage.removeItem(stateKey());
        localStorage.removeItem("dukaan_khata_local_dirty");
        localStorage.removeItem("dukaan_khata_local_cloud_ready");
        localStorage.removeItem("dukaan_khata_cloud_updated_at");
        localStorage.removeItem("dukaan_khata_cloud_user_id");
        for(const key of SHARED_PREFERENCE_KEYS)localStorage.removeItem(key);
        window.state=emptyOwnerState();
      }
      // Reuse only a snapshot already associated with this exact Google owner.
      // A per-owner backup plus the dirty marker also recovers edits from a prior
      // launch whose first cloud restore failed before the owner ID was committed.
      accountBackup=readAccountBackup(uid);
      const hasPendingDraft=localStorage.getItem("dukaan_khata_local_dirty")==="1";
      const previousCachedOwnerId=localStorage.getItem("dukaan_khata_previous_owner_id")||"";
      localOwnerVerified=previousUid===uid||(hasPendingDraft&&(
        !!accountBackup||previousCachedOwnerId===uid
      ));
      local=previousUid===uid?currentLocal:(localOwnerVerified?(accountBackup||currentLocal):null);
      const legacy=user?.user_metadata?.dukaan_khata;
      let row=await readCloud(sb,uid);
      if(!isCurrent())return;
      const cloudBase=readCloudBase(uid);
      if(!row){
        // One-time migration from the old metadata-based sync. If this owner has
        // a device-local recovery copy, use it instead of creating an empty cloud
        // state after an account switch. Other owners' records are never imported.
        let initial=local||accountBackup||legacy||emptyOwnerState();
        if(local&&legacy)initial=mergeStates(legacy,local);
        else if(accountBackup&&legacy)initial=mergeStates(legacy,accountBackup);
        row=await writeCloud(sb,uid,initial);
        if(!isCurrent())return;
        if(!row)row=await readCloud(sb,uid);
        if(!isCurrent())return;
      }else if(legacy||local){
        // A previous startup may have created an empty cloud row before the
        // account's older auth-metadata backup was migrated. Recover that backup
        // only when the cloud ledger is still empty; mergeStates preserves every
        // cloud deletion tombstone and never replaces a non-empty cloud ledger.
        const cloudState=row?.state&&typeof row.state==="object"?row.state:{};
        if(legacy){
          const legacyHasRecords=["customers","tx","expenses","returns","reminders","familyAccounts"].some(key=>Array.isArray(legacy[key])&&legacy[key].length>0);
          const cloudHasRecords=["customers","tx","expenses","returns","reminders","familyAccounts"].some(key=>Array.isArray(cloudState[key])&&cloudState[key].length>0);
          if(legacyHasRecords&&!cloudHasRecords){
            const recovered=mergeStates(cloudState,legacy);
            row=await writeCloud(sb,uid,recovered,row?.updated_at);
            if(!isCurrent())return;
            if(!row)row=await readCloud(sb,uid);
            if(!isCurrent())return;
          }
        }
        if(local){
          const localHasPendingChanges=localStorage.getItem("dukaan_khata_local_dirty")==="1";
          const merged=cloudBase?mergeStatesWithBase(cloudBase,local,row.state):(localHasPendingChanges?mergeStates(local,row.state):mergeStates(row.state,local));
          if(!same(merged,row.state)){
            row=await writeCloud(sb,uid,merged,row.updated_at);
            if(!row)row=await readCloud(sb,uid);
          }
          if(!isCurrent())return;
        }
      }
      if(row?.state){
        const currentLocal=localState();
        // Sanitize any historical cloud snapshot before restoring it into the UI.
        const cleanCloudState=mergeStates(row.state,row.state);
        if(!same(cleanCloudState,row.state)){
          row=await writeCloud(sb,uid,cleanCloudState,row.updated_at);
          if(!row)row=await readCloud(sb,uid);
        }
        if(!isCurrent())return;
        const cloudBaseline=row?.state?mergeStates(row.state,row.state):cleanCloudState;
        let restoredState=cloudBaseline;
        if(!isCurrent())return;
        const editedDuringRestore=localMutationVersion!==restoreMutationVersion;
        const changedDuringRestore=editedDuringRestore||(localOwnerVerified&&localStorage.getItem("dukaan_khata_local_dirty")==="1");
        if(changedDuringRestore){
          // A fresh edit belongs to the currently authenticated owner. If the
          // dirty draft came from an earlier launch, use only that owner's backup,
          // never an untagged localStorage snapshot left by another account.
          const latestLocal=editedDuringRestore?(localState()||window.state||{}):(local||accountBackup||{});
          restoredState=mergeStates(latestLocal,restoredState);
        }
        applySharedPreferences(restoredState);
        localStorage.setItem(stateKey(),JSON.stringify(restoredState));
        saveCloudBase(uid,cloudBaseline);
        localStorage.setItem("dukaan_khata_cloud_updated_at",row?.updated_at||"");
        if(changedDuringRestore){
          localStorage.setItem("dukaan_khata_local_dirty","1");
        }else{
          localStorage.removeItem("dukaan_khata_local_dirty");
        }
        localStorage.setItem("dukaan_khata_local_cloud_ready","1");
        localStorage.setItem("dukaan_khata_cloud_user_id",uid);
        window.DukaanKhataOwnerReady=true;
        if(restoredKey)sessionStorage.setItem(restoredKey,"1");
        // Compare against the live in-memory app state, not localStorage. The app shell starts with defaults(); localStorage may already contain the correct cloud snapshot. Comparing currentLocal to restoredState here could therefore skip hydration and leave the dashboard showing zero records.
        if(!same(window.state,restoredState)){
          window.state=restoredState;
          try{if(typeof window.render==="function")window.render()}catch(e){console.warn("Could not redraw restored cloud data",e)}
        }
        if(changedDuringRestore){
          // Queue only after this owner is marked ready; otherwise the earlier
          // save queue could have fired while cloud sync was still gated.
          window.dkQueueSync?.();
        }
      }
    }catch(e){
      if(isCurrent()){
        console.error("Dukaan Khata initial database sync failed:",e);
        const latestLocal=localState();
        const editedDuringRestore=localMutationVersion!==restoreMutationVersion;
        const changedDuringRestore=editedDuringRestore||(localOwnerVerified&&localStorage.getItem("dukaan_khata_local_dirty")==="1");
        const sameOwnerCache=previousUid===uid&&localStorage.getItem("dukaan_khata_cloud_user_id")===uid&&localStorage.getItem("dukaan_khata_local_cloud_ready")==="1"&&currentLocal;
        const recoveredCache=accountBackup&&readCloudBase(uid);
        // A local edit made after this Google owner was authenticated belongs to
        // this owner even if their first cloud read failed. Preserve and show it
        // instead of reopening an empty dashboard. Never adopt an untagged
        // pre-existing snapshot from a different or unknown account.
        const pendingOwnerDraft=changedDuringRestore?(editedDuringRestore?latestLocal:(local||accountBackup)):null;
        const fallback=sameOwnerCache?currentLocal:(pendingOwnerDraft|| (recoveredCache?accountBackup:null));
        if(fallback){
          // Show only a recovery copy that was previously associated with this
          // exact owner. Sync performs a fresh merge before any cloud upload.
          window.state=fallback;
          applySharedPreferences(fallback);
          localStorage.setItem(stateKey(),JSON.stringify(fallback));
          localStorage.setItem("dukaan_khata_cloud_user_id",uid);
          localStorage.setItem("dukaan_khata_local_cloud_ready","1");
          window.DukaanKhataOwnerReady=true;
          saveAccountBackup(uid,fallback);
          try{window.render?.()}catch(renderError){console.warn("Offline owner cache render failed",renderError)}
          if(window.toast)window.toast("Showing this account’s saved copy on this device. Cloud sync will retry automatically.");
          if(localStorage.getItem("dukaan_khata_local_dirty")==="1")window.dkQueueSync?.();
        }else if(window.toast){
          window.toast("Could not restore this account from the cloud. No other account’s data was opened.");
        }
      }
    }
    if(isCurrent()&&ownerReady(uid))startCloudPolling();
  }

  let portalPublishTimer=null, portalPublishSnapshot=null, portalPublishing=false;
  window.dkPublishCustomerPortalSnapshot=function(snapshot){
    // Never publish the app's empty startup defaults or another owner's state.
    // The owner snapshot is publishable only after this exact Google account's
    // cloud row has been restored and marked ready.
    const ownerId=window.DukaanKhataUser?.id;
    if(!ownerReady(ownerId))return;
    if(!snapshot||typeof snapshot!=="object")return;
    portalPublishSnapshot=snapshot;
    clearTimeout(portalPublishTimer);
    portalPublishTimer=setTimeout(async()=>{
      if(portalPublishing){
        portalPublishTimer=setTimeout(()=>window.dkPublishCustomerPortalSnapshot(portalPublishSnapshot),1500);
        return;
      }
      const sb=client();
      if(!sb)return;
      const {data:{session}}=await sb.auth.getSession();
      const activeOwnerId=window.DukaanKhataUser?.id;
      if(!session?.access_token||!session?.user?.id||!activeOwnerId||session.user.id!==activeOwnerId||
         !ownerReady(activeOwnerId))return;
      const snap=portalPublishSnapshot;portalPublishSnapshot=null;
      const deleted=new Set((Array.isArray(snap.deletedCustomerIds)?snap.deletedCustomerIds:[]).map(String));
      const customers=(Array.isArray(snap.customers)?snap.customers:[]).filter(c=>c?.id&&!deleted.has(String(c.id)));
      const normalizePhone=v=>{let d=String(v||"").replace(/\D/g,"");if(d.startsWith("0091")&&d.length===14)d=d.slice(4);if(d.startsWith("91")&&d.length===12)d=d.slice(2);if(d.length===11&&d.startsWith("0"))d=d.slice(1);return /^\d{10}$/.test(d)?d:""};
      const records=customers.filter(c=>normalizePhone(c.phone)).map(c=>{
        const id=String(c.id);
        const transactions=(Array.isArray(snap.tx)?snap.tx:[]).filter(t=>String(t?.customerId??t?.customer_id??"")===id);
        const reminders=(Array.isArray(snap.reminders)?snap.reminders:[]).filter(r=>String(r?.customerId??r?.customer_id??"")===id);
        return {customerId:id,phone:normalizePhone(c.phone),customerName:String(c.name||"Customer").slice(0,120),shopName:String(snap.shop?.name||"Dukaan").slice(0,120),shopOwner:String(snap.shop?.owner||"Shop Owner").slice(0,120),shopPhone:normalizePhone(snap.shop?.phone),shopAddress:String(snap.shop?.address||"").slice(0,240),transactions,reminders};
      });
      const monthKey=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit"}).format(new Date());
      const familyAccounts=(Array.isArray(snap.familyAccounts)?snap.familyAccounts:[]).filter(g=>g?.id&&Array.isArray(g.members)).map(g=>({
        id:String(g.id),name:String(g.name||"Family Account").slice(0,100),monthlyLimit:Math.max(0,Number(g.monthlyLimit)||0),
        members:g.members.filter(m=>customers.some(c=>String(c.id)===String(m.customerId)&&normalizePhone(c.phone))).map(m=>({
          customerId:String(m.customerId),individualLimit:Math.max(0,Number(m.individualLimit)||0),canPurchase:m.canPurchase!==false,
          currentMonthSpend:(Array.isArray(snap.tx)?snap.tx:[]).filter(t=>t.type==="sale"&&String(t.customerId??t.customer_id??"")===String(m.customerId)&&(()=>{const d=new Date(t.date||t.createdAt||t.created||0);return !Number.isNaN(d.getTime())&&new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit"}).format(d)===monthKey})()).reduce((sum,t)=>sum+Math.max(0,Number(t.total)||0),0)
        }))
      })).filter(g=>g.monthlyLimit>0&&g.members.length);
      portalPublishing=true;
      try{
        const response=await fetch(SUPABASE_URL+"/functions/v1/customer-pin-portal",{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_PUBLISHABLE_KEY,"Authorization":"Bearer "+session.access_token},body:JSON.stringify({action:"publish",sourceId:(()=>{let id=localStorage.getItem("dk_customer_portal_source_id");if(!id){id=crypto.randomUUID();localStorage.setItem("dk_customer_portal_source_id",id)}return id})(),shop:{name:String(snap.shop?.name||"Dukaan"),phone:normalizePhone(snap.shop?.phone),address:String(snap.shop?.address||"")},records,familyAccounts})});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error||"Customer portal publish failed");
        console.info("Customer portal records updated:",result.published);
      }catch(e){
        console.warn("Customer portal update did not complete; local owner data is unchanged.",e?.message||e);
        // Retry the same snapshot after transient network/service failures.
        portalPublishSnapshot=snap;
      }
      finally{portalPublishing=false;if(portalPublishSnapshot){clearTimeout(portalPublishTimer);portalPublishTimer=setTimeout(()=>window.dkPublishCustomerPortalSnapshot(portalPublishSnapshot),5000)}}
    },1200);
  };

  function showOwnerAccountPopup(user){
    if(document.getElementById("dkOpenDashboard"))return;
    const meta=user?.user_metadata||{};
    const name=meta.full_name||meta.name||meta.preferred_username||"Owner";
    const email=user?.email||"Google account";
    if(window.closeModal)window.closeModal();
    window.modal('<div class="dk-login-shell dk-login-signed"><div class="dk-login-top"><div class="dk-login-icon">👤</div><span class="dk-login-badge">OWNER ACCOUNT</span></div><h2>'+esc(name)+'</h2><p class="dk-login-sub">'+esc(email)+'</p><button class="dk-login-action dk-login-primary" id="dkOpenDashboard">⌂ Open Full Dashboard <span>→</span></button><button class="dk-login-action" id="dkOtherOwner">⇄ Login with another owner account <span>→</span></button><button class="dk-login-action dk-logout" id="dkOwnerLogout">↪ Logout</button><button class="dk-login-close" onclick="closeModal()">× Close</button></div>');
    document.getElementById("dkOpenDashboard")?.addEventListener("click",(event)=>{const button=event.currentTarget;const uid=user?.id;if(button){button.disabled=true;button.textContent="Opening your dashboard…"}if(!uid||window.DukaanKhataUser?.id!==uid){console.error("Open dashboard blocked: the verified Google owner session changed.");window.toast?.("The selected Google owner session changed. Please sign in again.");if(button){button.disabled=false;button.textContent="⌂ Open Full Dashboard →"}return}const isCurrent=()=>window.DukaanKhataUser?.id===uid;try{if(!ownerReady(uid)){if(button)button.textContent="Opening dashboard…";/* Start restore first: account-switch isolation runs synchronously before its first network wait. */const restoreTask=restoreCloudState(user,isCurrent);window.closeModal?.();if(isCurrent())window.showPage?.("home");Promise.resolve(restoreTask).then(()=>{if(!isCurrent())return;if(ownerReady(uid)&&window.dkPublishCustomerPortalSnapshot&&window.state)window.dkPublishCustomerPortalSnapshot(window.state)}).catch(error=>{console.error("Background owner restore failed:",error);if(isCurrent())window.toast?.("Dashboard is open. Cloud restore will retry; no other owner’s data was opened.")});return}window.closeModal?.();if(isCurrent())window.showPage?.("home")}catch(error){console.error("Open dashboard transition failed:",error);window.toast?.("Dashboard could not open. Please reload and try again.");if(button){button.disabled=false;button.textContent="⌂ Open Full Dashboard →"}}});
    document.getElementById("dkOtherOwner")?.addEventListener("click",()=>{
      // Keep the current Supabase client alive until Google OAuth starts.
      // Google prompt=select_account lets the user choose the next owner safely.
      startGoogleLogin();
    });
    document.getElementById("dkOwnerLogout")?.addEventListener("click",async()=>{
      // Use the same verified logout path as the main account menu.
      // Never reopen login while a previous Supabase session is still active.
      const button=document.getElementById("dkOwnerLogout");
      if(button){button.disabled=true;button.textContent="Signing out…";}
      await logoutDukaanKhata();
      if(button&&document.body.contains(button)){button.disabled=false;button.textContent="↪ Logout";}
    });
  }

  async function handleSession(session,showAccountPopup=false){
    const requestedUser=session?.user;
    if(!requestedUser?.id)return;
    if(ownerReady(requestedUser.id)&&window.DukaanKhataUser?.id===requestedUser.id&&sessionStorage.getItem("dk_owner_login_pending")!=="1"){
      if(showAccountPopup)showOwnerAccountPopup(requestedUser);
      return;
    }
    // If initialization is already restoring this owner, show the verified
    // account popup without waiting for cloud I/O.
    if(sessionHandlingUid===requestedUser.id && sessionHandlingPromise){
      if(showAccountPopup){
        if(window.DukaanKhataUser?.id===requestedUser.id)showOwnerAccountPopup(requestedUser);
        else sessionPopupRequestedUid=requestedUser.id;
      }
      return sessionHandlingPromise;
    }
    sessionHandlingUid=requestedUser.id;
    const run=async()=>{
      // Supabase supplies this authenticated session from INITIAL_SESSION,
      // SIGNED_IN, or the explicit getSession call in Owner Login. Re-reading
      // getSession here creates a second storage-lock wait on mobile browsers.
      const user=requestedUser;
      const isCurrent=()=>sessionHandlingUid===user.id && window.DukaanKhataUser?.id===user.id;
      saveAccount(user);
      if(!isCurrent())return;
      const loginRole=sessionStorage.getItem("dk_login_role")||"owner";
      if(loginRole==="customer"){
        sessionStorage.removeItem("dk_login_role");
        setTimeout(()=>openCustomerLogin(),250);
        return;
      }
      // Show the verified owner popup first. The dashboard button performs or
      // awaits this owner's cloud restore before exposing customer records.
      if(showAccountPopup||sessionStorage.getItem("dk_owner_login_pending")==="1"||sessionPopupRequestedUid===user.id){
        sessionStorage.removeItem("dk_owner_login_pending");
        sessionPopupRequestedUid="";
        showOwnerAccountPopup(user);
      }
      await restoreCloudState(user,isCurrent);
      if(!isCurrent())return;
      if(!ownerReady(user.id))return;
      if(window.dkPublishCustomerPortalSnapshot && window.state){
        window.dkPublishCustomerPortalSnapshot(window.state);
        setTimeout(()=>{
          if(isCurrent() && document.visibilityState!=="hidden" && window.dkPublishCustomerPortalSnapshot && window.state){
            window.dkPublishCustomerPortalSnapshot(window.state);
          }
        },5000);
      }
    };
    const task=run();
    sessionHandlingPromise=task;
    try{return await task}
    finally{
      if(sessionHandlingPromise===task)sessionHandlingPromise=null;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && window.state && window.dkPublishCustomerPortalSnapshot) {
      window.dkPublishCustomerPortalSnapshot(window.state);
    }
  });

  // Nationwide customer portal: publish after owner-side data changes, not only
  // at login/when the tab becomes visible. This is deliberately limited to the
  // customer-facing snapshot and never uploads the owner's full ledger.
  let lastPortalSnapshotSignature = "";
  let portalWatchStarted = false;
  function startCustomerPortalWatch() {
    if (portalWatchStarted) return;
    portalWatchStarted = true;
    const readSnapshot = () => {
      if (document.visibilityState === "hidden" || !window.state || !window.dkPublishCustomerPortalSnapshot) return;
      let signature = "";
      try {
        const s = window.state;
        signature = JSON.stringify({
          shop: s.shop || {},
          customers: s.customers || [],
          tx: s.tx || [],
          reminders: s.reminders || [],
          deletedCustomerIds: s.deletedCustomerIds || []
        });
      } catch (_) { return; }
      if (signature && signature !== lastPortalSnapshotSignature) {
        lastPortalSnapshotSignature = signature;
        window.dkPublishCustomerPortalSnapshot(window.state);
      }
    };
    // Polling catches edits made by the existing app's different save paths
    // without changing those paths or interfering with recent features.
    setInterval(readSnapshot, 2500);
    window.addEventListener("dk:state-updated", readSnapshot);
    window.addEventListener("storage", readSnapshot);
    readSnapshot();
  }
  startCustomerPortalWatch();

  let initAttempts=0,authListenerRegistered=false;
  async function init(){
    // Register the listener before reading the current session so a sign-in
    // cannot land in the gap while the initial cloud restore is running.
    const sb=client();
    if(!sb){
      if(initAttempts++<20){setTimeout(init,500);return;}
      console.warn("Supabase client failed to load; app remains available without login.");
      return;
    }
    if(!authListenerRegistered){
      authListenerRegistered=true;
      sb.auth.onAuthStateChange((event,session)=>{
        // INITIAL_SESSION is emitted after Supabase restores persisted auth and
        // processes an OAuth redirect. Handle it alongside deliberate sign-ins.
        if(event==="INITIAL_SESSION"||event==="SIGNED_IN"){
          if(session?.user)setTimeout(()=>handleSession(session),0);
        }
        if(event==="SIGNED_OUT"){
          sessionHandlingUid="";
          sessionHandlingPromise=null;
          saveAccount(null);
          clearVisibleOwnerState();
        }
      });
    }
    // Supabase emits INITIAL_SESSION after restoring its persisted session.
    // Use that single event instead of issuing a second concurrent getSession()
    // during startup; this avoids competing auth-storage locks on mobile Chrome.
  }

  function openDukaanLogin(){
    document.getElementById("dkChooseAccessOverlay")?.remove();
    if(window.closeModal)window.closeModal();
    const root=document.createElement("div");
    root.id="dkChooseAccessOverlay";
    root.style.cssText="position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(3,12,19,.78);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);overflow-y:auto;overflow-x:hidden;box-sizing:border-box";
    root.innerHTML='<style>'+
      '#dkChooseAccessOverlay *{box-sizing:border-box}'+
      '#dkChooseAccessOverlay .dk-choice-panel{width:min(440px,100%);max-height:calc(100dvh - 28px);overflow-y:auto;background:#f8f5e9;color:#18211c;padding:18px 0 15px;box-shadow:0 28px 90px #0007;border:1px solid #e7e0cf;border-radius:5px}'+
      '#dkChooseAccessOverlay .dk-choice-heading{display:flex;align-items:center;gap:14px;padding:0 18px 18px}'+
      '#dkChooseAccessOverlay .dk-choice-lock{width:60px;height:60px;flex:0 0 60px;display:grid;place-items:center;border-radius:19px;background:linear-gradient(145deg,#1c9b70,#087b59);font-size:30px;box-shadow:inset 0 1px 0 #ffffff55}'+
      '#dkChooseAccessOverlay .dk-choice-eyebrow{font:800 10px/1.3 Georgia,serif;letter-spacing:2px;color:#39443b;margin:0 0 7px}'+
      '#dkChooseAccessOverlay .dk-choice-title{font:700 clamp(25px,5vw,30px)/1.08 Georgia,serif;letter-spacing:-.5px;margin:0;color:#1c2921}'+
      '#dkChooseAccessOverlay .dk-choice-subtitle{font:14px/1.4 Georgia,serif;color:#51584e;margin:8px 0 0}'+
      '#dkChooseAccessOverlay .dk-choice-card{display:flex;align-items:center;gap:12px;width:calc(100% - 32px);min-height:92px;margin:0 16px;padding:14px 15px;text-align:left;border:1px solid #e5dece;border-radius:19px;background:linear-gradient(120deg,#fffefa,#f8f4e9);box-shadow:0 2px 0 #e9e2d4,0 5px 13px #51462a0a;color:#17211b;cursor:pointer;font-family:Georgia,serif;transition:transform .16s ease,box-shadow .16s ease}'+
      '#dkChooseAccessOverlay .dk-choice-card+.dk-choice-card{margin-top:14px}'+
      '#dkChooseAccessOverlay .dk-choice-card:active{transform:scale(.99)}'+
      '#dkChooseAccessOverlay .dk-choice-card.owner{border-left:6px solid #159875}'+
      '#dkChooseAccessOverlay .dk-choice-card.customer{border-left:6px solid #1685c3}'+
      '#dkChooseAccessOverlay .dk-choice-icon{width:40px;flex:0 0 40px;text-align:center;font-family:Arial,sans-serif;font-size:29px}'+
      '#dkChooseAccessOverlay .dk-choice-copy{min-width:0;flex:1}'+
      '#dkChooseAccessOverlay .dk-choice-copy b{display:block;font-size:21px;line-height:1.15;font-weight:700;letter-spacing:-.3px;margin-bottom:5px}'+
      '#dkChooseAccessOverlay .dk-choice-copy small{display:block;font-size:13px;line-height:1.35;color:#55574f}'+
      '#dkChooseAccessOverlay .dk-choice-arrow{font:29px/1 Arial,sans-serif;color:#148d68;flex:0 0 auto}'+
      '#dkChooseAccessOverlay .dk-choice-card.customer .dk-choice-arrow{color:#151b19}'+
      '#dkChooseAccessOverlay .dk-choice-note{margin:20px 16px 0;padding:12px 13px;background:#edf5ef;color:#6d756d;border-radius:12px;font:12px/1.4 Georgia,serif}'+
      '@media(max-width:420px){#dkChooseAccessOverlay .dk-choice-panel{width:min(360px,100%);padding-top:15px;padding-bottom:13px}#dkChooseAccessOverlay .dk-choice-heading{gap:11px;padding:0 14px 15px}#dkChooseAccessOverlay .dk-choice-lock{width:52px;height:52px;flex-basis:52px;border-radius:16px;font-size:26px}#dkChooseAccessOverlay .dk-choice-eyebrow{font-size:9px;letter-spacing:1.8px;margin-bottom:6px}#dkChooseAccessOverlay .dk-choice-title{font-size:26px}#dkChooseAccessOverlay .dk-choice-subtitle{font-size:12px;margin-top:6px}#dkChooseAccessOverlay .dk-choice-card{width:calc(100% - 26px);margin-left:13px;margin-right:13px;min-height:82px;padding:12px 10px;gap:8px;border-radius:16px}#dkChooseAccessOverlay .dk-choice-card+.dk-choice-card{margin-top:12px}#dkChooseAccessOverlay .dk-choice-icon{width:32px;flex-basis:32px;font-size:25px}#dkChooseAccessOverlay .dk-choice-copy b{font-size:19px;margin-bottom:4px}#dkChooseAccessOverlay .dk-choice-copy small{font-size:11px;line-height:1.3}#dkChooseAccessOverlay .dk-choice-arrow{font-size:25px}#dkChooseAccessOverlay .dk-choice-note{margin:15px 13px 0;padding:10px 11px;font-size:11px}}'+
      '</style>'+
      '<section class="dk-choice-panel" role="dialog" aria-modal="true" aria-labelledby="dkChoiceTitle">'+
        '<header class="dk-choice-heading"><div class="dk-choice-lock" aria-hidden="true">🔐</div><div><p class="dk-choice-eyebrow">LOGIN ACCESS</p><h2 class="dk-choice-title" id="dkChoiceTitle">Choose Access</h2><p class="dk-choice-subtitle">Choose how you want to enter Dukaan Khata.</p></div></header>'+
        '<button type="button" class="dk-choice-card owner" id="dkChooseOwner"><span class="dk-choice-icon" aria-hidden="true">🏪</span><span class="dk-choice-copy"><b>Owner Login</b><small>Full Dukaan Khata • Customers • Bills • Payments • Reports • More</small></span><span class="dk-choice-arrow" aria-hidden="true">→</span></button>'+
        '<button type="button" class="dk-choice-card customer" id="dkChooseCustomer"><span class="dk-choice-icon" aria-hidden="true">👤</span><span class="dk-choice-copy"><b>Customer Login</b><small>View your own Khata, Bills and Paid Payments by phone number</small></span><span class="dk-choice-arrow" aria-hidden="true">→</span></button>'+
        '<div class="dk-choice-note">Owner uses Google. Customer uses mobile number.</div>'+
      '</section>';
    document.body.appendChild(root);
    root.querySelector("#dkChooseOwner")?.addEventListener("click",()=>{root.remove();openOwnerLogin()});
    root.querySelector("#dkChooseCustomer")?.addEventListener("click",()=>{root.remove();openCustomerLogin()});
  }
  async function popupOwnerGooglePhoto(){let u=window.DukaanKhataUser||{};try{u={...JSON.parse(localStorage.getItem("dukaan_khata_account")||"{}"),...u}}catch(e){}const src=u.picture||u.avatar_url||u.photo_url||"";if(!src){toast("Google profile photo is not available for this account");return}modal('<div class="dk-google-photo-view" onclick="closeModal()"><img src="'+esc(src)+'" alt="Google account profile photo" referrerpolicy="no-referrer"><p>Touch anywhere to go back</p></div>')}
async function openOwnerLogin(){
    const sb=client();
    if(!sb){modal('<div class="dk-login-shell"><h2>Google sign-in is unavailable</h2><p class="dk-login-sub">The secure account service has not loaded. Check your connection and try again.</p><button class="dk-login-action dk-login-primary" onclick="openOwnerLogin()">Retry →</button><button class="dk-login-close" onclick="openDukaanLogin()">← Back</button></div>');return}
    // Preserve the direct owner-account popup flow; do not show a blocking check screen.
    const {data,error}=await sb.auth.getSession();
    if(error){modal('<div class="dk-login-shell"><h2>Could not check your account</h2><p class="dk-login-sub">'+esc(error.message)+'</p><button class="dk-login-action dk-login-primary" onclick="openOwnerLogin()">Try again →</button><button class="dk-login-close" onclick="openDukaanLogin()">← Back</button></div>');return}
    if(data?.session?.user){
      try{
        await handleSession(data.session,true);
      }catch(error){
        console.error("Owner login restore failed:",error);
        modal('<div class="dk-login-shell"><h2>Owner sign-in needs another try</h2><p class="dk-login-sub">'+esc(error?.message||"Could not restore your owner account.")+'</p><button class="dk-login-action dk-login-primary" onclick="openOwnerLogin()">Try again →</button><button class="dk-login-close" onclick="openDukaanLogin()">← Back</button></div>');
      }
      return;
    }
    modal('<div class="dk-login-shell"><div class="dk-login-top"><div class="dk-login-icon">🏪</div><div><span class="dk-login-badge">OWNER ACCESS</span><h2>Sign in with Google</h2></div></div><p class="dk-login-sub">Use your Google account to verify your owner identity. On Android mobile, your shop records are backed up to your Google account. On laptops, records stay on that device and are not synced.</p><button class="dk-login-action dk-login-primary" onclick="startGoogleLogin()">Continue with Google <span>→</span></button><button class="dk-login-close" onclick="closeModal()">Cancel</button></div>');
  }
  function normPhone(v){
    let d=String(v??"").replace(/\D/g,"");
    // Treat Indian +91/0091 numbers consistently with locally saved 10-digit numbers.
    if(d.length===12&&d.startsWith("91"))d=d.slice(2);
    if(d.length===13&&d.startsWith("0091"))d=d.slice(4);
    return d;
  }
  function customerTransactions(c){
    return (state.tx||[]).filter(t=>String(t.customerId)===String(c.id));
  }
  function openCustomerLogin(){
    // Match the previous compact popup style used by Owner Login.
    modal('<div class="dk-login-shell dk-customer-login">'+
      '<div class="dk-login-top"><div class="dk-login-icon">👤</div><div><span class="dk-login-badge">CUSTOMER ACCESS</span><h2>My Khata Login</h2></div></div>'+
      '<p class="dk-login-sub">Enter the mobile number saved by your shopkeeper and the common customer PIN to view your own Khata, bills and payments.</p>'+
      '<label class="dk-customer-label" for="customerLoginPhone">Registered mobile number<input id="customerLoginPhone" class="search dk-customer-phone-input" inputmode="tel" autocomplete="tel" placeholder="Enter mobile number"></label>'+
      '<label class="dk-customer-label" for="customerLoginPin">Customer PIN<input id="customerLoginPin" class="search dk-customer-phone-input" inputmode="numeric" type="password" maxlength="4" autocomplete="off" placeholder="Enter PIN"></label>'+
      '<button id="dkCustomerViewBtn" class="dk-login-action dk-login-primary dk-customer-view-btn" type="button">View My Khata <span>→</span></button>'+
      '<div class="dk-customer-home-features"><span>📒 Khata</span><span>🧾 Bills</span><span>💳 Payments</span><span>🔴 Due</span></div>'+
      '<button class="dk-login-close" type="button" onclick="openDukaanLogin()">← Back</button></div>');
    const viewBtn=document.getElementById("dkCustomerViewBtn");
    const phoneInput=document.getElementById("customerLoginPhone");
    const pinInput=document.getElementById("customerLoginPin");
    viewBtn?.addEventListener("click",function(e){
      e.preventDefault();
      findCustomerPortal();
    });
    phoneInput?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();viewBtn?.click()}});
    pinInput?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();viewBtn?.click()}});
    // Do not force the Android keyboard open; let customers tap the field when ready.
  }
  function closeCustomerFullScreen(){
    if(window.closeModal)closeModal();
    if(window.openDukaanLogin)openDukaanLogin();
  }
  async function findCustomerPortal(){
    const q=normPhone(document.getElementById("customerLoginPhone")?.value);
    const pin=String(document.getElementById("customerLoginPin")?.value||"").trim();
    if(!q||q.length!==10){toast("Enter a valid 10-digit mobile number");return}
    if(pin!=="2007"){toast("Enter the customer PIN");return}
    const submit=document.querySelector("#modal button[type=submit],#modal .dk-login-primary");
    if(submit){submit.disabled=true;submit.textContent="Finding your shops…"}
    try{
      const response=await fetch("https://nzsldzyjpxwyyrdwkphp.supabase.co/functions/v1/customer-pin-portal",{
        method:"POST",headers:{"Content-Type":"application/json","apikey":"sb_publishable_k3ZPG1Wuqm3KFzoQAXnByA_YTMLkUG-"},
        body:JSON.stringify({action:"login",phone:q,pin})
      });
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Customer login failed");
      const accounts=Array.isArray(data.accounts)?data.accounts:[];
      if(!accounts.length){toast("No registered shop records were found for this number");return}
      openRemoteCustomerPortal(accounts,q,pin);
    }catch(e){
      console.error("Cross-shop customer lookup failed",e);
      toast(e.message||"Could not connect to customer records. Please try again.");
    }finally{if(submit){submit.disabled=false;submit.textContent="View My Khata →"}}
  }
  function openRemoteCustomerPortal(accounts,customerPhone,customerPin){
    window.__dkCustomerPhoneForNotifications=customerPhone;window.__dkCustomerPinForNotifications=customerPin;
    const allTx=accounts.flatMap(a=>(Array.isArray(a.transactions)?a.transactions:[]).map(t=>({...t,__customer:a.customer,__shop:a.shop})));
    const sales=allTx.filter(t=>t.type==="sale");
    const payments=allTx.filter(t=>t.type==="payment");
    const totalSales=sales.reduce((s,t)=>s+(Number(t.total)||0),0);
    const totalPaid=payments.reduce((s,t)=>s+(Number(t.amount)||0),0);
    const totalDue=accounts.reduce((s,a)=>{const tx=Array.isArray(a.transactions)?a.transactions:[];const sales=tx.filter(t=>t.type==="sale").reduce((x,t)=>x+(Number(t.total)||0),0);const paid=tx.filter(t=>t.type==="payment").reduce((x,t)=>x+(Number(t.amount)||0),0);return s+Math.max(0,sales-paid)},0);
    const shopCards=accounts.map(a=>{
      const shop=a.shop||{}, customer=a.customer||{};
      const tx=Array.isArray(a.transactions)?a.transactions:[];
      const shopSales=tx.filter(t=>t.type==="sale");
      const shopPaid=tx.filter(t=>t.type==="payment").reduce((s,t)=>s+(Number(t.amount)||0),0);
      const shopTotal=shopSales.reduce((s,t)=>s+(Number(t.total)||0),0);
      const shopDue=Math.max(0,shopTotal-shopPaid);
      const phone=String(shop.phone||"").replace(/\\D/g,"");
      const wa=phone.length===10?"91"+phone:phone;
      const bills=shopSales.sort((x,y)=>new Date(y.date||y.created_at||0)-new Date(x.date||x.created_at||0)).map(t=>{
        const lines=Array.isArray(t.lines)?t.lines:Array.isArray(t.items)?t.items:[];
        const items=lines.length?lines.map(i=>'<div class="dk-customer-item-row"><span>'+esc(i.name||i.itemName||i.title||"Item")+' <small>× '+(Number(i.qty??i.quantity)||1)+'</small></span><strong>'+money(Number(i.total??i.amount)||((Number(i.qty??i.quantity)||1)*(Number(i.price??i.rate??i.unitPrice)||0)))+'</strong></div>').join(""):'<small>Item details not saved for this bill.</small>';
        return '<article class="dk-exec-record dk-customer-bill"><div class="dk-record-icon">🧾</div><div class="dk-record-main"><b>Bill '+esc(t.id||t.invoiceNo||t.invoice_no||"")+'</b><small>'+new Date(t.date||t.created_at||Date.now()).toLocaleString()+'</small><div class="dk-record-items">'+items+'</div></div><strong class="dk-record-amount">'+money(Number(t.total)||0)+'</strong></article>';
      }).join("")||'<div class="dk-empty">No bills saved.</div>';
      const pays=tx.filter(t=>t.type==="payment").map(t=>'<article class="dk-exec-record"><div class="dk-record-icon">✓</div><div class="dk-record-main"><b>Payment recorded</b><small>'+new Date(t.date||t.created_at||Date.now()).toLocaleString()+'</small></div><strong class="dk-customer-paid">+'+money(Number(t.amount)||0)+'</strong></article>').join("")||'<div class="dk-empty">No payments recorded.</div>';
      const familyCards=(Array.isArray(a.familyAccounts)?a.familyAccounts:[]).map(f=>{
        const spent=Math.max(0,Number(f.currentMonthSpend)||0),limit=Math.max(0,Number(f.monthlyLimit)||0),remaining=Math.max(0,limit-spent);
        const members=(Array.isArray(f.members)?f.members:[]).map(m=>'<div class="dk-exec-record"><div class="dk-record-icon">👤</div><div class="dk-record-main"><b>'+esc(m.name||"Family member")+'</b><small>'+(m.phone?esc(m.phone):"Mobile ending "+esc(m.phoneLast4||"****"))+' · Limit: '+(Number(m.individualLimit)>0?money(Number(m.individualLimit)):"No individual cap")+' · '+(m.canPurchase===false?"Purchases disabled":"Purchases allowed")+'</small></div><strong>'+money(Math.max(0,Number(m.currentMonthSpend)||0))+'</strong></div>').join("");
        return '<div class="dk-exec-section" style="border:1px solid #dce8df;background:#f7fbf8"><div class="dk-exec-section-title"><span>👨‍👩‍👧‍👦</span><div><h3>'+esc(f.name||"Family Account")+'</h3><small>Family account for this shop only</small></div></div><div class="dk-customer-summary"><div><small>MONTH SPENT</small><b>'+money(spent)+'</b></div><div><small>MONTH LIMIT</small><b>'+money(limit)+'</b></div><div><small>REMAINING</small><b>'+money(remaining)+'</b></div></div><div style="height:8px;background:#e5e7eb;border-radius:20px;overflow:hidden;margin:10px 0"><div style="height:100%;width:'+Math.min(100,limit?spent/limit*100:0)+'%;background:#16835e"></div></div><h4>Family members & permissions</h4>'+members+'</div>';
      }).join("");
      return '<section class="dk-exec-section"><div class="dk-exec-section-title"><span>🏪</span><div><h3>'+esc(shop.name||"Shop")+'</h3><small>'+esc(shop.owner||"Shop Owner")+' • '+esc(shop.address||"")+'</small></div></div><div class="dk-customer-summary"><div><small>BILLS</small><b>'+money(shopTotal)+'</b></div><div><small>PAID</small><b class="dk-customer-paid">'+money(shopPaid)+'</b></div><div><small>DUE</small><b class="dk-customer-due">'+money(shopDue)+'</b></div></div><p>Registered customer: <b>'+esc(customer.name||"Customer")+'</b> • '+esc(customer.phone||"")+'</p>'+(phone?'<div class="dk-customer-contact-actions"><a href="tel:'+esc(shop.phone||"")+'">📞 Call owner/shop</a><a target="_blank" rel="noopener noreferrer" href="https://wa.me/'+esc(wa)+'?text='+encodeURIComponent("Hello "+(shop.name||"shop")+", I am contacting you about my Dukaan Khata.")+'">🟢 WhatsApp</a></div>':"")+'<h4>My Bills & Items</h4>'+bills+'<h4>Payments</h4>'+pays+familyCards+'</section>';
    }).join("");
    modal('<div class="dk-customer-portal dk-executive-portal dk-customer-fullscreen"><div class="dk-customer-screen-top"><button class="dk-exec-back" type="button" onclick="openCustomerLogin()">‹</button><div><span>DUKAAN KHATA • CUSTOMER VIEW</span><h2>My Shops & Khata</h2></div><button class="dk-customer-screen-close" type="button" onclick="closeModal()">×</button><button id="dkCustomerNotificationsBell" type="button" aria-label="Customer notifications" style="border:1px solid #d7e1eb;border-radius:12px;background:#fff;padding:9px 12px;font-size:20px;cursor:pointer">🔔</button></div><div class="dk-exec-hero"><div class="dk-exec-avatar">👤</div><div class="dk-exec-identity"><span>REGISTERED CUSTOMER</span><h2>'+esc(accounts[0]?.customer?.name||"Customer")+'</h2><small>📱 '+esc(accounts[0]?.customer?.phone||"")+'</small></div></div><div class="dk-customer-summary dk-exec-summary"><div><small>ALL BILLS</small><b>'+money(totalSales)+'</b></div><div><small>PAYMENTS</small><b class="dk-customer-paid">'+money(totalPaid)+'</b></div><div><small>EST. DUE</small><b class="dk-customer-due">'+money(Math.max(0,totalDue))+'</b></div></div><p class="dk-muted-note">Showing '+accounts.length+' shop account(s) registered to this mobile number.</p>'+shopCards+'<div class="dk-exec-private">🔐 Read-only customer view. Contact each shop directly for corrections to its records.</div></div>');
  }

  function openCustomerNotificationPanel(customerPhone,customerPin){
    const old=document.getElementById("dkCustomerNotificationPanel");old?.remove();
    const panel=document.createElement("div");panel.id="dkCustomerNotificationPanel";
    panel.style.cssText="position:fixed;inset:0;z-index:2147483600;background:#f8fafc;color:#0f172a;overflow:auto;padding:18px;box-sizing:border-box";
    panel.innerHTML='<div style="max-width:760px;margin:0 auto"><header style="display:flex;justify-content:space-between;align-items:center;gap:12px"><div><small style="font-weight:800;color:#176b4d">DUKAAN KHATA</small><h2 style="margin:4px 0 12px">My Notifications</h2></div><button id="dkCustomerNotificationClose" type="button" style="padding:10px 14px;border:1px solid #dbe3ea;border-radius:10px;background:#fff">← Back</button></header><p style="color:#64748b">Bill, item, payment and outstanding updates for your account.</p><div class="dk-push-setting"><div class="dk-push-setting-copy"><span class="dk-push-setting-icon">🔔</span><span><strong>Phone notifications</strong><small id="dkPushStateLabel">Checking status…</small></span></div><button id="dkCustomerNotificationEnable" class="dk-push-switch" type="button" role="switch" aria-checked="false" aria-label="Phone notifications"><span></span></button></div><div id="dkCustomerNotificationStatus" role="status" style="margin:12px 0"></div><div id="dkCustomerNotificationRows"></div><p style="font-size:12px;color:#64748b">This login uses the shared customer PIN 2007, which is not unique identity verification.</p></div>';
    document.body.appendChild(panel);
    const status=panel.querySelector("#dkCustomerNotificationStatus"),rows=panel.querySelector("#dkCustomerNotificationRows");
    const askDeleteNotification=()=>new Promise(resolve=>{
      const dialog=document.createElement("div");
      dialog.style.cssText="position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box";
      dialog.innerHTML='<div role="dialog" aria-modal="true" style="width:min(100%,360px);background:#fff;border-radius:18px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.25);color:#0f172a"><h3 style="margin:0 0 8px;font-size:19px">Delete notification?</h3><p style="margin:0 0 20px;color:#64748b;line-height:1.5">This removes only this notification. Your bills and customer data will stay safe.</p><div style="display:flex;gap:12px"><button type="button" data-notice-cancel style="flex:1;padding:12px;border:0;border-radius:10px;background:#16a34a;color:#fff;font-weight:800">Cancel</button><button type="button" data-notice-delete style="flex:1;padding:12px;border:0;border-radius:10px;background:#dc2626;color:#fff;font-weight:800">Delete</button></div></div>';
      const finish=value=>{dialog.remove();resolve(value)};
      dialog.querySelector("[data-notice-cancel]").addEventListener("click",()=>finish(false));
      dialog.querySelector("[data-notice-delete]").addEventListener("click",()=>finish(true));
      dialog.addEventListener("click",event=>{if(event.target===dialog)finish(false)});
      panel.appendChild(dialog);
    });
    let customerNotificationPoll=null;panel.querySelector("#dkCustomerNotificationClose")?.addEventListener("click",()=>{if(customerNotificationPoll)clearInterval(customerNotificationPoll);customerNotificationPoll=null;panel.remove();});
    const pushToggle=panel.querySelector("#dkCustomerNotificationEnable");
    const pushLabel=panel.querySelector("#dkPushStateLabel");
    const syncPushToggle=()=>{let saved=null;try{saved=localStorage.getItem("dk_customer_push_enabled");}catch(e){}const permission=window.Notification?.permission;const on=permission==="granted"&&saved==="on";pushToggle?.setAttribute("aria-checked",String(on));pushToggle?.classList.toggle("is-on",on);if(pushLabel)pushLabel.textContent=on?"On · this device will receive alerts":(permission==="denied"?"Blocked in browser settings · allow it there to turn on":"Off · tap to enable");};
    syncPushToggle();
    pushToggle?.addEventListener("click",async()=>{
      if(pushToggle.disabled)return;
      pushToggle.disabled=true;
      const currentlyOn=pushToggle.getAttribute("aria-checked")==="true";
      status.textContent=currentlyOn?"Turning phone notifications off…":"Requesting notification permission…";
      try{
        if(currentlyOn){
          if(!window.dkDisableCustomerNotifications)throw new Error("Notification service is still loading. Refresh and try again.");
          await window.dkDisableCustomerNotifications(customerPhone,customerPin);
          status.textContent="Phone notifications are off on this device. You can turn them on again anytime.";
        }else{
          if(!window.dkEnableCustomerNotifications)throw new Error("Notification service is still loading. Refresh and try again.");
          await window.dkEnableCustomerNotifications(customerPhone,customerPin);
          status.textContent="Phone notifications are on for this device.";
        }
      }catch(e){status.textContent=e.message||"Could not update phone notification settings.";}
      finally{pushToggle.disabled=false;syncPushToggle();}
    });
    const loadNotifications=async(silent=false)=>{
      try{
        if(!window.dkFetchCustomerNotifications)throw new Error("Notification service is still loading. Refresh and try again.");
        if(!silent)status.textContent="Loading notifications…";
        const result=await window.dkFetchCustomerNotifications(customerPhone,customerPin);
        const list=Array.isArray(result.notifications)?result.notifications:[];
        status.textContent=list.length?list.length+" notification(s)":"No notifications yet.";
        rows.innerHTML='<div style="display:flex;justify-content:flex-end;margin:10px 0"><button id="dkCustomerClearAll" type="button" '+(list.length?'':'disabled')+' style="border:1px solid #fecaca;background:#fff1f2;color:#b91c1c;border-radius:10px;padding:9px 13px;font-weight:800">Clear All</button></div>'+(list.length?list.map(n=>'<article data-customer-notice-id="'+esc(n.id||"")+'" style="background:white;border:1px solid #e2e8f0;border-radius:14px;padding:14px;margin:10px 0;touch-action:pan-y;user-select:none;-webkit-user-select:none"><b>'+esc(n.title||"Account update")+'</b><p style="margin:7px 0;color:#334155">'+esc(n.body||"Your account has been updated.")+'</p><small style="color:#64748b">'+esc(n.createdAt?new Date(n.createdAt).toLocaleString("en-IN"):"")+'</small><small style="display:block;color:#94a3b8;margin-top:8px">Long press to delete</small></article>').join(""):'<div style="text-align:center;padding:28px 12px;color:#64748b">✓<h3 style="color:#334155">No notifications</h3><p>You’re all caught up.</p></div>');
        panel.querySelector("#dkCustomerClearAll")?.addEventListener("click",async()=>{
          if(!list.length)return;
          const confirmed=await new Promise(resolve=>{
            const dialog=document.createElement("div");
            dialog.style.cssText="position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box";
            dialog.innerHTML='<div role="dialog" aria-modal="true" style="width:min(100%,360px);background:#fff;border-radius:18px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.25);color:#0f172a"><h3 style="margin:0 0 8px;font-size:19px">Clear all notifications?</h3><p style="margin:0 0 20px;color:#64748b;line-height:1.5">This removes only notifications from this inbox. Your bills and customer data will stay safe.</p><div style="display:flex;gap:12px"><button type="button" data-clear-cancel style="flex:1;padding:12px;border:0;border-radius:10px;background:#16a34a;color:#fff;font-weight:800">Cancel</button><button type="button" data-clear-confirm style="flex:1;padding:12px;border:0;border-radius:10px;background:#dc2626;color:#fff;font-weight:800">Clear</button></div></div>';
            const finish=value=>{dialog.remove();resolve(value)};
            dialog.querySelector("[data-clear-cancel]").addEventListener("click",()=>finish(false));
            dialog.querySelector("[data-clear-confirm]").addEventListener("click",()=>finish(true));
            dialog.addEventListener("click",event=>{if(event.target===dialog)finish(false)});
            panel.appendChild(dialog);
          });
          if(!confirmed)return;
          status.textContent="Clearing notifications…";
          try{if(!window.dkClearCustomerNotifications)throw new Error("Notification service is still loading. Refresh and try again.");await window.dkClearCustomerNotifications(customerPhone,customerPin);await loadNotifications();}
          catch(error){status.textContent=error.message||"Could not clear notifications."}
        });
        let pressTimer=null;
        const cancelPress=()=>{if(pressTimer)clearTimeout(pressTimer);pressTimer=null};
        rows.querySelectorAll("[data-customer-notice-id]").forEach(card=>{
          card.addEventListener("pointerdown",()=>{cancelPress();pressTimer=setTimeout(async()=>{
            const id=card.getAttribute("data-customer-notice-id");if(!id)return;
            if(!await askDeleteNotification())return;
            status.textContent="Deleting notification…";
            try{if(!window.dkDeleteCustomerNotification)throw new Error("Notification service is still loading. Refresh and try again.");await window.dkDeleteCustomerNotification(customerPhone,customerPin,id);await loadNotifications();}
            catch(error){status.textContent=error.message||"Could not delete notification."}
          },650)});
          ["pointerup","pointerleave","pointercancel"].forEach(event=>card.addEventListener(event,cancelPress));
          card.addEventListener("contextmenu",event=>event.preventDefault());
        });
      }catch(e){if(!silent)status.textContent=e.message||"Could not load notifications."}
    };
    loadNotifications();customerNotificationPoll=setInterval(()=>{if(document.getElementById("dkCustomerNotificationPanel"))loadNotifications(true);else{clearInterval(customerNotificationPoll);customerNotificationPoll=null;}},8000);
  }

  document.addEventListener("click",function(e){if(e.target?.id==="dkCustomerNotificationsBell")openCustomerNotificationPanel(window.__dkCustomerPhoneForNotifications,window.__dkCustomerPinForNotifications)});
  function openCustomerPortal(customerId){
    const c=(state.customers||[]).find(x=>String(x.id)===String(customerId));
    if(!c){toast("Customer record not found");return}
    const phoneKey=normPhone(c.phone);
    const accounts=(state.customers||[]).filter(x=>phoneKey&&normPhone(x.phone)===phoneKey);
    const visibleAccounts=accounts.length?accounts:[c];
    const ids=new Set(visibleAccounts.map(x=>String(x.id)));
    const shop=state.shop||{};
    const tx=(state.tx||[]).filter(t=>ids.has(String(t.customerId)));
    const sales=tx.filter(t=>t.type==="sale");
    const payments=tx.filter(t=>t.type==="payment"&&Number(t.amount)>0);
    const due=visibleAccounts.reduce((sum,account)=>sum+Math.max(0,Number(balance(account.id))||0),0);
    const paid=payments.reduce((s,t)=>s+(Number(t.amount)||0),0);
    const salesTotal=sales.reduce((s,t)=>s+(Number(t.total)||0),0);
    const sorted=(arr)=>arr.slice().sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
    const contactDigits=String(shop.phone||"").replace(/\\D/g,"");
    const waDigits=contactDigits.length===10?"91"+contactDigits:contactDigits;
    const itemRows=sales.flatMap(t=>(Array.isArray(t.lines)?t.lines:Array.isArray(t.items)?t.items:[]).map(i=>({
      name:i.name||i.itemName||i.title||"Item",
      qty:Number(i.qty??i.quantity)||1,
      price:Number(i.price??i.rate??i.unitPrice)||0,
      total:Number(i.total??i.amount)||((Number(i.qty??i.quantity)||1)*(Number(i.price??i.rate??i.unitPrice)||0)),
      date:t.date,
      bill:t.id
    })));
    const billHtml=sales.length?sorted(sales).map(t=>{
      const savedLines=Array.isArray(t.lines)?t.lines:Array.isArray(t.items)?t.items:[]; const items=savedLines.length?savedLines.map(i=>{
        const qty=Number(i.qty??i.quantity)||1,price=Number(i.price??i.rate??i.unitPrice)||0;
        const lineTotal=Number(i.total??i.amount)||qty*price;
        return '<div class="dk-customer-item-row"><span>'+esc(i.name||i.itemName||i.title||"Item")+' <small>× '+qty+'</small></span><strong>'+money(lineTotal)+'</strong></div>';
      }).join(""):"<div class=\"dk-muted-note\">Item details were not saved for this bill.</div>";
      return '<article class="dk-exec-record dk-customer-bill"><div class="dk-record-icon">🧾</div><div class="dk-record-main"><b>Bill '+esc(t.id||"")+'</b><small>'+new Date(t.date||Date.now()).toLocaleString()+'</small><div class="dk-record-items">'+items+'</div></div><strong class="dk-record-amount">'+money(Number(t.total)||0)+'</strong></article>';
    }).join(""):'<div class="dk-empty">No bills available for this customer yet.</div>';
    const payHtml=payments.length?sorted(payments).map(t=>'<article class="dk-exec-record"><div class="dk-record-icon">✓</div><div class="dk-record-main"><b>Payment received</b><small>'+new Date(t.date||Date.now()).toLocaleString()+' • '+esc(t.mode||"payment")+'</small></div><strong class="dk-customer-paid">+'+money(Number(t.amount)||0)+'</strong></article>').join(""):'<div class="dk-empty">No paid payments available.</div>';
    const khataHtml=sorted(tx).map(t=>{
      const isPayment=t.type==="payment";
      const amount=isPayment?Number(t.amount)||0:Number(t.total)||0;
      const account=visibleAccounts.find(account=>String(account.id)===String(t.customerId)); return '<article class="dk-exec-record"><div class="dk-record-icon">'+(isPayment?"✓":"₹")+'</div><div class="dk-record-main"><b>'+esc(isPayment?"Payment recorded":"Khata Bill")+'</b><small>'+esc(account?.name||c.name)+' • '+new Date(t.date||Date.now()).toLocaleString()+(t.mode?" • "+esc(t.mode):"")+'</small></div><strong class="'+(isPayment?"dk-customer-paid":"dk-customer-due")+'">'+(isPayment?"−":"")+money(amount)+'</strong></article>';
    }).join("")||'<div class="dk-empty">No Khata transactions available.</div>';
    const allItemsHtml=itemRows.length?itemRows.map(i=>'<article class="dk-customer-item-card"><div><b>'+esc(i.name)+'</b><small>'+esc(i.bill?"Bill "+i.bill:"Item")+' • '+new Date(i.date||Date.now()).toLocaleDateString()+'</small><span>'+i.qty+' × '+money(i.price)+'</span></div><strong>'+money(i.total)+'</strong></article>').join(""):'<div class="dk-empty">No saved item details are available in this customer’s bills.</div>';
    const shopRows=[
      ["Shop name",shop.name||"Not added","🏪"],
      ["Owner name",shop.owner||"Not added","👤"],
      ["Shop contact",shop.phone||"Not added","📞"],
      ["Shop address",shop.address||"Not added","📍"],
      ["UPI ID",shop.upi||"Not added","💳"]
    ];
    modal('<div class="dk-customer-portal dk-executive-portal dk-customer-fullscreen">'+
      '<div class="dk-customer-screen-top"><button class="dk-exec-back" type="button" onclick="openCustomerLogin()" aria-label="Back to customer login">‹</button><div><span>DUKAAN KHATA • CUSTOMER VIEW</span><h2>My Shops & Khata</h2></div><button class="dk-customer-screen-close" type="button" onclick="closeModal()" aria-label="Close customer view">×</button></div>'+
      '<div class="dk-exec-hero"><div class="dk-exec-avatar">👤</div><div class="dk-exec-identity"><span>PRIVATE CUSTOMER ACCOUNT</span><h2>'+esc(c.name)+'</h2><small>📱 '+esc(c.phone||"No customer mobile saved")+'</small></div><div class="dk-exec-lock">🔒</div></div>'+
      '<div class="dk-exec-welcome"><b>Welcome back, '+esc(c.name)+'</b><small>Your shop profile, contact, saved items, bills and payment history</small></div>'+
      '<div class="dk-customer-summary dk-exec-summary"><div><small>TOTAL BILLS</small><b>'+money(salesTotal)+'</b></div><div><small>TOTAL PAID</small><b class="dk-customer-paid">'+money(paid)+'</b></div><div><small>OUTSTANDING DUE</small><b class="dk-customer-due">'+money(due)+'</b></div></div>'+
      '<div class="dk-exec-section"><div class="dk-exec-section-title"><span>🏪</span><div><h3>Complete Shop Details</h3><small>Shop identity and contact information</small></div></div><div class="dk-customer-shop-grid">'+shopRows.map(r=>'<div class="dk-customer-shop-row"><span>'+r[2]+'</span><div><small>'+r[0]+'</small><b>'+esc(r[1])+'</b></div></div>').join("")+'</div>'+(contactDigits?'<div class="dk-customer-contact-actions"><a href="tel:'+esc(shop.phone||"")+'">📞 Call shop</a><a target="_blank" rel="noopener noreferrer" href="https://wa.me/'+esc(waDigits)+'?text='+encodeURIComponent("Hello "+(shop.name||"shop")+", I am "+(c.name||"a customer")+".")+'">🟢 WhatsApp shop</a></div>':"")+'</div>'+
      '<div class="dk-exec-section"><div class="dk-exec-section-title"><span>👥</span><div><h3>Accounts for This Mobile</h3><small>'+visibleAccounts.length+' matching customer record(s) saved here</small></div></div><div class="dk-customer-shop-grid">'+visibleAccounts.map(account=>'<div class="dk-customer-shop-row"><span>👤</span><div><small>Customer account</small><b>'+esc(account.name||"Customer")+'</b><b>'+esc(account.phone||"No mobile saved")+'</b>'+(account.address?'<small>'+esc(account.address)+'</small>':"")+'</div></div>').join("")+'</div></div>'+
      '<div class="dk-exec-section"><div class="dk-exec-section-title"><span>🛍️</span><div><h3>All Items Bought</h3><small>Item quantities, unit prices and bill totals from saved records</small></div></div><div class="dk-customer-items-list">'+allItemsHtml+'</div></div>'+
      '<div class="dk-exec-section"><div class="dk-exec-section-title"><span>📒</span><div><h3>My Khata</h3><small>All transactions for this customer</small></div></div>'+khataHtml+'</div>'+
      '<div class="dk-exec-section"><div class="dk-exec-section-title"><span>🧾</span><div><h3>My Bills</h3><small>Bill-by-bill items and amounts</small></div></div>'+billHtml+'</div>'+
      '<div class="dk-exec-section"><div class="dk-exec-section-title"><span>💚</span><div><h3>Paid Payments</h3><small>Payments recorded for this account</small></div></div>'+payHtml+'</div>'+
      '<div class="dk-exec-private">🔐 <span>This is a read-only customer view. Only this customer’s records and the shop’s saved public profile are shown.</span></div>'+
      '</div>');
  }
  async function startGoogleLogin(){
    const sb=client();
    if(!sb){toast("Google sign-in is unavailable. Please refresh and try again.");return}
    try{
      const {data:{session:previousSession},error:readError}=await sb.auth.getSession();
      if(readError)throw readError;
      if(previousSession?.user){
        const {error:signOutError}=await sb.auth.signOut({scope:"local"});
        if(signOutError)throw signOutError;
      }
      const {data:{session:remainingSession},error:verifyError}=await sb.auth.getSession();
      if(verifyError)throw verifyError;
      if(remainingSession?.user){
        toast("The previous Google session is still active. Account switching was stopped to protect your data.");
        return;
      }
      clearVisibleOwnerState();
      saveAccount(null);
      sessionStorage.setItem("dk_owner_login_pending","1");
      sessionStorage.setItem("dk_login_role","owner");
      const redirectTo=window.location.origin+window.location.pathname;
      const {error}=await sb.auth.signInWithOAuth({provider:"google",options:{redirectTo,queryParams:{prompt:"select_account"}}});
      if(error)throw error;
    }catch(e){
      sessionStorage.removeItem("dk_owner_login_pending");
      sessionStorage.removeItem("dk_login_role");
      toast("Google sign-in failed: "+(e?.message||"Please try again."));
    }
  }

  async function logoutDukaanKhata(){
    const sb=client();
    try{
      if(sb){
        const {error}=await sb.auth.signOut({scope:"local"});
        if(error)throw error;
        const {data:{session:remainingSession},error:verifyError}=await sb.auth.getSession();
        if(verifyError)throw verifyError;
        if(remainingSession?.user){
          throw new Error("The previous Google session is still active. Please retry logout before switching accounts.");
        }
      }
      clearVisibleOwnerState();
      clearInterval(cloudPollTimer);
      if(sb&&cloudRealtimeChannel){
        try{await sb.removeChannel(cloudRealtimeChannel)}catch(e){}
      }
      cloudRealtimeChannel=null;
      cloudRealtimeUid="";
      saveAccount(null);
      if(window.closeModal)window.closeModal();
      if(window.openDukaanLogin)window.openDukaanLogin();
      if(window.toast)window.toast("Logged out. Your saved records remain on this device.");
    }catch(e){
      console.error("Owner logout failed:",e);
      if(window.toast)window.toast("Logout failed. Please try again.");
    }
  }

  window.openDukaanLogin=openDukaanLogin;
  window.openOwnerLogin=openOwnerLogin;
  window.openCustomerLogin=openCustomerLogin;
  window.findCustomerPortal=findCustomerPortal;
  window.openCustomerPortal=openCustomerPortal;
  window.closeCustomerFullScreen=closeCustomerFullScreen;
  window.openDukaanProfile=openDukaanLogin;
  window.logoutDukaanKhata=logoutDukaanKhata;
  window.startGoogleLogin=startGoogleLogin;

  let launchLoginShown=false;
  function showLoginAfterLaunch(){
    if(launchLoginShown)return;
    launchLoginShown=true;
    const params=new URLSearchParams(window.location.search);
    if(params.get("dk_google_login")==="1"){
      params.delete("dk_google_login");
      const cleanUrl=window.location.pathname+(params.toString()?"?"+params.toString():"")+window.location.hash;
      window.history.replaceState({},document.title,cleanUrl);
      window.setTimeout(()=>{if(window.startGoogleLogin)window.startGoogleLogin()},250);
      return;
    }
    // Keep the familiar sequence: splash, then Owner / Customer chooser.
    // Any saved owner session is restored in parallel; Owner Login waits for it.
    if(sessionStorage.getItem("dk_owner_login_pending")==="1")return;
    try{
      if(window.openDukaanLogin)window.openDukaanLogin();
      else window.setTimeout(()=>{if(window.openDukaanLogin)window.openDukaanLogin()},250);
    }catch(err){
      console.error("Could not open Dukaan Khata access popup:",err);
      window.setTimeout(()=>{try{if(window.openDukaanLogin)window.openDukaanLogin()}catch(e){console.error(e)}},300);
    }
  }
  function boot(){
    // Authentication initialization must not block the launch access popup.
    try{Promise.resolve(init()).catch(err=>console.warn("Dukaan Khata auth initialization failed:",err));}
    catch(err){console.warn("Dukaan Khata auth initialization failed:",err);}
    let launchFinished=false;
    const finishLaunch=()=>{
      if(launchFinished)return;
      launchFinished=true;
      showLoginAfterLaunch();
    };
    window.addEventListener("uvms-launch-complete",finishLaunch,{once:true});
    // Fallback in case splash timing or a service worker prevents its event.
    window.setTimeout(()=>{
      const splash=document.getElementById("uvmsLaunchSplash");
      if(splash)splash.remove();
      finishLaunch();
    },2800);
    if(!document.getElementById("uvmsLaunchSplash"))window.setTimeout(finishLaunch,80);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();