const KEY="dukaan_khata_infinity_v2";
// Cloud owner state must be explicitly restored for the verified account before any writes are accepted.
window.DukaanKhataOwnerReady=false;
// Remove legacy Cashfree/backend configuration without touching shop or transaction records.
try{localStorage.removeItem("dukaan_payment_api");localStorage.removeItem("dukaan_khata_payments_v1")}catch(e){}
let state=defaults(),khataFilter="all",customerStatusFilter="all",longPress=null,suppressClickUntil=0;
Object.defineProperty(window,"state",{configurable:true,get:()=>state,set:v=>{state=v}});

function defaults(){return{shop:{name:"My Dukaan",owner:"Shop Owner",phone:"",upi:"",address:""},customers:[],tx:[],expenses:[],returns:[],reminders:[],familyAccounts:[],deletedCustomerIds:[],deletedFamilyAccountIds:[],deletedRecordIds:{tx:[],expenses:[],returns:[],reminders:[]},settings:{theme:"light",language:"English"}}}
function loadState(){
  try{
    const raw=localStorage.getItem(KEY)||localStorage.getItem("dukaan_khata_infinity_v1");
    const x=raw?JSON.parse(raw):{};
    const savedTheme=localStorage.getItem("dukaan_khata_background_theme");
    const deletedCustomerIds=Array.from(new Set((Array.isArray(x.deletedCustomerIds)?x.deletedCustomerIds:[]).map(String)));
    const deletedFamilyAccountIds=Array.from(new Set((Array.isArray(x.deletedFamilyAccountIds)?x.deletedFamilyAccountIds:[]).map(String)));
    const deletedFamilies=new Set(deletedFamilyAccountIds);
    const familyAccounts=(Array.isArray(x.familyAccounts)?x.familyAccounts:[]).filter(f=>!deletedFamilies.has(String(f?.id)));
    const deleted=new Set(deletedCustomerIds);
    const deletedRecordIds={...(x.deletedRecordIds||{})};
    for(const k of ["tx","expenses","returns","reminders"])deletedRecordIds[k]=Array.from(new Set((Array.isArray(deletedRecordIds[k])?deletedRecordIds[k]:[]).map(String)));
    const customers=(Array.isArray(x.customers)?x.customers:[]).filter(c=>!deleted.has(String(c?.id)));
    const tx=(Array.isArray(x.tx)?x.tx:[]).filter(t=>!deleted.has(String(t?.customerId??t?.customer_id??"")));
    const reminders=(Array.isArray(x.reminders)?x.reminders:[]).filter(r=>!deleted.has(String(r?.customerId??r?.customer_id??"")));
    return {...defaults(),...x,shop:{...defaults().shop,...(x.shop||{})},settings:{...defaults().settings,...(x.settings||{}),theme:(savedTheme==="dark"||savedTheme==="light")?savedTheme:((x.settings||{}).theme==="dark"?"dark":"light")},customers,tx,familyAccounts,deletedFamilyAccountIds,
      expenses:(Array.isArray(x.expenses)?x.expenses:[]).filter(v=>!deletedRecordIds.expenses.includes(String(v?.id))),returns:(Array.isArray(x.returns)?x.returns:[]).filter(v=>!deletedRecordIds.returns.includes(String(v?.id))),reminders:reminders.filter(v=>!deletedRecordIds.reminders.includes(String(v?.id))),tx:tx.filter(v=>!deletedRecordIds.tx.includes(String(v?.id))),deletedRecordIds,deletedCustomerIds};
  }catch(e){return defaults()}
}
function markRecordDeleted(collection,id){const all=state.deletedRecordIds&&typeof state.deletedRecordIds==="object"?state.deletedRecordIds:{};const ids=new Set((Array.isArray(all[collection])?all[collection]:[]).map(String));ids.add(String(id));state.deletedRecordIds={...all,[collection]:Array.from(ids)}}
function saveSharedPreference(key,value){
  if(typeof window.dkSaveSharedPreference==="function")return window.dkSaveSharedPreference(key,value);
  try{
    if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,String(value));
    state.cloudPreferences={...(state.cloudPreferences||{}),[key]:value===null?null:String(value)};
    return saveState();
  }catch(e){console.warn("Could not save shared preference",key,e);return false}
}
function dkOwnerCloudRestorePending(){
  if(window.DukaanKhataMode!=="cloud")return false;
  const ownerId=window.DukaanKhataUser?.id;
  return !!ownerId&&(window.DukaanKhataOwnerReady!==true||
    localStorage.getItem("dukaan_khata_cloud_user_id")!==ownerId||
    localStorage.getItem("dukaan_khata_local_cloud_ready")!=="1");
}
function dkIsSaveActionButton(button){
  if(!button)return false;
  const label=String(button.textContent||"").toLowerCase();
  const identity=[button.id,button.getAttribute("onclick"),button.className].join(" ").toLowerCase();
  return /\\bsave\\b|record (payment|return)|save to khata|save bill|save profile/.test(label)||
    /save|savecustomer|saveprofile|savepayment|savebill|saveexpense|savereturn|savefamily/.test(identity);
}
// The dashboard intentionally opens while cloud restore continues in the background.
// Do not let a tap mutate data during that short restore window: explain the wait,
// then allow the same action as soon as the verified owner snapshot is ready.
document.addEventListener("click",event=>{
  const button=event.target?.closest?.("button");
  if(!button||!dkIsSaveActionButton(button)||!dkOwnerCloudRestorePending())return;
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  toast("Your shop data is still loading from the cloud. Please wait a moment, then tap Save again. Nothing has been saved yet.");
},true);
document.addEventListener("submit",event=>{
  const form=event.target;
  if(!form||!form.querySelector("button[type='submit']")||!dkOwnerCloudRestorePending())return;
  const submitter=event.submitter||form.querySelector("button[type='submit']");
  if(!dkIsSaveActionButton(submitter))return;
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  toast("Your shop data is still loading from the cloud. Please wait a moment, then tap Save again. Nothing has been saved yet.");
},true);
function saveState(){
  if(window.DukaanKhataMode==="cloud"){
    const ownerId=window.DukaanKhataUser?.id;
    if(!ownerId){
      console.warn("Owner data save blocked: sign in with Google first.");
      toast("Please sign in with your owner Google account before saving.");
      return false;
    }
    if(window.DukaanKhataOwnerReady!==true || localStorage.getItem("dukaan_khata_cloud_user_id")!==ownerId ||
       localStorage.getItem("dukaan_khata_local_cloud_ready")!=="1"){
      console.warn("Owner data save blocked until this Google account's cloud data has finished restoring.");
      toast("Your shop data is still loading from the cloud. Please wait a moment, then tap Save again. Nothing has been saved yet.");
      return false;
    }
  }
  let previous=null;
  try{previous=JSON.parse(localStorage.getItem(KEY)||"null")}catch(e){}
  // Mark edited transaction records with a fresh activity timestamp so Khata can sort
  // the customer's latest bill/payment record to the top even if the original date stays unchanged.
  if(previous&&Array.isArray(state.tx)&&Array.isArray(previous.tx)){
    const priorById=new Map(previous.tx.map(t=>[String(t?.id),t]));
    const stamp=new Date().toISOString();
    state.tx=state.tx.map(t=>{
      const prior=priorById.get(String(t?.id));
      if(prior&&JSON.stringify(prior)!==JSON.stringify(t)&&!t.updatedAt)t={...t,updatedAt:stamp};
      return t;
    });
  }
  try{
    localStorage.setItem(KEY,JSON.stringify(state));
    // Publish only the customer portal projection; do not sync the full owner ledger.
    if(window.dkPublishCustomerPortalSnapshot)window.dkPublishCustomerPortalSnapshot(state);
    if(previous&&window.dkNotifyCustomerAccount){
      const customers=Array.isArray(state.customers)?state.customers:[];
      const oldCustomers=Array.isArray(previous.customers)?previous.customers:[];
      const allCustomers=new Map([...oldCustomers,...customers].map(c=>[String(c?.id),c]));
      const txs=x=>Array.isArray(x?.tx)?x.tx:[];
      const customerTx=(snapshot,id)=>txs(snapshot).filter(t=>String(t?.customerId??t?.customer_id??"")===String(id));
      const signature=items=>JSON.stringify(items.slice().sort((a,b)=>String(a?.id||"").localeCompare(String(b?.id||""))));
      const money=v=>"₹"+Number(v||0).toLocaleString("en-IN",{maximumFractionDigits:2});
      const shopName=String(state.shop?.name||"Dukaan Khata").slice(0,60);
      for(const [id,c] of allCustomers){
        if(!c)continue;
        const before=customerTx(previous,id),after=customerTx(state,id);
        if(signature(before)===signature(after))continue;
        const customer=customers.find(x=>String(x?.id)===id)||c;
        const phone=customer?.phone||c.phone;
        if(!phone)continue;
        const sales=after.filter(t=>t.type==="sale"),payments=after.filter(t=>t.type==="payment"&&Number(t.amount)>0);
        const total=sales.reduce((n,t)=>n+(Number(t.total)||0),0);
        const paid=payments.reduce((n,t)=>n+(Number(t.amount)||0),0);
        const due=Math.max(0,total-paid);
        const changedTx=after.find(t=>{const old=before.find(b=>String(b?.id)===String(t?.id));return !old||JSON.stringify(old)!==JSON.stringify(t)})||after[0];
        const changedType=changedTx?.type==="payment"?"Payment recorded":changedTx?.type==="sale"?"Bill updated":"Account updated";
        const lines=Array.isArray(changedTx?.lines)?changedTx.lines:[];
        const itemSummary=lines.slice(0,3).map(line=>{
          const name=String(line?.name||line?.itemName||line?.item||"Item").slice(0,36);
          const qty=Number(line?.qty??line?.quantity??1)||1;
          const amount=Number(line?.total??line?.price??0)||0;
          return name+" ×"+qty+" ("+money(amount)+")";
        }).join(", ");
        const latestAmount=changedTx?.type==="payment"?Number(changedTx.amount)||0:Number(changedTx?.total)||0;
        const details=[
          changedType+(latestAmount?" "+money(latestAmount):""),
          itemSummary?"Items: "+itemSummary:"",
          "Bill total: "+money(total),
          "Paid: "+money(paid),
          "Outstanding: "+money(due),
          "Shop: "+shopName
        ].filter(Boolean).join(" • ").slice(0,340);
        const title=String(customer?.name||"Customer").slice(0,70)+" • Account update";
        Promise.resolve().then(()=>window.dkNotifyCustomerAccount(phone,title,details)).catch(e=>console.warn("Customer notification failed",e));
      }
    }
    // Verify that the local write really completed before reporting success.
    const verified=JSON.parse(localStorage.getItem(KEY)||"null");
    if(!verified||!Array.isArray(verified.customers)||!Array.isArray(verified.tx))throw new Error("Local save verification failed");
    if(window.dkQueueSync)window.dkQueueSync();
    return true;
  }catch(e){
    console.error("Dukaan Khata local save failed:",e);
    toast("Save failed on this device. Please download a backup and free device storage before trying again.");
    return false;
  }
}
function openUVMSLogo(){
  const m=document.getElementById("modal"),b=document.getElementById("modalBody");
  if(!m||!b)return;
  b.innerHTML='<div class="uvms-fullscreen-logo" role="dialog" aria-modal="true" aria-label="UVMS logo"><button class="uvms-fullscreen-close" type="button" aria-label="Close UVMS logo" onclick="closeUVMSLogo()">×</button><div class="uvms-popup-logo uvms-logo" aria-label="UVMS"><span class="uvms-crown">◆</span><strong>UVMS</strong><i></i></div><div class="uvms-popup-title">UVMS</div><div class="uvms-popup-sub">Dukaan Khata</div></div>';
  m.classList.remove("hidden");
  m.classList.add("uvms-logo-modal");
  document.body.classList.add("uvms-logo-open");
}
function closeUVMSLogo(){
  document.getElementById("modal")?.classList.add("hidden");
  document.getElementById("modal")?.classList.remove("uvms-logo-modal");
  document.body.classList.remove("uvms-logo-open");
}
function getPassProfile(){
  let p=JSON.parse(localStorage.getItem("dukaan_khata_pass_profile")||"null");
  if(!p){p={points:0,stamps:0,rewards:0,redeemed:0,referrals:0,visits:0};savePassProfile(p)}
  p.visits=Number(p.visits||0);p.referrals=Number(p.referrals||0);p.stamps=Number(p.stamps||0);p.points=Number(p.points||0);p.rewards=Number(p.rewards||0);p.redeemed=Number(p.redeemed||0);
  return p;
}
function savePassProfile(p){saveSharedPreference("dukaan_khata_pass_profile",JSON.stringify(p))}
function passTier(points){return points>=1000?"DIAMOND":points>=500?"GOLD":points>=200?"SILVER":"STARTER"}
function passQr(text,id){
  const box=document.getElementById(id);if(!box)return;
  box.innerHTML="";
  const value=String(text);
  try{
    if(window.QRCode)new QRCode(box,{text:value,width:150,height:150,colorDark:"#062b38",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.M});
    else box.innerHTML='<div style="padding:18px;color:#b00">QR library unavailable. Refresh and try again.</div>';
  }catch(e){box.innerHTML='<div style="padding:18px;color:#b00">QR could not be created.</div>'}
}
function passAddPoints(n){
  const p=getPassProfile();p.points=Math.max(0,p.points+(Number(n)||0));p.visits+=1;p.stamps=(p.stamps+1)%10;savePassProfile(p);openDigitalPassword();toast("Pass rewards updated ✓");
}
function passRedeem(){
  const p=getPassProfile();
  if(p.points<100){toast("Need 100 points to redeem");return}
  p.points-=100;p.rewards++;p.redeemed++;savePassProfile(p);openDigitalPassword();toast("Reward redeemed ✓");
}
function passShare(){
  const s=state.shop||{},p=getPassProfile();
  const text="Dukaan Club Pass — "+(s.name||"My Dukaan")+"\nTier: "+passTier(p.points)+"\nPoints: "+p.points+"\n";
  if(navigator.share)navigator.share({title:"Dukaan Club Pass",text}).catch(()=>{});
  else window.open("https://wa.me/?text="+encodeURIComponent(text),"_blank");
}
function openClubFeature(type){
  const p=getPassProfile(),tier=passTier(p.points),next=tier==="STARTER"?200:tier==="SILVER"?500:tier==="GOLD"?1000:1000;
  const data={
    wallet:["🎁 Rewards Wallet","Use your points for rewards.","Points: "+p.points,"You can redeem 100 points for one reward."],
    streak:["🔥 Visit Streak","Keep visiting to build your streak.","Stamps: "+p.stamps+"/10","Each recorded visit adds a stamp and points."],
    refer:["🤝 Refer & Earn","Invite customers and grow your club.","Referrals: "+p.referrals,"Tap Share & Invite to send your Club Pass."],
  }[type];
  modal('<div class="dk-club-feature-view"><div class="dk-club-feature-head"><span>'+data[0].split(" ")[0]+'</span><div><h2>'+esc(data[0].slice(data[0].indexOf(" ")+1))+'</h2><small>'+esc(data[1])+'</small></div></div><div class="dk-club-feature-card"><b>'+esc(data[2])+'</b><p>'+esc(data[3])+'</p></div><div class="dk-club-feature-actions">'+
    (type==="wallet"?'<button class="dk-pass-share" onclick="passRedeem()">🎁 Redeem 100 Points</button>':'')+
    (type==="streak"?'<button class="dk-pass-share" onclick="passAddPoints(25)">🔥 Record Visit +25 Points</button>':'')+
    (type==="offers"?'<button class="dk-pass-share" onclick="toast(\'Offer noted ✓\');closeModal()">🏷️ Claim Member Offer</button>':'')+
    (type==="special"?'<button class="dk-pass-share" onclick="passAddPoints(50)">🎂 Add 50 Bonus Points</button>':'')+
    (type==="refer"?'<button class="dk-pass-share" onclick="passShare();toast(\'Invite shared ✓\')">↗ Share & Invite</button>':'')+
    (type==="vip"?'<button class="dk-pass-share" onclick="openDigitalPassword()">⭐ View My Pass</button>':'')+
    '</div></div>');
}
function openDigitalPassword(){
  const s=state.shop||{},p=getPassProfile(),tier=passTier(p.points);
  const totalSales=state.customers.reduce((n,c)=>n+Math.max(0,Number(balance(c.id)||0)),0);
  const top=state.customers.slice().sort((a,b)=>(balance(b.id)||0)-(balance(a.id)||0))[0];
  const qrValue=location.origin+location.pathname+"?dukaanClub="+encodeURIComponent(s.name||"shop")+"#club-pass";
  modal('<div class="dk-pass-shell dk-club-pass">'+
    '<div class="dk-club-top"><div class="dk-club-mark">DK</div><div><span>DUKAAN KHATA</span><h2>Dukaan Club Pass</h2><small>Your shop membership & rewards hub</small></div><b>PREMIUM</b></div>'+
    '<div class="dk-club-card"><div class="dk-club-ribbon">'+tier+' MEMBER</div><div class="dk-club-shop">'+esc(s.name||"My Dukaan")+'</div><div class="dk-club-number">DK • '+String((s.name||"DUKAAN").replace(/\s+/g,"").slice(0,5)).toUpperCase()+' • MEMBER</div><div class="dk-club-stats"><div><small>POINTS</small><strong>'+p.points+'</strong></div><div><small>STAMPS</small><strong>'+p.stamps+'/10</strong></div><div><small>REWARDS</small><strong>'+p.rewards+'</strong></div></div><div class="dk-club-progress"><span style="width:'+Math.min(100,(p.points%500)/5)+'%"></span></div><small class="dk-club-next">'+(tier==="DIAMOND"?"Top tier reached":"Next tier: "+(tier==="STARTER"?"SILVER":tier==="SILVER"?"GOLD":"DIAMOND"))+'</small></div>'+
    '<div class="dk-club-tabs"><button class="active" id="clubMemberTab">🎟️ My Pass</button><button id="clubOwnerTab">🏪 Owner Hub</button></div>'+
    '<div id="clubMemberView"><div class="dk-club-qrrow"><div id="clubPassQr" class="dk-pass-qr"></div><div><b>Scan at the counter</b><p>Scan this QR with any phone camera/QR scanner to open the Dukaan Club page.</p><button class="dk-pass-share" onclick="passShare()">↗ Share Pass</button></div></div><div class="dk-club-features"><button type="button" onclick="openClubFeature(\'wallet\')">🎁<b>Rewards Wallet</b><small>Redeem every 100 points</small></button><button type="button" onclick="openClubFeature(\'streak\')">🔥<b>Visit Streak</b><small>Build 10 stamps for a bonus</small></button><button type="button" onclick="openClubFeature(\'offers\')">🏷️<b>Member Offers</b><small>Exclusive shop deals</small></button><button type="button" onclick="openClubFeature(\'special\')">🎂<b>Special Days</b><small>Birthday & festival offers</small></button><button type="button" onclick="openClubFeature(\'refer\')">🤝<b>Refer & Earn</b><small>Invite customers to the club</small></button><button type="button" onclick="openClubFeature(\'vip\')">⭐<b>VIP Tier</b><small>Starter • Silver • Gold • Diamond</small></button></div><div class="dk-club-actions"><button class="dk-pass-share" onclick="passRedeem()">🎁 Redeem 100 Points</button><button class="dk-pass-mini" onclick="closeModal();openCustomerHub()">👥 Customer Hub</button></div></div>'+
    '<div id="clubOwnerView" hidden><div class="dk-owner-dashboard"><div><small>CONNECTED CUSTOMERS</small><b>'+state.customers.length+'</b></div><div><small>KHATA DUE</small><b>'+money(totalSales)+'</b></div><div><small>TOP CUSTOMER</small><b>'+esc(top?.name||"—")+'</b></div></div><div class="dk-owner-actions"><button onclick="passAddPoints(50)">＋ Add 50 Points</button><button onclick="passAddPoints(100)">🎟️ Give Stamp</button><button onclick="passRedeem()">🎁 Redeem Reward</button><button onclick="closeModal();addCustomer()">＋ Invite Customer</button></div><p class="dk-club-note">Owner Hub is a quick rewards control panel. Existing Khata and payment records remain unchanged.</p></div>'+
    '<div class="dk-club-footer">🛡️ Membership pass • Rewards • Offers • Customer engagement</div><button class="dk-pass-close" onclick="closeModal()">Close</button></div>');
  passQr(qrValue,"clubPassQr");
  const mt=document.getElementById("clubMemberTab"),ot=document.getElementById("clubOwnerTab"),mv=document.getElementById("clubMemberView"),ov=document.getElementById("clubOwnerView");
  mt?.addEventListener("click",()=>{mt.classList.add("active");ot?.classList.remove("active");mv.hidden=false;ov.hidden=true});
  ot?.addEventListener("click",()=>{ot.classList.add("active");mt?.classList.remove("active");mv.hidden=true;ov.hidden=false});
}
function openDigitalPassColor(){
  const saved=localStorage.getItem("dukaan_khata_pass_color")||"#4f46e5";
  const colors=["#111827","#176b4d","#1d4ed8","#4f46e5","#7c3aed","#b45309","#be123c","#0f766e","#334155"];
  modal('<div class="outstanding-color-editor"><span class="eyebrow">DIGITAL APP PASS</span><h2>🎨 Pass Background</h2><p class="muted">Choose the background color for your Digital App Pass.</p><div class="color-preview" id="passColorPreview"><span>🎫 DIGITAL APP PASS</span><strong>Shop & Owner Profile</strong></div><div class="color-swatches">'+colors.map(c=>'<button type="button" class="color-swatch" data-color="'+c+'" style="background:'+c+'" aria-label="Choose '+c+'"></button>').join("")+'</div><label class="color-custom-label">Custom color<input type="color" id="passColorInput" value="'+saved+'"></label><div class="logo-editor-actions"><button class="btn" id="resetPassColor" type="button">↩ Default</button><button class="primary" id="savePassColor" type="button">✓ Save Color</button></div></div>');
  let selected=saved,preview=document.getElementById("passColorPreview");
  const update=()=>{if(preview)preview.style.background=selected};
  document.querySelectorAll(".color-swatch").forEach(b=>b.addEventListener("click",()=>{selected=b.dataset.color;document.getElementById("passColorInput").value=selected;update()}));
  document.getElementById("passColorInput")?.addEventListener("input",e=>{selected=e.target.value;update()});
  document.getElementById("resetPassColor")?.addEventListener("click",()=>{selected="linear-gradient(135deg,#111827,#4f46e5,#06b6d4)";update()});
  document.getElementById("savePassColor")?.addEventListener("click",()=>{saveSharedPreference("dukaan_khata_pass_color",selected);closeModal();toast("Digital App Pass color updated");});
  update();
}
function openOutstandingColor(){
  const saved=localStorage.getItem("dukaan_khata_outstanding_color")||"";
  const colors=["#0b1220","#176b4d","#1d4ed8","#7c3aed","#b45309","#be123c","#0f766e","#334155"];
  modal('<div class="outstanding-color-editor"><span class="eyebrow">HOMEPAGE STYLE</span><h2>🎨 Outstanding Color</h2><p class="muted">Choose the background color for “Outstanding to receive”.</p>'+
    '<div class="color-preview" id="outstandingColorPreview"><span>Outstanding to receive</span><strong>₹12,500</strong></div>'+
    '<div class="color-swatches">'+colors.map(c=>'<button type="button" class="color-swatch" data-color="'+c+'" style="background:'+c+'" aria-label="Choose '+c+'"></button>').join("")+'</div>'+
    '<label class="color-custom-label">Custom color<input type="color" id="outstandingColorInput" value="'+(saved||"#0b1220")+'"></label>'+
    '<div class="logo-editor-actions"><button class="btn" id="resetOutstandingColor" type="button">↩ Default</button><button class="primary" id="saveOutstandingColor" type="button">✓ Save Color</button></div>'+
    '</div>');
  let selected=saved||"";
  const preview=document.getElementById("outstandingColorPreview");
  const update=()=>{if(preview)preview.style.background=selected||"linear-gradient(135deg,#0b1220,#153a2d)"};
  document.querySelectorAll(".color-swatch").forEach(b=>b.addEventListener("click",()=>{selected=b.dataset.color;const i=document.getElementById("outstandingColorInput");if(i)i.value=selected;update()}));
  document.getElementById("outstandingColorInput")?.addEventListener("input",e=>{selected=e.target.value;update()});
  document.getElementById("resetOutstandingColor")?.addEventListener("click",()=>{selected="";update();const i=document.getElementById("outstandingColorInput");if(i)i.value="#0b1220"});
  document.getElementById("saveOutstandingColor")?.addEventListener("click",()=>{if(selected)saveSharedPreference("dukaan_khata_outstanding_color",selected);else saveSharedPreference("dukaan_khata_outstanding_color",null);applyOutstandingColor();closeModal();toast("Outstanding color updated")});
  update();
}
function applyOutstandingColor(){
  const card=document.querySelector(".balance-hero");
  if(!card)return;
  const color=localStorage.getItem("dukaan_khata_outstanding_color")||"";
  card.style.background=color||"";
}
function openLogoEditor(){
  const savedText=localStorage.getItem("dukaan_khata_logo_text")||"₹";
  const savedImage=localStorage.getItem("dukaan_khata_logo_image")||"";
  modal('<div class="logo-editor">'+
    '<div class="logo-editor-hero"><div class="logo-editor-preview" id="logoPreview">'+
    (savedImage?'<img src="'+savedImage+'" alt="Logo preview">':'<span>₹</span>')+
    '</div><div><span class="eyebrow">HOME BRAND</span><h2>✨ Custom Logo</h2><p class="muted">Upload your own image or use a unique Rupee logo.</p></div></div>'+
    '<label class="logo-upload"><input type="file" id="logoImageInput" accept="image/png,image/jpeg,image/webp,image/svg+xml"><span>📷 Choose image from device</span><small>PNG • JPG • WEBP • SVG</small></label>'+
    '<div class="logo-editor-or">OR</div>'+
    '<input class="input" id="logoText" maxlength="4" value="'+esc(savedText)+'" placeholder="₹K">'+
    '<div class="logo-presets">'+
    ['₹','₹K','D₹','DK','🛍️'].map(x=>'<button class="btn logo-choice" type="button" data-logo="'+x+'">'+x+'</button>').join("")+
    '</div>'+
    '<div class="logo-editor-actions"><button class="btn" id="removeLogoImage" type="button">↩ Use text logo</button><button class="primary" id="saveLogo" type="button">✓ Save Logo</button></div>'+
    '</div>');
  let selectedImage=savedImage;
  const preview=document.getElementById("logoPreview");
  document.querySelectorAll(".logo-choice").forEach(b=>b.addEventListener("click",()=>{
    document.getElementById("logoText").value=b.dataset.logo;
    selectedImage="";
    if(preview)preview.innerHTML='<span>'+esc(b.dataset.logo)+'</span>';
  }));
  document.getElementById("removeLogoImage")?.addEventListener("click",()=>{
    selectedImage="";
    if(preview)preview.innerHTML='<span>'+esc((document.getElementById("logoText")?.value||"₹"))+'</span>';
    const input=document.getElementById("logoImageInput");if(input)input.value="";
  });
  document.getElementById("logoImageInput")?.addEventListener("change",e=>{
    const file=e.target.files?.[0];if(!file)return;
    if(file.size>2*1024*1024){toast("Choose an image under 2 MB");e.target.value="";return}
    const reader=new FileReader();
    reader.onload=()=>{
      selectedImage=String(reader.result||"");
      if(preview)preview.innerHTML='<img class="logo-crop-preview" src="'+selectedImage+'" alt="Logo preview">';
    };
    reader.readAsDataURL(file);
  });
  document.getElementById("saveLogo")?.addEventListener("click",()=>{
    const v=(document.getElementById("logoText")?.value||"₹").trim().slice(0,4)||"₹";
    if(selectedImage)saveSharedPreference("dukaan_khata_logo_image",selectedImage);
    else saveSharedPreference("dukaan_khata_logo_image",null);
    saveSharedPreference("dukaan_khata_logo_text",v);
    applyHomeLogo();
    closeModal();toast("Home logo updated");
  });
}
function applyHomeLogo(){
  const el=document.getElementById("brandLogo");
  const img=document.getElementById("brandLogoImage");
  const mark=el?.querySelector(".brand-logo-mark");
  const image=localStorage.getItem("dukaan_khata_logo_image")||"";
  const text=localStorage.getItem("dukaan_khata_logo_text")||"₹";
  if(!el)return;
  if(image){
    if(img){img.src=image;img.hidden=false;img.classList.add("brand-logo-image")}
    if(mark)mark.hidden=true;
  }else{
    if(img){img.hidden=true;img.removeAttribute("src")}
    if(mark){mark.hidden=false;mark.textContent=text}
  }
}

function uid(){return typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(16).slice(2)}
function money(n){return"₹"+Number(n||0).toLocaleString("en-IN",{maximumFractionDigits:2})}
function dkRecordDate(value){const stamp=Date.parse(value||"");return Number.isFinite(stamp)&&stamp>0?new Date(stamp).toLocaleString("en-IN",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:true}):"Date not available"}
function esc(s){return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]))}
function balance(id){return state.tx.filter(t=>String(t.customerId)===String(id)).reduce((s,t)=>s+(t.type==="sale"?Number(t.total)||0:-(Number(t.amount)||0)),0)}
function receivedTotal(id){return state.tx.filter(t=>String(t.customerId)===String(id)&&t.type==="payment"&&Number(t.amount)>0).reduce((s,t)=>s+(Number(t.amount)||0),0)}
function sales(){return state.tx.filter(t=>t.type==="sale")}
function payments(){return state.tx.filter(t=>t.type==="payment")}
function toast(msg){const e=document.getElementById("toast");if(!e)return;e.textContent=msg;e.classList.add("show");clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove("show"),2200)}
function dkResetModalPresentation(){
 const m=document.getElementById("modal"),b=document.getElementById("modalBody");
 if(!m)return;
 // Full-screen subscription and family views set inline styles. Always clear those
 // styles before another feature reuses the shared modal shell.
 m.removeAttribute("style");
 m.classList.remove("dk-subscription-fullscreen","dk-family-fullscreen","uvms-logo-modal");
 m.removeAttribute("aria-label");
 m.removeAttribute("aria-modal");
 m.removeAttribute("role");
 if(b)b.removeAttribute("style");
}
function modal(html){
 const m=document.getElementById("modal"),b=document.getElementById("modalBody");
 if(!m||!b)return;
 dkResetModalPresentation();
 b.innerHTML=html;
 m.classList.remove("hidden");
 m.setAttribute("role","dialog");
 m.setAttribute("aria-modal","true");
 try{window.applyLanguage?.()}catch(e){console.warn("Modal language refresh failed:",e)}
 if(!m.dataset.backdropClose){
  m.dataset.backdropClose="1";
  m.addEventListener("click",e=>{if(e.target===m)closeModal()});
 }
}
function closeModal(){
 try{stopQRPaymentWatcher()}catch(e){console.warn("QR watcher cleanup failed:",e)}
 const m=document.getElementById("modal"),b=document.getElementById("modalBody");
 if(!m)return;
 m.classList.add("hidden");
 dkResetModalPresentation();
 if(b)b.replaceChildren();
 document.body.classList.remove("uvms-logo-open");
}
function showPage(id){const page=document.getElementById(id);if(!page){console.warn("Dukaan Khata page target not found:",id);toast("This screen is unavailable. Please return to More and try again.");return}document.body.classList.toggle("dk-language-page-open",id==="languagePage");document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));page.classList.add("active");document.querySelectorAll(".bottom-nav button,.top-menu button").forEach(b=>b.classList.toggle("active",b.dataset.page===id));window.scrollTo({top:0,behavior:"auto"});try{render()}catch(e){console.error("Dukaan Khata render error:",e);toast("Page loaded. Please try again.")}}

/* CSV exports for business records. Text cells are formula-neutralized for spreadsheet safety. */
function dkCsvCell(value){
 if(typeof value==="number"&&Number.isFinite(value))return String(value);
 let s=String(value??"");
 if(/^[\s]*[=+@\-\t\r]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
function dkDownloadCsv(filename,rows){
 if(!Array.isArray(rows)||!rows.length)return toast("No records to export");
 const csv="\\uFEFF"+rows.map(row=>row.map(dkCsvCell).join(",")).join("\\r\\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=filename;a.style.display="none";document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1500);toast("CSV export downloaded");
}
function exportTransactionsCsv(){
 const rows=[["Transaction ID","Date","Type","Customer","Phone","Amount / Sale Total (INR)","Payment Mode","Items"]];
 for(const t of state.tx){
  const c=state.customers.find(x=>String(x.id)===String(t.customerId));
  const items=Array.isArray(t.lines)?t.lines.map(l=>(l.name||"Item")+" x"+(Number(l.qty)||1)).join("; "):"";
  rows.push([t.id||"",t.date?new Date(t.date).toISOString():"",t.type||"",c?.name||"Walk-in / unassigned",c?.phone||"",Number(t.type==="sale"?t.total:t.amount)||0,t.mode||"",items]);
 }
 dkDownloadCsv("dukaan-khata-transactions.csv",rows);
}
function exportCustomerBalancesCsv(){
 const rows=[["Customer ID","Customer Name","Phone","Current Balance (INR)","Sales Count","Payments Count","Last Activity"]];
 for(const c of state.customers){
  const tx=state.tx.filter(t=>String(t.customerId)===String(c.id));
  const dates=tx.map(t=>t.date).filter(Boolean).sort((a,b)=>new Date(b)-new Date(a));
  rows.push([c.id||"",c.name||"",c.phone||"",Number(balance(c.id))||0,tx.filter(t=>t.type==="sale").length,tx.filter(t=>t.type==="payment").length,dates[0]?new Date(dates[0]).toISOString():""]);
 }
 dkDownloadCsv("dukaan-khata-customer-balances.csv",rows);
}

function openSearch(){modal('<h2>Search</h2><input id="globalSearch" placeholder="Customer or phone..." autocomplete="off"><div id="globalResults"></div>');document.getElementById("globalSearch")?.addEventListener("input",globalResults);globalResults();document.getElementById("globalSearch")?.focus()}
function globalResults(){const q=(document.getElementById("globalSearch")?.value||"").toLowerCase();const box=document.getElementById("globalResults");if(!box)return;const a=state.customers.filter(c=>(c.name+" "+c.phone).toLowerCase().includes(q)).slice(0,10);box.innerHTML=a.map(c=>'<div class="customer" onclick="closeModal();customerView(\''+esc(c.id)+'\')"><div><b>'+esc(c.name)+'</b><small>'+esc(c.phone||"")+'</small></div><b>'+money(balance(c.id))+'</b></div>').join("")||'<p class="muted">No customers found.</p>'}


/* Monthly subscription plans. Paid access is granted only after a server-verified gateway payment. */
function dkSubscriptionUsage(){
  const now=new Date(),month=now.getMonth(),year=now.getFullYear();
  const bills=(Array.isArray(state.tx)?state.tx:[]).filter(t=>t.type==="sale"&&(()=>{const d=new Date(t.date||0);return !Number.isNaN(d.getTime())&&d.getMonth()===month&&d.getFullYear()===year})()).length;
  const customers=(Array.isArray(state.customers)?state.customers:[]).length;
  const plan=String(state.settings?.subscriptionPlan||"free");
  if(typeof dkSyncAssistantAccess==="function")dkSyncAssistantAccess();
  const limits=plan==="pro"?{customers:100,bills:1500,price:49,label:"Pro"}:plan==="premium"?{customers:200,bills:2500,price:99,label:"Premium"}:plan==="ultra-premium"?{customers:Infinity,bills:Infinity,price:149,label:"VIP"}:{customers:50,bills:500,price:0,label:"Free"};
  return {customerCount:customers,billCount:bills,plan,customerLimit:limits.customers,billLimit:limits.bills,price:limits.price,label:limits.label};
}
function dkCheckSubscription(kind){
  const u=dkSubscriptionUsage(),limit=kind==="customer"?u.customerLimit:u.billLimit,used=kind==="customer"?u.customerCount:u.billCount;
  if(used<limit)return true;
  toast(kind==="customer"?"Free customer limit reached. Open Subscriptions to view plans.":"Monthly bill limit reached. Open Subscriptions to view plans.");
  openSubscriptionPlans();return false;
}
function dkStartSubscription(planId,billingPeriod="monthly"){
  const plan=String(planId||"");
  billingPeriod=billingPeriod==="yearly"?"yearly":"monthly";
  if(plan==="free"){state.settings=state.settings||{};state.settings.subscriptionPlan="free";saveState();closeModal();dkSyncAssistantAccess();toast("Free plan selected. UVMS Assistant is available on Premium and VIP only.");return;}
  const plans={pro:{name:"Pro",monthly:49},premium:{name:"Premium",monthly:99},"ultra-premium":{name:"VIP",monthly:149}};
  const selected=plans[plan];if(!selected){toast("Please select a valid plan.");return;}
  selected.price=selected.monthly*(billingPeriod==="yearly"?12:1);selected.periodLabel=billingPeriod==="yearly"?"year":"month";
  if(!window.Razorpay){toast("Payment window is unavailable. Refresh and try again.");return;}
  modal('<style>@keyframes dkCosmicMove{0%,100%{transform:translate3d(-3%,0,0) scale(1)}50%{transform:translate3d(3%,2%,0) scale(1.05)}}@keyframes dkStarShine{0%,100%{opacity:.25}50%{opacity:.8}}.dk-paywall{position:relative;isolation:isolate;overflow:hidden;margin:-2px;border-radius:24px;padding:12px;color:#fff!important;background:linear-gradient(145deg,#030712,#07172d 48%,#03050b);height:min(78vh,680px);min-height:420px;max-height:82vh;overflow-y:auto;box-sizing:border-box;display:flex;flex-direction:column;gap:10px}.dk-paywall:before{content:"";position:absolute;z-index:0;inset:-24%;background:radial-gradient(ellipse at 20% 20%,rgba(0,195,255,.38),transparent 43%),radial-gradient(ellipse at 85% 80%,rgba(255,188,50,.32),transparent 42%),conic-gradient(from 40deg,transparent,rgba(30,124,255,.22),transparent,rgba(255,198,75,.18),transparent);filter:blur(20px);animation:dkCosmicMove 14s ease-in-out infinite}.dk-paywall:after{content:"";position:absolute;z-index:0;inset:0;background-image:radial-gradient(circle at 12% 18%,#fff 0 1px,transparent 2px),radial-gradient(circle at 82% 12%,#9feaff 0 1px,transparent 2px),radial-gradient(circle at 72% 73%,#fff 0 1px,transparent 2px),radial-gradient(circle at 30% 88%,#ffe08c 0 1px,transparent 2px);opacity:.45;pointer-events:none}.dk-paywall-watermark{position:absolute;z-index:0;pointer-events:none;left:50%;top:50%;transform:translate(-50%,-50%);width:100%;text-align:center;opacity:.13;color:#bceaff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}.dk-paywall-watermark svg{width:min(48vw,190px);height:auto;filter:drop-shadow(0 0 18px #43c8ff)}.dk-paywall-watermark .wm-uvms{font-size:clamp(40px,12vw,80px);font-weight:1000;letter-spacing:.12em;line-height:.9}.dk-paywall-watermark .wm-hapen{font-size:clamp(16px,5vw,26px);font-weight:950;letter-spacing:.18em;color:#ffd46d}.dk-paywall-watermark .wm-tag{font-size:10px;font-weight:900;letter-spacing:.25em;color:#c9dcff}.dk-paywall>*{position:relative;z-index:2}.dk-paywall .dk-paywall-watermark{position:absolute!important;z-index:0!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%)!important;width:100%!important;height:100%!important;opacity:.11!important;display:flex!important;pointer-events:none!important}.dk-checkout-header{flex:0 0 auto;padding:13px 12px;border:1px solid #6ca9d65c;border-radius:17px;background:linear-gradient(130deg,#0e2949e8,#071225e8);box-shadow:0 12px 28px #0003}#modal .dk-paywall .dk-checkout-header h2{display:block!important;margin:0!important;padding:5px 0!important;font-size:clamp(27px,8vw,34px)!important;line-height:1.2!important;font-weight:1000!important;letter-spacing:.02em!important;color:#f8fcff!important;-webkit-text-fill-color:#f8fcff!important;text-shadow:0 2px 0 #04101e,0 0 12px #39baff,0 3px 14px #000!important;overflow-wrap:anywhere!important;opacity:1!important;visibility:visible!important}.dk-checkout-header .plan-price{display:block;margin-top:6px;color:#ffe27a!important;font-size:clamp(17px,5vw,22px);font-weight:900}.dk-checkout-note{margin:0 4px 2px;font-size:13px;line-height:1.55;color:#f3f7ff!important;text-shadow:0 1px 3px #000;}.dk-checkout-pay{flex:0 0 auto;display:block;width:100%;padding:14px;border-radius:15px;border:1px solid #5dffad;background:linear-gradient(135deg,#17c86b,#08793f);color:#fff;font-size:17px;font-weight:950;box-shadow:0 8px 24px #00b45a42;cursor:pointer}.dk-checkout-cancel{flex:0 0 auto;display:block;width:100%;padding:12px;border-radius:15px;border:1px solid #ff8b91;background:linear-gradient(135deg,#ff6268,#a91e35);color:#fff;font-size:15px;font-weight:900;cursor:pointer}.dk-paywall button:active{transform:scale(.985)}#dkCheckoutMessage{flex:0 0 auto;color:#fff!important;text-shadow:0 1px 4px #000;}@media(prefers-reduced-motion:reduce){.dk-paywall:before{animation:none}}</style><section class="dk-paywall"><div class="dk-paywall-watermark" aria-hidden="true"><svg viewBox="0 0 180 180" fill="none"><circle cx="90" cy="90" r="77" stroke="currentColor" stroke-width="4"/><ellipse cx="90" cy="90" rx="35" ry="77" stroke="currentColor" stroke-width="3"/><path d="M15 90H165M25 52H155M25 128H155" stroke="currentColor" stroke-width="3"/><path d="M90 8L101 38L132 25L121 56L151 72L119 83L130 115L99 104L87 136L75 105L44 119L57 87L27 71L59 60L49 29L80 40Z" stroke="#ffd36c" stroke-width="2" opacity=".55"/></svg><div class="wm-uvms">UVMS</div><div class="wm-hapen">HAPEN</div><div class="wm-tag">THE UNIVERSAL BRAND</div></div><div class="dk-checkout-header"><div style="font-size:10px;letter-spacing:.17em;color:#a8ddff;font-weight:900;margin-bottom:7px">SECURE PLAN UPGRADE</div><h2 style="display:block!important;color:#FFFFFF!important;-webkit-text-fill-color:#FFFFFF!important;opacity:1!important;visibility:visible!important;font-size:32px!important;font-weight:1000!important;line-height:1.2!important;text-shadow:0 0 16px #3FC8FF,0 3px 5px #000!important;background:rgba(5,15,31,.78)!important;border-radius:10px!important;padding:6px 10px!important;margin:0!important">'+selected.name+'</h2><span class="plan-price">₹'+selected.price+' / '+selected.periodLabel+'</span></div><p class="dk-checkout-note">'+(billingPeriod==="yearly"?"12 months of access · paid upfront.":"Monthly access · flexible renewal.")+' Pay securely through Razorpay. Your plan activates after payment verification.</p><button type="button" class="dk-checkout-pay" id="dkCheckoutPay">PAY ₹'+selected.price+' · CONTINUE</button><button type="button" class="dk-checkout-cancel" id="dkCheckoutCancel" style="margin-top:0">CANCEL</button><p id="dkCheckoutMessage" style="margin:4px 2px 0;font-size:12px;color:#ffffff;line-height:1.5"></p></section>');
  const checkoutModal=document.getElementById("modal");
  checkoutModal?.classList.add("dk-subscription-fullscreen");
  const checkoutSheet=document.getElementById("modalBody");
  if(checkoutModal){
    checkoutModal.style.cssText="position:fixed!important;inset:0!important;align-items:stretch!important;justify-content:stretch!important;background:#02050b!important;padding:0!important;overflow:hidden!important;";
    const sheet=checkoutModal.querySelector(".sheet");
    if(sheet)sheet.style.cssText="width:100%!important;max-width:none!important;height:100dvh!important;max-height:100dvh!important;margin:0!important;padding:0!important;border-radius:0!important;overflow:hidden!important;background:#030712!important;box-shadow:none!important;";
  }
  if(checkoutSheet)checkoutSheet.style.cssText="height:100dvh!important;max-height:100dvh!important;overflow:hidden!important;padding:0!important;background:#030712!important;";
  const payBtn=document.getElementById("dkCheckoutPay"),msg=document.getElementById("dkCheckoutMessage");
  document.getElementById("dkCheckoutCancel")?.addEventListener("click",closeModal);
  payBtn?.addEventListener("click",async()=>{
    payBtn.disabled=true;payBtn.textContent="Opening secure checkout…";
    try{
      const orderResponse=await fetch("https://dukaan-khata-pudaykumarpudaykumar7-hub.vercel.app/api/create-order",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({amount:selected.price*100,plan_id:plan,billing_period:billingPeriod})});
      const order=await orderResponse.json();if(!orderResponse.ok||!order.order_id)throw new Error(order.error||"Could not create payment order.");
      const checkout=new Razorpay({key:order.key_id,amount:order.amount,currency:order.currency,order_id:order.order_id,name:"UVMS Dukaan Khata",description:selected.name+" "+billingPeriod+" plan",theme:{color:"#d7ad48"},modal:{ondismiss:()=>{payBtn.disabled=false;payBtn.textContent="Pay ₹"+selected.price;}},handler:async response=>{
        if(msg)msg.textContent="Verifying payment…";
        try{
          const verifyResponse=await fetch("https://dukaan-khata-pudaykumarpudaykumar7-hub.vercel.app/api/verify-payment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({razorpay_payment_id:response.razorpay_payment_id,razorpay_order_id:response.razorpay_order_id,razorpay_signature:response.razorpay_signature,plan_id:plan,billing_period:billingPeriod})});
          const verified=await verifyResponse.json();if(!verifyResponse.ok||!verified.verified)throw new Error(verified.error||"Payment verification failed.");
          state.settings=state.settings||{};state.settings.subscriptionPlan=plan;state.settings.subscriptionBillingPeriod=billingPeriod;state.settings.subscriptionActivatedAt=new Date().toISOString();state.settings.subscriptionPaymentId=verified.payment_id;
          saveState();closeModal();dkSyncAssistantAccess();render();toast(selected.name+" plan activated after payment verification ✓");
        }catch(err){if(msg)msg.textContent=err.message||"Verification failed. Contact support with your payment receipt.";toast("Payment verification failed. Do not retry until checking the receipt.");}
      }});
      checkout.on("payment.failed",event=>{if(msg)msg.textContent=event?.error?.description||"Payment failed. Please try again.";payBtn.disabled=false;payBtn.textContent="Pay ₹"+selected.price;toast("Payment failed. Please try again.");});checkout.open();
    }catch(err){if(msg)msg.textContent=err.message||"Checkout could not start.";payBtn.disabled=false;payBtn.textContent="Pay ₹"+selected.price;toast(err.message||"Checkout setup failed.");}
  });
}
async function dkRestorePaidPlan(){
  const paymentId=String(state.settings?.subscriptionPaymentId||"").trim();
  if(!paymentId){toast("No saved Premium purchase found on this device. Contact support with your payment receipt.");return;}
  const button=document.getElementById("dkRestorePaidPlan");
  const status=document.getElementById("dkRestoreStatus");
  if(button){button.disabled=true;button.textContent="Checking previous purchase…";}
  if(status)status.textContent="Verifying your payment securely with Razorpay…";
  try{
    const response=await fetch("https://dukaan-khata-pudaykumarpudaykumar7-hub.vercel.app/api/restore-payment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({payment_id:paymentId})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||!result.verified||!["pro","premium","ultra-premium"].includes(result.plan_id))throw new Error(result.error||"No eligible paid purchase could be verified.");
    state.settings=state.settings||{};
    state.settings.subscriptionPlan=result.plan_id;
    state.settings.subscriptionBillingPeriod=result.billing_period||"monthly";
    state.settings.subscriptionActivatedAt=result.paid_at||state.settings.subscriptionActivatedAt||new Date().toISOString();
    state.settings.subscriptionExpiresAt=result.expires_at;
    state.settings.subscriptionPaymentId=paymentId;
    saveState();closeModal();dkSyncAssistantAccess();render();
    toast((result.plan_id==="premium"?"Premium":result.plan_id==="pro"?"Pro":"VIP")+" restored successfully ✓");
  }catch(error){
    if(status)status.textContent=error.message||"Restore failed. Contact support with your payment receipt.";
    toast(error.message||"Could not restore your paid plan.");
    if(button){button.disabled=false;button.textContent="RESTORE PREVIOUS PURCHASE";}
  }
}
function openSubscriptionPlans(){
  const u=dkSubscriptionUsage();
  const fmt=n=>n===Infinity?"Unlimited":String(n);
  const plans=[
    {id:"free",name:"🆓 FREE",price:0,customers:"50",bills:"500",tag:"🆓 START HERE",tone:"free",desc:"Reliable everyday shop essentials",features:[["✓","Customer profiles and shop details","Keep your regular customer list"],["✓","Bills, payments and due balances","Record sales and collections"],["✓","Transaction history","Review past entries"],["✓","Basic monthly bill and customer counts","Know your usage"],["✓","Search customers and bills","Find saved records"],["×","Low-stock and reorder alerts","Pro and above"],["×","Expense and profit tracking","Premium and VIP"],["×","Smart collection planning","VIP"]]},
    {id:"pro",name:"🔷 PRO",price:49,customers:"100",bills:"1,500",tag:"🔷 DAILY BUSINESS BOOST",tone:"pro",desc:"More speed and control for a growing shop",features:[["✓","Everything in Free","All essential khata tools"],["✓","100 customers and 1,500 bills/month","Double customer capacity · 3× bill capacity"],["✓","Low-stock and reorder reminders","Know what needs restocking"],["✓","Due-age labels and follow-up list","Spot older unpaid balances"],["✓","Daily sales and collection summary","See today's business at a glance"],["✓","Quick-add items and repeat bill templates","Reduce repeated typing"],["✓","Extra workspace colour themes","Personalise the app"],["×","Expense ledger and profit breakdown","Premium and VIP"],["×","Smart cash-flow and collection planner","VIP"]]},
    {id:"premium",name:"⭐ PREMIUM",price:99,customers:"200",bills:"2,500",tag:"⭐ BUSINESS CONTROL",tone:"premium",desc:"Understand profit, expenses and customer trends",features:[["✓","Everything in Pro","All lower-tier features"],["✓","200 customers and 2,500 bills/month","More room for a busy shop"],["✓","Expense ledger with categories","Track rent, stock and other costs"],["✓","Sales, expense and estimated profit view","Understand business performance"],["✓","Top-selling items and customer trends","See what sells and who returns"],["✓","Date-range reports with CSV export","Prepare records for review"],["✓","Overdue balance ageing report","Prioritise follow-ups"],["✓","Premium graphite-and-silver appearance","A refined workspace"],["✓","Shop Copilot workflow assistant","Voice/text requests for dues, sales summaries, customer forms, bills, payments and customer contact; AI-generated free-form control requires a secure server connection"],["×","Predictive business insights and VIP branding","VIP"]]},
    {id:"ultra-premium",name:"👑 VIP",price:149,customers:"Unlimited",bills:"Unlimited",tag:"👑 COMPLETE SHOP INTELLIGENCE",tone:"vip",desc:"The most advanced shop-management tier",features:[["✓","Everything in Premium","All features from Free, Pro and Premium"],["✓","Unlimited customer and bill capacity","Subject to fair-use and technical limits"],["✓","Smart collection priority list","Suggest which due accounts to follow up first"],["✓","Sales and stock trend insights","Highlight changing demand patterns"],["✓","Business health dashboard","Combine sales, expenses, dues and stock signals"],["✓","Custom invoice and shop branding","Make customer-facing bills your own"],["✓","Configurable reminder schedules","Choose follow-up timing and message templates"],["✓","Exclusive black-and-champagne-gold appearance","VIP visual identity"],["✓","Priority feature requests and support queue","Availability depends on support setup"],["✓","Early access to selected new tools","When released"],["✓","Shop Copilot workflow assistant","Ask for sales summaries, customer dues, bills, payments and shop workflows; secure GPT connection required for open-ended AI"]]}
  ];
  const dark=t=>["pro","vip"].includes(t);
  const cards=plans.map(p=>{
    const current=p.id===u.plan;
    const bg=p.tone==="free"?"linear-gradient(155deg,#171c22,#080b0e)":p.tone==="pro"?"linear-gradient(155deg,#002d35,#001318)":p.tone==="premium"?"linear-gradient(155deg,#353b44,#11151b)": "linear-gradient(145deg,#17120a,#030303)";
    const accent=p.tone==="free"?"#aeb8c5":p.tone==="pro"?"#00e4ed":p.tone==="premium"?"#dce3ed":"#f3cf72";
    const ink=dark(p.tone)?"#f5f7fb":"#f5f7fb";
    const border=p.tone==="free"?"#66717f":accent;
    return '<article class="dk-plan-card dk-plan-'+p.tone+'" style="min-width:0;position:relative;overflow:hidden;border:1px solid '+border+';border-radius:18px;background:'+bg+';color:'+ink+';box-shadow:'+(p.tone==="vip"?"0 0 22px #d4a83b35":"0 12px 28px #0007")+';display:flex;flex-direction:column"><div class="dk-plan-head dk-plan-head-'+p.tone+'" style="padding:18px 16px 15px;background:linear-gradient(135deg,'+accent+'22,'+accent+'66);border-bottom:1px solid '+accent+'66;min-height:152px"><div class="dk-plan-badge-row"><span class="dk-plan-badge dk-plan-badge-'+p.tone+'">'+(current?"✓ CURRENT":p.tag)+'</span></div><div style="margin-top:13px;white-space:nowrap"><strong data-plan-monthly-price="'+p.price+'" style="font-size:clamp(30px,4vw,42px);letter-spacing:-1.5px;color:'+accent+'">₹'+p.price+'</strong><span data-plan-period style="font-size:11px;color:#d6dce5"> /month</span></div><h3 style="margin:7px 0 4px;font-size:19px;letter-spacing:1.6px;color:#fff">'+p.name+'</h3><p style="font-size:11px;line-height:1.4;margin:0;color:#d9e0e8">'+p.desc+'</p></div><div style="padding:14px 15px 16px;display:flex;flex-direction:column;flex:1"><div style="display:grid;gap:9px;margin-bottom:13px;font-size:12px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span style="color:#ffffff!important;font-weight:800">Customers</span><b style="color:#ffe08a!important;font-size:16px;font-weight:1000;text-shadow:0 1px 5px #0009">'+p.customers+'</b></div><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span style="color:#ffffff!important;font-weight:800">Bills / month</span><b style="color:#ffe08a!important;font-size:16px;font-weight:1000;text-shadow:0 1px 5px #0009">'+p.bills+'</b></div></div><div style="height:1px;background:'+accent+'55;margin-bottom:13px"></div><div style="display:grid;gap:12px;flex:1">'+p.features.map(f=>'<div style="display:grid;grid-template-columns:17px minmax(0,1fr);gap:8px;align-items:start"><span style="font-size:17px;line-height:17px;font-weight:900;color:'+(f[0]==="×"?"#ff5c68":accent)+'">'+f[0]+'</span><div style="font-size:11px;line-height:1.4;color:#f2f4f7">'+f[1]+(f[2]?'<div style="font-size:10px;color:#aebdcb;margin-top:2px">('+f[2]+')</div>':'')+'</div></div>').join("")+'</div><button type="button" class="dk-plan-cta dk-plan-cta-'+p.tone+'" data-subscribe-plan="'+p.id+'" style="margin-top:18px;width:100%;padding:12px 8px;border-radius:10px;border:1px solid '+accent+';background:'+(current?"#303741":accent)+';color:'+(current?"#fff":"#080b0d")+';font-size:12px;font-weight:900;cursor:pointer">'+(current?"Your Current Plan":p.price===0?"Choose Free":"Subscribe Now →")+'</button><div style="margin-top:12px;padding-top:11px;border-top:1px solid #ffffff1b;font-size:10px;color:#c1cad5;line-height:1.5"><b style="color:'+accent+'">'+(p.tone==="vip"?"Exclusive Black & Gold":p.tone==="premium"?"Black & Platinum Silver":p.tone==="pro"?"Stylish Pro look":"Clean basic look")+'</b><br>Designed for your shop</div></div></article>';
  }).join("");
  modal('<div style="margin:-2px;color:#f5f7fb;background:#080a0d;border-radius:18px;padding:14px;max-height:78vh;overflow:auto"><div style="display:flex;justify-content:center;align-items:center;gap:10px;margin:0 0 17px;color:#e9edf5;font-size:12px;font-weight:800"><button type="button" id="dkBillingMonthly" aria-pressed="true" style="border:0;background:transparent;color:#f3cf72;font-weight:950;padding:8px 4px;cursor:pointer">Monthly</button><button type="button" id="dkBillingToggle" aria-label="Switch billing period" aria-pressed="false" style="width:48px;height:27px;flex:0 0 48px;border:1px solid #8d98a8;border-radius:20px;background:#262d36;display:inline-flex;align-items:center;padding:3px;cursor:pointer"><span id="dkBillingKnob" style="width:19px;height:19px;border-radius:50%;background:linear-gradient(135deg,#fff0ad,#d7a637);box-shadow:0 0 9px #f3cf72aa;transition:transform .2s"></span></button><button type="button" id="dkBillingAnnual" aria-pressed="false" style="border:0;background:transparent;color:#8d98a8;font-weight:800;padding:8px 4px;cursor:pointer">Yearly</button><button type="button" id="dkRestoreToggle" aria-label="Restore previous subscription" title="Restore previous subscription" style="width:26px;height:26px;flex:0 0 26px;border-radius:50%;border:1px solid #d7b64e;background:#1a1c20;color:#f8df86;font-size:14px;font-weight:900;cursor:pointer">↻</button><span id="dkBillingNote" style="font-size:9px;color:#aeb7c4;font-weight:500">(monthly billing)</span><button type="button" id="dkCloseSubscriptions" aria-label="Close subscriptions" style="margin-left:auto;border:1px solid #ffffff44;background:#161a20;color:#fff;border-radius:50%;width:30px;height:30px;font-size:18px;cursor:pointer">×</button></div><div style="text-align:center;margin-bottom:18px"><div style="font-size:10px;letter-spacing:2px;color:#e3c77b;font-weight:900">DUKAAN KHATA MEMBERSHIP</div><h2 style="font-size:25px;margin:6px 0;color:#fff">Choose Your Experience</h2><p style="font-size:12px;color:#aeb8c5;margin:0">Your existing customer and bill records stay accessible when you reach a plan limit.</p></div><div id="dkRestorePanel" hidden style="margin:0 0 12px;padding:10px;border:1px solid #d7b64e;border-radius:12px;background:linear-gradient(135deg,#201b10,#11151a);text-align:center"><div style="font-size:11px;color:#f8df86;font-weight:900;margin-bottom:6px">RESTORE PREVIOUS SUBSCRIPTION</div><button type="button" id="dkRestorePaidPlan" style="display:block;width:100%;padding:10px;border-radius:9px;border:1px solid #d7b64e;background:linear-gradient(135deg,#f8df86,#bd8a25);color:#17120a;font-size:12px;font-weight:950;cursor:pointer">RESTORE MY PAID PLAN</button><p id="dkRestoreStatus" style="font-size:10px;line-height:1.45;color:#c7d3df;margin:7px 0 0;text-align:center">Check your saved payment. Restoration is available only until its paid expiry date.</p></div><div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;align-items:stretch">'+cards+'</div><div style="margin-top:14px;padding:13px;border:1px solid #333b45;border-radius:13px;background:#11151a"><div style="font-size:11px;font-weight:900;color:#e7c979;margin-bottom:7px">YOUR CURRENT USAGE · '+u.label.toUpperCase()+'</div><div style="display:flex;flex-wrap:wrap;gap:10px 20px;font-size:13px;line-height:1.6;color:#ffffff;font-weight:700"><span style="color:#ffffff">Customers: <b style="color:#ffe08a;font-size:14px;font-weight:950">'+u.customerCount+' / '+fmt(u.customerLimit)+'</b></span><span style="color:#ffffff">Bills this month: <b style="color:#ffe08a;font-size:14px;font-weight:950">'+u.billCount+' / '+fmt(u.billLimit)+'</b></span></div></div></div>');
  const root=document.getElementById("modalBody");
  const panel=root?.firstElementChild;
  const modalEl=document.getElementById("modal");
  modalEl?.classList.add("dk-subscription-fullscreen");
  if(modalEl){modalEl.style.position="fixed";modalEl.style.inset="0";modalEl.style.zIndex="999999";modalEl.style.display="flex";modalEl.style.alignItems="stretch";modalEl.style.justifyContent="stretch";modalEl.style.overflow="hidden";modalEl.style.touchAction="pan-y";}
  if(panel){panel.style.maxWidth="none";panel.style.width="100%";panel.style.height="100dvh";panel.style.maxHeight="100dvh";panel.style.minHeight="0";panel.style.margin="0";panel.style.borderRadius="0";panel.style.padding="0";panel.style.overflow="hidden";panel.style.display="flex";panel.style.flexDirection="column";panel.style.boxShadow="none";}
  if(root){root.style.height="0";root.style.minHeight="0";root.style.maxHeight="none";root.style.flex="1 1 auto";root.style.overflowY="auto";root.style.overflowX="hidden";root.style.overscrollBehavior="contain";root.style.webkitOverflowScrolling="touch";root.style.scrollPaddingBottom="calc(120px + env(safe-area-inset-bottom))";root.style.paddingBottom="0";root.style.touchAction="pan-y";}
  if(panel){panel.style.paddingBottom="0";}
  const grid=root?.querySelector("div[style*='grid-template-columns:repeat(4']");
  if(grid){grid.style.gridTemplateColumns="minmax(0,1fr)";grid.style.gap="14px";}
  let annualBilling=false;
  const billingMonthly=document.getElementById("dkBillingMonthly");
  const billingAnnual=document.getElementById("dkBillingAnnual");
  const billingToggle=document.getElementById("dkBillingToggle");
  const billingKnob=document.getElementById("dkBillingKnob");
  const billingNote=document.getElementById("dkBillingNote");
  const setBillingPeriod=annual=>{
    annualBilling=annual;
    billingMonthly?.setAttribute("aria-pressed",String(!annual));
    billingAnnual?.setAttribute("aria-pressed",String(annual));
    if(billingMonthly)billingMonthly.style.color=annual?"#8d98a8":"#f3cf72";
    if(billingMonthly)billingMonthly.style.fontWeight=annual?"800":"950";
    if(billingAnnual)billingAnnual.style.color=annual?"#f3cf72":"#8d98a8";
    if(billingAnnual)billingAnnual.style.fontWeight=annual?"950":"800";
    if(billingKnob)billingKnob.style.transform=annual?"translateX(20px)":"translateX(0)";
    if(billingToggle){billingToggle.style.background=annual?"#4b3a13":"#262d36";billingToggle.style.borderColor=annual?"#f3cf72":"#8d98a8";}
    if(billingNote)billingNote.textContent=annual?"(12 months, billed yearly)":"(monthly billing)";
    root?.querySelectorAll("[data-plan-monthly-price]").forEach(el=>{
      const monthly=Number(el.getAttribute("data-plan-monthly-price")||0);
      el.textContent="₹"+(annual?monthly*12:monthly);
    });
    root?.querySelectorAll("[data-plan-period]").forEach(el=>{el.textContent=annual?"/year":"/month";});
  };
  billingMonthly?.addEventListener("click",()=>setBillingPeriod(false));
  billingAnnual?.addEventListener("click",()=>setBillingPeriod(true));
  billingToggle?.addEventListener("click",()=>setBillingPeriod(!annualBilling));
  document.getElementById("dkCloseSubscriptions")?.addEventListener("click",closeModal);
  document.getElementById("dkRestoreToggle")?.addEventListener("click",()=>{const panel=document.getElementById("dkRestorePanel");if(panel)panel.hidden=!panel.hidden;});
  document.getElementById("dkRestorePaidPlan")?.addEventListener("click",dkRestorePaidPlan);
  document.querySelectorAll("[data-subscribe-plan]").forEach(button=>button.addEventListener("click",()=>dkStartSubscription(button.getAttribute("data-subscribe-plan"),annualBilling?"yearly":"monthly")));
}
function addCustomer(mode=""){if(!dkCheckSubscription("customer"))return;modal('<h2>New Customer</h2><form id="newCustomerForm" autocomplete="on"><input id="cname" name="name" placeholder="Customer name" autocomplete="name" enterkeyhint="next" required><input id="cphone" name="tel" type="tel" inputmode="tel" placeholder="Mobile / WhatsApp number" autocomplete="tel" enterkeyhint="next"><input id="caddress" name="address" type="text" placeholder="Address (optional)" autocomplete="street-address" enterkeyhint="done"><button class="btn primary" id="saveCustomerBtn" type="submit">Save Customer</button></form>');const form=document.getElementById("newCustomerForm");form?.addEventListener("submit",e=>{e.preventDefault();saveCustomer(mode)});const name=document.getElementById("cname"),phone=document.getElementById("cphone"),address=document.getElementById("caddress");name?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();phone?.focus()}});phone?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();address?.focus()}});address?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();saveCustomer(mode)}});setTimeout(()=>name?.focus(),80)}
function saveCustomer(mode=""){const name=(document.getElementById("cname")?.value||"").trim();if(!name)return toast("Enter customer name");const c={id:uid(),name,phone:(document.getElementById("cphone")?.value||"").trim(),address:(document.getElementById("caddress")?.value||"").trim(),created:new Date().toISOString()};state.customers.unshift(c);const saved=saveState();if(!saved){state.customers=state.customers.filter(x=>String(x.id)!==String(c.id));return}closeModal();render();toast("Customer saved on this device");if(typeof window.dkSyncNow==="function")window.dkSyncNow().catch(e=>console.error("Customer cloud sync failed:",e));if(mode==="many")openManyItems(c.id);if(mode==="many-picker")openManyItems()}
function editCustomer(id){const c=state.customers.find(x=>x.id===id);if(!c)return;modal('<h2>Edit Customer</h2><form id="editCustomerForm" autocomplete="on"><input id="editCName" value="'+esc(c.name)+'" placeholder="Customer name" autocomplete="name" enterkeyhint="next" required><input id="editCPhone" value="'+esc(c.phone)+'" type="tel" inputmode="tel" placeholder="Mobile number" autocomplete="tel" enterkeyhint="next"><input id="editCAddress" type="text" value="'+esc(c.address)+'" placeholder="Address" autocomplete="street-address" enterkeyhint="done"><button class="btn primary" id="editCustomerBtn" type="submit">Save Customer</button></form>');const form=document.getElementById("editCustomerForm"),name=document.getElementById("editCName"),phone=document.getElementById("editCPhone"),address=document.getElementById("editCAddress");form?.addEventListener("submit",e=>{e.preventDefault();saveCustomerEdit(id)});name?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();phone?.focus()}});phone?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();address?.focus()}});address?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();saveCustomerEdit(id)}});setTimeout(()=>name?.focus(),80)}
function saveCustomerEdit(id){const c=state.customers.find(x=>x.id===id);if(!c)return;const name=(document.getElementById("editCName")?.value||"").trim();if(!name)return toast("Enter customer name");c.name=name;c.phone=(document.getElementById("editCPhone")?.value||"").trim();c.address=(document.getElementById("editCAddress")?.value||"").trim();saveState();closeModal();render();toast("Customer updated")}
function addCustomerNumber(id){editCustomer(id)}

function openManyItems(customerId){
  if(!state.customers.length)return addCustomer("many-picker");
  if(!customerId){
    const cards=state.customers.map(c=>'<button type="button" class="customer sell-customer-choice" data-customer-id="'+esc(c.id)+'"><span><b>'+esc(c.name)+'</b><small>'+esc(c.phone||"No phone added")+'</small></span><strong>›</strong></button>').join("");
    modal('<h2>＋ New Sell</h2><p class="muted">Select a customer. All your customers are shown below.</p><div id="sellCustomerList">'+cards+'</div><button class="btn primary" id="addSellCustomerBtn">＋ Add New Customer</button>');
    document.querySelectorAll(".sell-customer-choice").forEach(btn=>btn.addEventListener("click",()=>showManyItemsForm(btn.dataset.customerId)));
    document.getElementById("addSellCustomerBtn")?.addEventListener("click",()=>addCustomer("many-picker"));
    return
  }
  showManyItemsForm(customerId)
}
function openSale(customerId){openManyItems(customerId)}
function showManyItemsForm(customerId){
  const c=state.customers.find(x=>x.id===customerId);if(!c)return;
  modal('<div class="khata-entry-head"><div class="khata-entry-kicker">DUKAAN KHATA • NEW BILL</div><h2>🧾 Add items</h2><p>Customer: <b>'+esc(c.name)+'</b></p><button class="btn small khata-change-customer" id="changeSellCustomerBtn">↔ Change customer</button></div><div class="khata-entry-mode"><div><b>Enter items your way</b><small>Type each item or use the microphone</small></div><button class="khata-voice-all" id="voiceAllItemsBtn" type="button">🎙️ Speak items</button></div><div class="khata-voice-hint"><label for="manySpeechLanguage">Speech language</label><select id="manySpeechLanguage" class="khata-speech-language"><option value="auto" selected>Auto (use phone language)</option><option value="te-IN">Telugu</option><option value="en-IN">English</option><option value="hi-IN">Hindi</option><option value="as-IN">Assamese</option><option value="bn-IN">Bengali</option><option value="brx-IN">Bodo</option><option value="doi-IN">Dogri</option><option value="gu-IN">Gujarati</option><option value="kn-IN">Kannada</option><option value="ks-IN">Kashmiri</option><option value="kok-IN">Konkani</option><option value="mai-IN">Maithili</option><option value="ml-IN">Malayalam</option><option value="mni-IN">Manipuri</option><option value="mr-IN">Marathi</option><option value="ne-IN">Nepali</option><option value="or-IN">Odia</option><option value="pa-IN">Punjabi</option><option value="sa-IN">Sanskrit</option><option value="sat-IN">Santali</option><option value="sd-IN">Sindhi</option><option value="ta-IN">Tamil</option><option value="ur-IN">Urdu</option></select><small>Auto uses your phone language. Speech support varies by browser; verify item names and amounts.</small></div><div id="manyRows" class="khata-items-list"></div><button class="khata-add-row" id="addManyRowBtn" type="button">＋ Add another item manually</button><div class="khata-total-card"><span>Grand total</span><strong id="manyTotal">₹0.00</strong></div><button class="btn primary khata-save-bill" id="saveManyBtn">✓ Save bill to Khata</button><p class="khata-verify-note">Please check the item names and prices before saving.</p>');
  document.getElementById("changeSellCustomerBtn")?.addEventListener("click",()=>openManyItems());
  document.getElementById("addManyRowBtn")?.addEventListener("click",addManyRow);
  document.getElementById("voiceAllItemsBtn")?.addEventListener("click",speakAllManyItems);
  document.getElementById("saveManyBtn")?.addEventListener("click",()=>saveManyItems(customerId));
  addManyRow()
}
function addManyRow(name="",price=""){
  name=typeof name==="string"?name:"";price=typeof price==="string"||typeof price==="number"?price:"";
 const box=document.getElementById("manyRows");if(!box)return;
 const row=document.createElement("div");row.className="khata-item-row many-row";
 row.innerHTML='<div class="khata-item-number"></div><div class="khata-item-fields"><label>Item name<input class="many-name" placeholder="Item name" autocomplete="off" enterkeyhint="next"></label><label>Amount (₹)<input class="many-price" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" enterkeyhint="next"></label></div><button class="khata-row-mic many-mic" type="button" title="Speak this item">🎙️</button><button class="khata-row-remove many-remove" type="button" aria-label="Remove item">×</button>';
 box.appendChild(row);row.querySelector(".many-name").value=name;row.querySelector(".many-price").value=price;
 row.querySelector(".many-price")?.addEventListener("input",recalcManyItems);
  row.querySelector(".many-name")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();row.querySelector(".many-price")?.focus()}});
  row.querySelector(".many-price")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();const nextRow=addManyRow();nextRow?.querySelector(".many-name")?.focus()}});
 row.querySelector(".many-mic")?.addEventListener("click",()=>speakManyItem(row));
 row.querySelector(".many-remove")?.addEventListener("click",()=>{row.remove();renumberManyRows();recalcManyItems()});
 renumberManyRows();recalcManyItems();return row
}
function renumberManyRows(){document.querySelectorAll("#manyRows .many-row").forEach((r,i)=>{const n=r.querySelector(".khata-item-number");if(n)n.textContent=String(i+1).padStart(2,"0")})}
function speechLang(){const picker=document.getElementById("manySpeechLanguage");if(picker&&picker.value&&picker.value!=="auto")return picker.value;const device=(navigator.language||"").toLowerCase();if(device.startsWith("te"))return "te-IN";if(device.startsWith("en"))return "en-IN";if(device.startsWith("hi"))return "hi-IN";return "te-IN"}
function spokenNumber(s){
  const tel={"సున్నా":0,"ఒకటి":1,"ఒక":1,"ఒక్కటి":1,"రెండు":2,"మూడు":3,"నాలుగు":4,"ఐదు":5,"ఆరు":6,"ఏడు":7,"ఎనిమిది":8,"తొమ్మిది":9,"పది":10,"పదకొండు":11,"పన్నెండు":12,"పదమూడు":13,"పద్నాలుగు":14,"పదిహేను":15,"పదహారు":16,"పదిహేడు":17,"పద్దెనిమిది":18,"పంతొమ్మిది":19,"ఇరవై":20,"ముప్పై":30,"నలభై":40,"యాభై":50,"అరవై":60,"డెబ్బై":70,"ఎనభై":80,"తొంభై":90,"వంద":100,"నూరు":100};
  const en={"zero":0,"one":1,"a":1,"single":1,"two":2,"three":3,"four":4,"five":5,"six":6,"seven":7,"eight":8,"nine":9,"ten":10,"eleven":11,"twelve":12,"thirteen":13,"fourteen":14,"fifteen":15,"sixteen":16,"seventeen":17,"eighteen":18,"nineteen":19,"twenty":20,"thirty":30,"forty":40,"fifty":50,"sixty":60,"seventy":70,"eighty":80,"ninety":90,"hundred":100};
  const clean=String(s||"").trim().toLowerCase().replace(/[₹,]/g," ").replace(/(?:rupees?|rs\.?|రూపాయలు|రూపాయి|రూపాయ)/gi," ").trim();
  if(/^\d+(?:\.\d{1,2})?$/.test(clean))return Number(clean);
  const words=clean.split(/\s+/);let total=0,found=false;
  for(const w of words){if(/^\d+(?:\.\d{1,2})?$/.test(w)){total+=Number(w);found=true;continue}if(tel[w]!==undefined){total+=tel[w];found=true;continue}if(en[w]!==undefined){total+=en[w];found=true;continue}return null}
  return found?total:null;
}
function parseSpokenItems(transcript){
  const normalized=String(transcript||"").replace(/[।;\n]+/g,",").replace(/\s+(?:and|then|తర్వాత|మరియు)\s+/gi,",").trim();
  const parsed=[];
  const addChunk=chunk=>{
    chunk=chunk.replace(/(?:rupees?|rs\.?|₹|రూపాయలు|రూపాయి|రూపాయ)/gi," ").trim();
    const m=chunk.match(/^(.*?)\s+([\d]+(?:\.\d{1,2})?|[\u0C00-\u0C7F]+(?:\s+[\u0C00-\u0C7F]+)*|(?:zero|one|a|single|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(?:\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred))*)$/iu);
    if(!m)return false;
    const name=m[1].trim(),price=spokenNumber(m[2]);
    if(!name||price===null||!Number.isFinite(price)||price<=0)return false;
    parsed.push({name,price});return true;
  };
  const chunks=normalized.split(/[,]+/).map(x=>x.trim()).filter(Boolean);
  for(const chunk of chunks)if(!addChunk(chunk)) {
    // Fallback for natural speech without commas: detect price words/numbers as they are spoken.
    const tokens=chunk.split(/\s+/);let nameTokens=[];
    for(let i=0;i<tokens.length;){
      if(/^\d+(?:\.\d{1,2})?$/.test(tokens[i])){
        const name=nameTokens.join(" ").trim(),price=spokenNumber(tokens[i]);
        if(name&&price>0)parsed.push({name,price});
        nameTokens=[];i++;continue;
      }
      let matched=null,used=0;
      for(let len=Math.min(3,tokens.length-i);len>=1;len--){
        const phrase=tokens.slice(i,i+len).join(" "),n=spokenNumber(phrase);
        if(n!==null&&n>0){matched={n,len};break}
      }
      if(matched&&nameTokens.length){parsed.push({name:nameTokens.join(" ").trim(),price:matched.n});nameTokens=[];i+=matched.len}
      else{nameTokens.push(tokens[i]);i++}
    }
  }
  return parsed;
}
function startKhataSpeech(onTranscript,button){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){toast("Voice input is not supported here. Open this app in Chrome or type the item.");return}
  // Tapping again stops recognition immediately.
  if(button?.__khataRecognition){try{button.__khataRecognition.stop();button.textContent="⏹ Stopping…";button.title="Finishing speech recognition…"}catch(e){}return}
  if(button){button.dataset.oldText=button.dataset.oldText||button.textContent;button.classList.add("is-listening");button.textContent="⏹ Stop";button.title="Tap to stop listening";button.setAttribute("aria-live","polite")}
  const rec=new SR();rec.lang=speechLang();rec.interimResults=true;rec.continuous=false;rec.maxAlternatives=3;
  let finalText="",lastText="",deliveredFinal=false;
  if(button){button.__khataRecognition=rec;}
  rec.onstart=()=>{if(button){button.textContent="⏹ Stop";button.title="Tap to stop and finish speech recognition";}};
  rec.onresult=e=>{
    let interim="";
    for(let i=e.resultIndex;i<e.results.length;i++){
      const result=e.results[i];let best=result[0];
      for(let j=1;j<result.length;j++)if((result[j].confidence||0)>(best.confidence||0))best=result[j];
      const spoken=String(best?.transcript||"").trim();
      if(result.isFinal){if(spoken)finalText=(finalText+" "+spoken).trim()}
      else if(spoken)interim=spoken;
    }
    lastText=(finalText+" "+interim).trim();
    // Push partial words to the input immediately; don't wait for the browser's end-of-speech event.
    if(interim)onTranscript(interim,false);
    if(button)button.title=lastText||"Listening…";
    if(finalText&&!deliveredFinal){deliveredFinal=true;onTranscript(finalText,true)}
  };
  rec.onerror=e=>{
    rec._errorShown=true;
    toast(e.error==="not-allowed"?"Allow microphone access for this website, then try again.":e.error==="no-speech"?"No speech detected. Tap the mic and speak closer to the phone.":"Speech recognition had trouble. You can type the item and amount instead.")
  };
  rec.onend=()=>{
    const text=(finalText||lastText).trim();
    if(text&&!deliveredFinal)onTranscript(text,true);
    else if(!text&&!rec._errorShown)toast("No words captured. Tap the microphone and speak again, or type freely.");
    if(button){if(button.__khataRecognition===rec)delete button.__khataRecognition;button.classList.remove("is-listening");button.textContent=button.dataset.oldText||"🎙️";button.title="Tap to speak item name and amount";button.removeAttribute("aria-live")}
  };
  try{rec.start()}catch(e){if(button){delete button.__khataRecognition;button.classList.remove("is-listening");button.textContent=button.dataset.oldText||"🎙️"}toast("Could not start microphone. Check browser microphone permission.")}
}
function speakManyItem(row){
  startKhataSpeech((text,isFinal)=>{
    const name=row.querySelector(".many-name"),price=row.querySelector(".many-price");
    const parsed=parseSpokenItems(text);
    if(parsed.length){name.value=parsed[0].name;price.value=parsed[0].price;if(isFinal){for(const item of parsed.slice(1))addManyRow(item.name,item.price);toast("Voice entry ready. Check the item and amount.");}recalcManyItems();}
    else{name.value=text;if(isFinal){name.focus();toast("Item text captured. Enter or correct the amount, then save.");}}
  },row.querySelector(".many-mic"))
}
function speakAllManyItems(){
  const btn=document.getElementById("voiceAllItemsBtn");
  startKhataSpeech((text,isFinal)=>{
    const parsed=parseSpokenItems(text),rows=[...document.querySelectorAll("#manyRows .many-row")];
    if(!parsed.length){if(rows[0])rows[0].querySelector(".many-name").value=text;if(isFinal)toast("Speech captured. Correct the price if needed, then save.");return}
    let idx=0;
    for(const item of (isFinal?parsed:parsed.slice(0,1))){if(idx<rows.length){rows[idx].querySelector(".many-name").value=item.name;rows[idx].querySelector(".many-price").value=item.price;idx++}else if(isFinal)addManyRow(item.name,item.price)}
    renumberManyRows();recalcManyItems();if(isFinal)toast(parsed.length+" item(s) captured. Check before saving.");
  },btn)
}
function recalcManyItems(){let total=0;document.querySelectorAll("#manyRows .many-row").forEach(r=>total+=Math.max(0,Number(r.querySelector(".many-price")?.value)||0));const e=document.getElementById("manyTotal");if(e)e.textContent=money(total)}
function saveManyItems(customerId){if(!dkCheckSubscription("bill"))return;const lines=[];document.querySelectorAll("#manyRows .many-row").forEach(r=>{const name=(r.querySelector(".many-name")?.value||"").trim(),price=Number(r.querySelector(".many-price")?.value)||0;if(name&&price>0)lines.push({name,qty:1,price,total:price})});if(!lines.length)return toast("Add item name and price");const total=lines.reduce((s,x)=>s+x.total,0);if(!dkFamilyPurchaseAllowed(customerId,total))return;state.tx.unshift({id:uid(),type:"sale",customerId,total,paid:0,mode:"credit",lines,date:new Date().toISOString()});saveState();closeModal();render();toast("Items saved to Khata");const billCustomer=state.customers.find(x=>x.id===customerId);window.dkNotify?.("New bill saved",(billCustomer?.name||"Customer")+" • "+money(total))}


function dkFamilyMonthKey(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit"}).format(new Date())}
function dkFamilySpent(customerId){
 const month=dkFamilyMonthKey();
 return (Array.isArray(state.tx)?state.tx:[]).filter(t=>t.type==="sale"&&String(t.customerId??t.customer_id??"")===String(customerId)&&(()=>{const d=new Date(t.date||t.createdAt||t.created||0);return !Number.isNaN(d.getTime())&&new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit"}).format(d)===month})()).reduce((sum,t)=>sum+Math.max(0,Number(t.total)||0),0);
}
function dkFamilyGroupSpend(group){return (Array.isArray(group?.members)?group.members:[]).reduce((sum,m)=>sum+dkFamilySpent(m.customerId),0)}
function dkFamilyPlanLimit(){const plan=String(state.settings?.subscriptionPlan||"free");return plan==="pro"?150:plan==="premium"?250:plan==="ultra-premium"?Infinity:50}
function dkFamilyPurchaseAllowed(customerId,amount){
 if(!customerId)return true;
 const group=(Array.isArray(state.familyAccounts)?state.familyAccounts:[]).find(g=>(Array.isArray(g.members)?g.members:[]).some(m=>String(m.customerId)===String(customerId)));
 if(!group)return true;
 const member=group.members.find(m=>String(m.customerId)===String(customerId));
 if(member?.canPurchase===false){toast("Family Control: this member's purchase permission is disabled. Ask the shop owner.");return false}
 const memberSpent=dkFamilySpent(customerId),familySpent=dkFamilyGroupSpend(group),memberLimit=Math.max(0,Number(member?.individualLimit)||0),familyLimit=Math.max(0,Number(group.monthlyLimit)||0);
 const warnings=[];
 if(memberLimit>0&&memberSpent+amount>memberLimit)warnings.push("This member will exceed their monthly limit of "+money(memberLimit)+".");
 if(familyLimit>0&&familySpent+amount>familyLimit)warnings.push("This family will exceed its monthly limit of "+money(familyLimit)+".");
 if(warnings.length&&!window.confirm("Family Control warning\n"+warnings.join("\n")+"\n\nContinue and record this Khata purchase anyway?"))return false;
 return true;
}
async function openFamilyControl(){
 const sb=window.dkSupabase;
 if(!sb){toast("Owner login is required to manage Family Control.");window.openDukaanLogin?.();return}
 try{const {data:{session}}=await sb.auth.getSession();if(!session?.user){toast("Please sign in as the shop owner first.");window.openDukaanLogin?.();return}}catch(e){toast("Could not verify owner login. Please try again.");return}
 dkRenderFamilyControl();
}
function dkRenderFamilyControl(){
  const groups=Array.isArray(state.familyAccounts)?state.familyAccounts:[];
  const limit=dkFamilyPlanLimit(),month=dkFamilyMonthKey();
  const spentAll=groups.reduce((n,g)=>n+dkFamilyGroupSpend(g),0);
  const cards=groups.map(g=>{
   const spent=dkFamilyGroupSpend(g),cap=Math.max(0,Number(g.monthlyLimit)||0),pct=cap?Math.min(100,spent/cap*100):0;
   const members=(g.members||[]).map(m=>{
    const c=state.customers.find(x=>String(x.id)===String(m.customerId)),memberSpent=dkFamilySpent(m.customerId);
    return `<div class="dk-family-member"><span class="dk-family-avatar">${esc(String(c?.name||m.name||"M").trim().slice(0,1).toUpperCase())}</span><span class="dk-family-member-info"><b>${esc(c?.name||m.name||"Member")}</b><small>${esc(c?.phone||"")}</small><small class="dk-family-permission ${m.canPurchase===false?"off":"on"}">${m.canPurchase===false?"Khata purchases off":"Khata purchases on"}</small></span><strong>${money(memberSpent)}</strong></div>`;
   }).join("");
   return `<article class="dk-family-card"><div class="dk-family-card-top"><div><span class="dk-family-kicker">FAMILY</span><h3>${esc(g.name)}</h3><small>${(g.members||[]).length} members</small></div><div class="dk-family-total"><b>${money(spent)}</b><small>spent this month</small></div></div><div class="dk-family-progress"><span style="width:${pct}%"></span></div><div class="dk-family-progress-label"><span>Monthly limit · ${money(cap)}</span><b>${Math.round(pct)}%</b></div><div class="dk-family-members">${members||'<p class="dk-family-empty">No members added</p>'}</div><div class="dk-family-actions"><button type="button" onclick="dkFamilyEdit('${esc(g.id)}')">✎ Edit</button><button type="button" class="delete" onclick="dkFamilyDelete('${esc(g.id)}')">Delete</button></div></article>`;
  }).join("")||'<div class="dk-family-empty-state"><div class="dk-family-empty-icon">＋</div><h3>Start your first family account</h3><p>Add family members and set a shared monthly spending limit.</p><button type="button" onclick="dkFamilyEdit(\'\')">Create family account</button></div>';
  const m=document.getElementById("modal"),b=document.getElementById("modalBody");if(!m||!b)return;
  m.classList.add("dk-family-fullscreen");
  b.innerHTML=`<div class="dk-family-screen"><header class="dk-family-header"><button class="dk-family-back" type="button" onclick="closeModal();showPage('tools')" aria-label="Back to More">‹</button><div class="dk-family-heading"><span class="dk-family-heading-icon">⌂</span><div><h2>Dukaan Family Card</h2><small>${esc(state.shop?.name||"My shop")}</small></div></div><button class="dk-family-add" id="dkFamilyCreate" type="button"><span>＋</span> New family</button></header><section class="dk-family-overview"><div class="dk-family-overview-main"><span>MONTHLY FAMILY SPEND</span><strong>${money(spentAll)}</strong><small>${esc(month)} · all families</small></div><div class="dk-family-overview-side"><span>ACCOUNTS</span><strong>${groups.length} <small>/ ${limit===Infinity?"∞":limit}</small></strong></div></section><div class="dk-family-list-head"><div><span class="dk-family-section-label">MANAGE</span><h3>Your families</h3></div><span class="dk-family-count">${groups.length} accounts</span></div><section class="dk-family-list">${cards}</section><footer class="dk-family-footer"><span>UVMS</span><span>Family spending · Member permissions</span></footer></div>`;
  document.getElementById("dkFamilyCreate")?.addEventListener("click",()=>dkFamilyEdit(""));
  m.classList.remove("hidden");
 }
function dkFamilyEdit(id){
 const groups=Array.isArray(state.familyAccounts)?state.familyAccounts:[];
 const existing=groups.find(g=>String(g.id)===String(id));
 const limit=dkFamilyPlanLimit();
 if(!existing&&groups.length>=limit){toast("Your plan's family-account limit is reached. Upgrade to add more.");return}
 const current=new Map((existing?.members||[]).map(m=>[String(m.customerId),m]));
 const blocked=new Set(groups.filter(g=>String(g.id)!==String(id)).flatMap(g=>(g.members||[]).map(m=>String(m.customerId))));
 const customers=state.customers.filter(c=>String(c.phone||"").replace(/\D/g,"").slice(-10).length===10&&!blocked.has(String(c.id)));
 const memberRows=customers.map(c=>{
  const m=current.get(String(c.id)),checked=!!m;
  return '<div style="display:grid;grid-template-columns:24px minmax(0,1fr) 100px 22px;gap:7px;align-items:center;padding:10px 0;border-bottom:1px solid #e5e7eb"><input type="checkbox" data-family-member="'+esc(c.id)+'" '+(checked?"checked":"")+' aria-label="Select '+esc(c.name)+'" style="width:20px;height:20px"><span><b>'+esc(c.name)+'</b><small style="display:block;color:#64748b">'+esc(c.phone)+'</small></span><input type="number" min="0" step="1" data-family-limit="'+esc(c.id)+'" value="'+(Number(m?.individualLimit)||0)+'" placeholder="No cap" aria-label="Individual monthly limit for '+esc(c.name)+'" style="width:100%;min-width:0;padding:8px;border:1px solid #d1d5db;border-radius:9px"><label title="Allow Khata purchases" style="display:flex;align-items:center"><input type="checkbox" data-family-purchase="'+esc(c.id)+'" '+(m?.canPurchase===false?"":"checked")+' aria-label="Allow Khata purchases for '+esc(c.name)+'" style="width:20px;height:20px"></label></div>';
 }).join("")||'<p class="muted">Add customers with valid mobile numbers before creating a family account.</p>';
 modal('<div><span class="eyebrow">FAMILY ACCOUNT · '+esc(state.shop.name||"THIS SHOP")+'</span><h2>'+(existing?"Edit":"Create")+' Family Account</h2><label>Family name<input id="dkFamilyName" class="search" maxlength="80" value="'+esc(existing?.name||"")+'" placeholder="Example: Sharma Family"></label><label>Monthly family spending limit (₹)<input id="dkFamilyMonthlyLimit" class="search" type="number" min="1" step="1" value="'+(Number(existing?.monthlyLimit)||"")+'" placeholder="Example: 5000"></label><h3>Choose registered family members</h3><p class="muted">Select customers already registered in this shop. Set an optional individual monthly limit (₹); 0 means no individual limit.</p><div style="max-height:42vh;overflow:auto;padding:0 4px">'+memberRows+'</div><label style="display:flex;gap:9px;align-items:start;margin:14px 0"><input type="checkbox" id="dkFamilyConsent" style="width:20px;height:20px;margin-top:2px"><span>I confirm these customers have agreed to be linked and to share the family spending summary with the selected members.</span></label><button class="btn primary" id="dkFamilySave" style="width:100%">Save family account</button><button class="btn" style="width:100%;margin-top:8px" onclick="dkRenderFamilyControl()">Cancel</button></div>');
 document.getElementById("dkFamilySave")?.addEventListener("click",()=>{
  const name=String(document.getElementById("dkFamilyName")?.value||"").trim(),monthlyLimit=Number(document.getElementById("dkFamilyMonthlyLimit")?.value)||0;
  const consent=!!document.getElementById("dkFamilyConsent")?.checked;
  const selected=[...document.querySelectorAll("[data-family-member]:checked")];
  if(!name){toast("Enter a family account name");return}
  if(!(monthlyLimit>0)){toast("Enter a monthly family spending limit");return}
  if(!selected.length){toast("Select at least one family member");return}
  if(!consent){toast("Please confirm family members' consent before saving");return}
  const members=selected.map(box=>{
   const customer=state.customers.find(c=>String(c.id)===String(box.dataset.familyMember));
   const individualLimit=Number(document.querySelector('[data-family-limit="'+CSS.escape(box.dataset.familyMember)+'"]')?.value)||0;
   return {customerId:String(customer.id),name:String(customer.name||"Customer"),phone:String(customer.phone||""),individualLimit:Math.max(0,individualLimit),canPurchase:!!document.querySelector('[data-family-purchase="'+CSS.escape(box.dataset.familyMember)+'"]')?.checked};
  });
  const next={id:existing?.id||uid(),name,monthlyLimit,members,createdAt:existing?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString(),__dkUpdatedAt:new Date().toISOString()};
  state.familyAccounts=groups.filter(g=>String(g.id)!==String(next.id)).concat(next);
  state.deletedFamilyAccountIds=(state.deletedFamilyAccountIds||[]).filter(x=>String(x)!==String(next.id));
  saveState();toast("Family account saved");dkRenderFamilyControl();
 });
}
function dkFamilyDelete(id){
 const group=(state.familyAccounts||[]).find(g=>String(g.id)===String(id));if(!group)return;
 deleteConfirm("Delete the "+group.name+" family account from this shop? Customer khata records will not be deleted.",()=>{
  state.familyAccounts=state.familyAccounts.filter(g=>String(g.id)!==String(id));
  state.deletedFamilyAccountIds=Array.from(new Set([...(state.deletedFamilyAccountIds||[]).map(String),String(id)]));
  saveState();toast("Family account deleted");dkRenderFamilyControl();
 });
}

function customerView(id){
 const c=state.customers.find(x=>x.id===id);if(!c)return;
 const b=balance(id),tx=state.tx.filter(t=>String(t.customerId)===String(id)).slice().sort((a,b)=>(Date.parse(b.date||b.createdAt||b.created||0)||0)-(Date.parse(a.date||a.createdAt||a.created||0)||0)).slice(0,50),items=[];
 tx.filter(t=>t.type==="sale").forEach(t=>(t.lines||[]).forEach((l,i)=>items.push('<div class="line khata-deletable-item dk-customer-khata-item" data-long-delete data-delete-type="sale-item" data-delete-id="'+esc(t.id)+'" data-delete-index="'+i+'"><span style="display:flex;flex-direction:column;gap:3px;min-width:0">🧾 '+esc(l.name)+' × '+(Number(l.qty)||1)+'<small class="muted">Added: '+esc(dkRecordDate(t.date||t.createdAt||t.created))+'</small></span><b>'+money(l.total)+'</b></div>')));
 const history=tx.map(t=>t.type==="sale"
  ?'<div class="card dk-customer-history-sale" data-long-delete data-delete-type="transaction" data-delete-id="'+esc(t.id)+'"><div class="line"><span>Sale</span><b>'+money(t.total)+'</b></div><small class="muted">'+esc(dkRecordDate(t.date||t.createdAt||t.created))+'</small><small class="dk-history-items">'+esc((t.lines||[]).map(l=>l.name+" × "+l.qty).join(" • "))+'</small></div>'
  :'<div class="line dk-customer-history-payment" data-long-delete data-delete-type="transaction" data-delete-id="'+esc(t.id)+'"><span style="display:flex;flex-direction:column;gap:3px">Payment • '+esc(t.mode||"")+'<small class="muted">'+esc(dkRecordDate(t.date||t.createdAt||t.created))+'</small></span><b>'+money(t.amount)+'</b></div>'
 ).join("")||'<p class="muted">No transactions yet.</p>';
 modal('<div class="dk-customer-detail"><h2>'+esc(c.name)+'</h2><p>'+esc(c.phone||"No phone added")+'</p><div class="'+(b>0?"due":"paid")+' dk-customer-due-line">'+money(b)+' <small>'+(b>0?"due":"clear")+'</small></div><button class="btn primary dk-customer-add-items" onclick="openManyItems(\''+esc(id)+'\')">＋ Add Items to Khata</button><h3>Items in Khata</h3>'+(items.join("")||'<p class="muted">No items yet.</p>')+'<div class="row dk-customer-action-row"><button class="btn" onclick="editCustomer(\''+esc(id)+'\')">✎ Edit / Add Number</button><button class="btn" onclick="openReceive(\''+esc(id)+'\')">⌁ Receive</button></div><div class="row dk-customer-action-row"><button class="btn" onclick="shareCustomer(\''+esc(id)+'\')">💬 WhatsApp</button><button class="btn" onclick="callCustomer(\''+esc(id)+'\')">☎ Call</button></div><h3>History</h3>'+history+'<button class="btn dk-customer-delete" onclick="deleteCustomer(\''+esc(id)+'\')">Delete Customer</button></div>');
}
function deleteConfirm(message,onDelete){
  modal('<div class="delete-confirm"><h2>Delete?</h2><p>'+esc(message)+'</p><div class="delete-confirm-actions"><button class="btn" type="button" id="deleteCancelBtn">Cancel</button><button class="btn danger" type="button" id="deleteConfirmBtn">Delete</button></div></div>');
  document.getElementById("deleteCancelBtn")?.addEventListener("click",closeModal);
  document.getElementById("deleteConfirmBtn")?.addEventListener("click",()=>{closeModal();onDelete?.()});
}
function deleteCustomer(id){const customerId=String(id);const customer=state.customers.find(x=>String(x.id)===customerId);if(!customer)return;deleteConfirm("Delete "+customer.name+" and its khata history?",()=>{const deleted=new Set((Array.isArray(state.deletedCustomerIds)?state.deletedCustomerIds:[]).map(String));deleted.add(customerId);state.deletedCustomerIds=Array.from(deleted);state.customers=state.customers.filter(x=>String(x?.id)!==customerId);const familyBefore=state.familyAccounts||[];const familyAfter=familyBefore.map(g=>({...g,members:(g.members||[]).filter(m=>String(m.customerId)!==customerId)}));const emptiedFamilyIds=familyAfter.filter(g=>!(g.members||[]).length).map(g=>String(g.id));state.familyAccounts=familyAfter.filter(g=>(g.members||[]).length);state.deletedFamilyAccountIds=Array.from(new Set([...(state.deletedFamilyAccountIds||[]).map(String),...emptiedFamilyIds]));state.tx=state.tx.filter(x=>String(x?.customerId??x?.customer_id??"")!==customerId);state.reminders=state.reminders.filter(x=>String(x?.customerId??x?.customer_id??"")!==customerId);saveState();render();toast("Customer and linked bills deleted");if(typeof window.dkSyncNow==="function")window.dkSyncNow().catch(e=>console.error("Customer deletion cloud sync failed:",e))})}

function commissionSummary(){
  const rate=Math.max(0,Math.min(100,Number(state.settings.commissionRate??10)||0));
  const grossSales=sales().reduce((sum,t)=>sum+Math.max(0,Number(t.total)||0),0);
  const generated=grossSales*rate/100;
  return {rate,grossSales,generated,platform:generated*.8,owner:generated*.1,customer:generated*.1};
}
function openCommissionDashboard(){
  const x=commissionSummary();
  modal('<div class="dk-commission-view"><span class="eyebrow">DUKAAN KHATA • COMMISSION</span><h2>📊 Commission & Rewards</h2><p class="muted">The shop keeps 100% of its recorded sale amount. This preview calculates a separate commission from sales and allocates that commission 80% to the platform, 10% to the shop owner and 10% to the customer.</p><div style="padding:14px;border:1px solid var(--line);border-radius:16px;margin:14px 0"><label for="dkCommissionRate">Commission rate on recorded sales (%)</label><input id="dkCommissionRate" type="number" min="0" max="100" step="0.1" value="'+x.rate+'" style="width:100%;box-sizing:border-box;margin-top:6px"><small class="muted">Default is 10%. Change this only to the rate agreed with the shop owner.</small><button class="btn primary" id="dkSaveCommissionRate" style="width:100%;margin-top:10px">Save commission rate</button></div><div class="dk-commission-stat"><span>Recorded sales total</span><b>'+money(x.grossSales)+'</b></div><div class="dk-commission-stat"><span>Calculated commission ('+x.rate+'%)</span><b>'+money(x.generated)+'</b></div><div class="dk-commission-split"><div><span>Platform · 80%</span><b>'+money(x.platform)+'</b></div><div><span>Shop owner · 10%</span><b>'+money(x.owner)+'</b></div><div><span>Customer reward · 10%</span><b>'+money(x.customer)+'</b></div></div><p style="font-size:12px;line-height:1.5;color:var(--muted);margin-top:14px"><b>Important:</b> These are calculated amounts only. This screen does not charge a shop, move money, issue customer rewards, or transfer funds to a bank account. It uses sales saved on this device only. Real nationwide settlements require a secure shared database, verified shop onboarding, and approval from a marketplace payment provider.</p><button class="btn" onclick="closeModal()" style="width:100%">Close</button></div>');
  document.getElementById("dkSaveCommissionRate")?.addEventListener("click",()=>{
    const field=document.getElementById("dkCommissionRate"),rate=Number(field?.value);
    if(!Number.isFinite(rate)||rate<0||rate>100){toast("Enter a commission rate from 0 to 100");return}
    state.settings={...(state.settings||{}),commissionRate:rate};
    saveState();openCommissionDashboard();toast("Commission rate saved");
  });
}
function stopQRPaymentWatcher(){if(window.__dukaanQRPoll){clearInterval(window.__dukaanQRPoll);window.__dukaanQRPoll=null}}
function createTrackedQR(customerId){
  window.__activePaymentQRBox="qrBox";
  const box=document.getElementById("qrBox"),cap=document.getElementById("qrCaption"),status=document.getElementById("qrPaymentStatus");
  const amount=Number(document.getElementById("qrAmount")?.value)||0;
  const upi=(state.shop.upi||"").trim();
  stopQRPaymentWatcher();
  if(!upi){if(box)box.innerHTML='<div class="qr-empty">📱 UPI QR<br><br>Add your UPI ID in Shop Profile first.</div>';if(cap)cap.textContent="Add UPI ID to generate QR";if(status)status.innerHTML='<div class="qr-empty">Open More → Shop Profile and save your UPI ID.</div>';return}
  const link="upi://pay?pa="+encodeURIComponent(upi)+"&pn="+encodeURIComponent(state.shop.name||"Dukaan Khata")+"&cu=INR"+(amount>0?"&am="+amount.toFixed(2):"");
  if(box){box.innerHTML="";if(window.QRCode)new QRCode(box,{text:link,width:220,height:220});else box.innerHTML='<div class="qr-empty">QR library is loading. Please reopen Dukaan Pay.</div>';}
  if(cap)cap.textContent=amount>0?"Pay "+money(amount)+" • UPI QR":"UPI: "+upi;
  if(status)status.innerHTML="";
}
function createCashfreeQR(customerId){createTrackedQR(customerId)}
function openReceive(customerId=""){
  const opts=state.customers.map(c=>'<option value="'+esc(c.id)+'" '+(c.id===customerId?"selected":"")+'>'+esc(c.name)+'</option>').join("");
  modal('<div class="dukaan-pay-shell"><div class="dukaan-pay-head"><div class="dukaan-pay-icon">₹</div><div><h2>UPI Payment</h2></div></div><div class="receive-tabs"><button class="active" id="qrTab">UPI QR</button><button id="recordTab">Record</button></div><div id="receiveQR"><label for="qrCustomer" class="receive-customer-label">Select customer for QR</label><select id="qrCustomer"><option value="">General QR / No customer</option>'+opts+'</select><input id="qrAmount" type="number" min="1" inputmode="decimal" placeholder="Amount to collect (required for QR)"><div class="smart-receive-quick"><span class="smart-receive-label">Quick amount</span><div class="smart-receive-chips"><button type="button" data-smart-target="qrAmount" data-smart-amount="100">₹100</button><button type="button" data-smart-target="qrAmount" data-smart-amount="500">₹500</button><button type="button" data-smart-target="qrAmount" data-smart-amount="1000">₹1,000</button><button type="button" id="qrDueAmount" class="smart-receive-due">Full customer due ↗</button></div></div><div class="qr-card"><div id="qrBox"></div><b id="qrCaption">'+esc(state.shop.upi||"Add UPI ID in Shop Profile") + '</b></div><div id="qrPaymentStatus"></div><div class="row"><button class="btn primary" id="sharePayBtn">↗ Share QR</button><button class="btn" id="copyPayBtn">Copy UPI link</button></div></div><div id="receiveRecord" class="hidden"><select id="payCustomer"><option value="">Walk-in / Other</option>'+opts+'</select><input id="payAmount" type="number" min="1" inputmode="decimal" placeholder="Amount received"><div class="smart-receive-quick"><span class="smart-receive-label">Quick amount</span><div class="smart-receive-chips"><button type="button" data-smart-target="payAmount" data-smart-amount="100">₹100</button><button type="button" data-smart-target="payAmount" data-smart-amount="500">₹500</button><button type="button" data-smart-target="payAmount" data-smart-amount="1000">₹1,000</button><button type="button" id="recordDueAmount" class="smart-receive-due">Fill customer due ↗</button></div></div><select id="payMode"><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank</option><option value="card">Card</option></select><button class="btn primary" id="savePaymentBtn">Save Payment</button></div></div>');
  const qr=document.getElementById("qrTab"),rec=document.getElementById("recordTab"),a=document.getElementById("receiveQR"),b=document.getElementById("receiveRecord");
  const hide=()=>{a?.classList.add("hidden");b?.classList.add("hidden");qr?.classList.remove("active");rec?.classList.remove("active");stopQRPaymentWatcher()};
  qr?.addEventListener("click",()=>{hide();qr.classList.add("active");a?.classList.remove("hidden");createCashfreeQR(customerId)});
  rec?.addEventListener("click",()=>{hide();rec.classList.add("active");b?.classList.remove("hidden")});
  const qrCustomer=document.getElementById("qrCustomer");
  qrCustomer?.addEventListener("change",()=>{const selected=state.customers.find(c=>c.id===qrCustomer.value);const status=document.getElementById("qrPaymentStatus");if(status)status.innerHTML=selected?'<div class="payment-waiting">QR for <b>'+esc(selected.name)+'</b><small>Payments still go directly to your shop UPI ID. Record the payment after you confirm receipt.</small></div>':"";const amount=Number(document.getElementById("qrAmount")?.value)||0;if(amount>0)createCashfreeQR(qrCustomer.value)});
  const amountInput=document.getElementById("qrAmount");
  let qrTypingTimer;
  amountInput?.addEventListener("input",()=>{
    clearTimeout(qrTypingTimer);
    const amount=Number(amountInput.value)||0;
    if(amount<=0){
      stopQRPaymentWatcher();window.__dukaanPaymentShortUrl="";
      const box=document.getElementById("qrBox"),status=document.getElementById("qrPaymentStatus"),cap=document.getElementById("qrCaption");
      if(box)box.innerHTML="<div class=\"qr-empty\">Enter an amount to generate the QR.</div>";
      if(status)status.innerHTML="";
      if(cap)cap.textContent=state.shop.upi||"Payment QR";
      return;
    }
    qrTypingTimer=setTimeout(()=>createCashfreeQR(document.getElementById("qrCustomer")?.value||""),350);
  });
  const applySmartAmount=(fieldId,value)=>{const input=document.getElementById(fieldId);if(!input)return;input.value=String(value);input.dispatchEvent(new Event("input",{bubbles:true}));};
  document.querySelectorAll(".smart-receive-chips [data-smart-target]").forEach(btn=>btn.addEventListener("click",()=>applySmartAmount(btn.dataset.smartTarget,Number(btn.dataset.smartAmount))));
  document.getElementById("qrDueAmount")?.addEventListener("click",()=>{const id=document.getElementById("qrCustomer")?.value;if(!id)return toast("Select a customer to use their outstanding due");const due=balance(id);if(due<=0)return toast("This customer has no outstanding due");applySmartAmount("qrAmount",due);});
  document.getElementById("recordDueAmount")?.addEventListener("click",()=>{const id=document.getElementById("payCustomer")?.value;if(!id)return toast("Select a customer to fill their outstanding due");const due=balance(id);if(due<=0)return toast("This customer has no outstanding due");applySmartAmount("payAmount",due);});
  const payCustomerSelect=document.getElementById("payCustomer");
  payCustomerSelect?.addEventListener("change",()=>{const dueButton=document.getElementById("recordDueAmount");if(dueButton){const due=payCustomerSelect.value?balance(payCustomerSelect.value):0;dueButton.textContent=due>0?"Fill due "+money(due)+" ↗":"Fill customer due ↗";}});
  qrCustomer?.addEventListener("change",()=>{const dueButton=document.getElementById("qrDueAmount");if(dueButton){const due=qrCustomer.value?balance(qrCustomer.value):0;dueButton.textContent=due>0?"Full due "+money(due)+" ↗":"Full customer due ↗";}});
  document.getElementById("sharePayBtn")?.addEventListener("click",()=>shareTrackedQR());
  document.getElementById("copyPayBtn")?.addEventListener("click",()=>copyUPILink());
  document.getElementById("savePaymentBtn")?.addEventListener("click",savePayment);
  setTimeout(()=>createCashfreeQR(document.getElementById("qrCustomer")?.value||customerId),50);
}
function shareTrackedQR(){sharePaymentLink()}
function startGatewayPayment(){return toast("Use the shop UPI QR or record a payment manually.")}
function loadScript(src){return new Promise((resolve,reject)=>{if(document.querySelector('script[src="'+src+'"]'))return resolve();const s=document.createElement("script");s.src=src;s.onload=resolve;s.onerror=reject;document.head.appendChild(s)})}
async function launchPaytm(data,amount,customerId){
  if(!data.mid||!data.orderId||!data.txnToken)return toast("Paytm backend returned an incomplete transaction");
  try{await loadScript("https://securegw.paytm.in/merchantpgpui/checkoutjs/merchants/"+encodeURIComponent(data.mid)+".js")}catch(e){return toast("Paytm checkout could not load")}
  if(!window.Paytm||!Paytm.CheckoutJS)return toast("Paytm checkout is unavailable");
  const config={root:"",flow:"DEFAULT",data:{orderId:data.orderId,token:data.txnToken,tokenType:"TXN_TOKEN",amount:String(amount),userDetail:{mobileNumber:data.customerPhone||""}}};
  try{await Paytm.CheckoutJS.init(config);await Paytm.CheckoutJS.invoke()}catch(e){toast("Paytm checkout could not start")}
}
function recordOnlinePayment(customerId,amount,mode,reference){
  state.tx.unshift({id:uid(),type:"payment",customerId,amount,mode,reference,date:new Date().toISOString()});saveState();closeModal();render()
}
function upiLink(){const id=(state.shop.upi||"").trim();if(!id)return"";const a=Number(document.getElementById("qrAmount")?.value||0);return"upi://pay?pa="+encodeURIComponent(id)+"&pn="+encodeURIComponent(state.shop.name)+"&cu=INR"+(a>0?"&am="+a:"")}
function refreshQR(){const box=document.getElementById("qrBox"),cap=document.getElementById("qrCaption");if(!box)return;box.innerHTML="";const link=upiLink();if(!link){box.innerHTML='<div class="qr-empty">📱 UPI QR<br><br>Add your UPI ID in Shop Profile to show the QR code here.</div>';if(cap)cap.textContent="QR ready after adding UPI ID";return}if(window.QRCode)new QRCode(box,{text:link,width:190,height:190});else box.innerHTML='<div class="qr-empty">📱 UPI QR<br><br>QR library unavailable.<br>Use Copy UPI link.</div>';if(cap)cap.textContent="UPI: "+state.shop.upi}
function copyUPILink(){const x=upiLink();if(!x)return toast("Add UPI ID first");if(navigator.clipboard?.writeText)navigator.clipboard.writeText(x).then(()=>toast("UPI link copied")).catch(()=>toast(x));else toast(x)}
function sharePaymentLink(){const x=upiLink();if(!x)return toast("Add UPI ID first");const text="Pay "+state.shop.name+"\n"+x;if(navigator.share)navigator.share({title:"Payment",text}).catch(()=>{});else window.open("https://wa.me/?text="+encodeURIComponent(text),"_blank")}
function savePayment(){const amount=Number(document.getElementById("payAmount")?.value)||0;if(amount<=0)return toast("Enter a valid amount");const paidCustomerId=document.getElementById("payCustomer")?.value||"";state.tx.unshift({id:uid(),type:"payment",customerId:paidCustomerId,amount,mode:document.getElementById("payMode")?.value||"cash",date:new Date().toISOString()});saveState();closeModal();render();toast("Payment recorded");const paidCustomer=state.customers.find(x=>x.id===paidCustomerId);window.dkNotify?.("Payment recorded",(paidCustomer?.name||"Customer")+" • "+money(amount))}

function dkNormalizePhone(raw){
  let p=String(raw||"").replace(/\D/g,"");
  if(p.startsWith("00"))p=p.slice(2);
  if(p.length===11&&p.startsWith("0"))p=p.slice(1);
  if(p.length===10)p="91"+p;
  return p;
}
function dkOpenExternal(url){
  // This helper is used for WhatsApp links. Navigate directly so mobile browsers do not block a popup.
  // The wa.me URL opens WhatsApp when installed; the owner still reviews and taps Send there.
  try{window.location.assign(url)}catch(e){const link=document.createElement("a");link.href=url;link.rel="noopener noreferrer";link.style.display="none";document.body.appendChild(link);link.click();link.remove();}
}
function shareCustomer(id){
  const c=state.customers.find(x=>String(x.id)===String(id));
  if(!c)return toast("Customer not found");
  const p=dkNormalizePhone(c.phone);
  if(!p)return toast("Add customer phone first");
  const text="Hello "+(c.name||"") +" 👋 Your Dukaan Khata balance is "+money(balance(id))+".";
  dkOpenExternal("https://wa.me/"+p+"?text="+encodeURIComponent(text));
}
function callCustomer(id){
  const c=state.customers.find(x=>String(x.id)===String(id));
  if(!c)return toast("Customer not found");
  const p=String(c.phone||"").replace(/[^\d+]/g,"");
  if(!p)return toast("Add customer phone first");
  window.location.href="tel:"+p;
}
function remindCustomer(id){
  const c=state.customers.find(x=>String(x.id)===String(id));
  if(!c||balance(id)<=0)return toast("No due balance");
  const p=dkNormalizePhone(c.phone);
  if(!p)return toast("Add customer phone first");
  const text="Reminder from "+state.shop.name+": outstanding "+money(balance(id));
  // Record the reminder only after validating a contact number; WhatsApp still requires the owner to tap Send.
  state.reminders.unshift({id:uid(),customerId:id,amount:balance(id),date:new Date().toISOString()});
  saveState();dkOpenExternal("https://wa.me/"+p+"?text="+encodeURIComponent(text));toast("WhatsApp reminder opened. Tap Send in WhatsApp.");
}
function openCustomerHub(){
  document.getElementById("dkCustomerContactFullscreen")?.remove();
  const customers=Array.isArray(state.customers)?state.customers:[];
  const contactCard=c=>'<article class="dk-contact-person" data-contact-id="'+esc(c.id)+'"><div class="dk-contact-avatar" aria-hidden="true">'+esc((c.name||"?").trim().slice(0,1).toUpperCase())+'</div><div class="dk-contact-person-main"><b>'+esc(c.name||"Customer")+'</b><small>'+esc(c.phone||"No phone number")+'</small><span class="dk-contact-due">Outstanding: '+money(balance(c.id))+'</span></div><div class="dk-contact-person-actions"><button type="button" data-contact-action="call" aria-label="Phone call to '+esc(c.name)+'"><span aria-hidden="true">☎</span><small>Call</small></button><button type="button" data-contact-action="whatsapp" aria-label="WhatsApp '+esc(c.name)+'"><span class="dk-whatsapp-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path fill="#25D366" d="M12 2a9.8 9.8 0 0 0-8.42 14.82L2.2 21.8l5.12-1.34A9.8 9.8 0 1 0 12 2Z"/><path fill="#fff" d="M17.57 14.53c-.24-.12-1.43-.71-1.65-.79-.22-.08-.38-.12-.54.12-.16.24-.62.79-.76.95-.14.16-.28.18-.52.06-.24-.12-1.01-.37-1.92-1.18-.71-.63-1.19-1.42-1.33-1.66-.14-.24-.01-.37.1-.49.11-.1.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.3-.74-1.78-.2-.47-.4-.4-.54-.41h-.46c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2s.86 2.32.98 2.48c.12.16 1.69 2.58 4.1 3.62.57.25 1.02.4 1.37.51.58.18 1.1.16 1.51.1.46-.07 1.43-.58 1.63-1.14.2-.56.2-1.04.14-1.14-.06-.1-.22-.16-.46-.28Z"/></svg></span><small>WhatsApp</small></button><button type="button" data-contact-action="remind" aria-label="Reminder for '+esc(c.name)+'"><span aria-hidden="true">🔔</span><small>Remind</small></button><button type="button" data-contact-action="open" aria-label="Open '+esc(c.name)+'"><span aria-hidden="true">›</span><small>Details</small></button></div></article>';
  const root=document.createElement("section");root.id="dkCustomerContactFullscreen";root.className="dk-contact-fullscreen";root.setAttribute("role","region");root.setAttribute("aria-label","Customer Contact");
  root.innerHTML='<header class="dk-contact-appbar"><button type="button" class="dk-contact-back" aria-label="Back to More">‹</button><div><span>COMMUNICATION</span><h1>Customer Contact</h1><small>Simple • Friendly • Organized</small></div><b>'+customers.length+'</b></header><label class="dk-contact-search-wrap"><span aria-hidden="true">⌕</span><input id="hubSearch" type="search" placeholder="Search customer name or phone..." autocomplete="off"></label><div class="dk-contact-stats"><span>👥 Total <b>'+customers.length+'</b></span><span>⭐ Regular <b>'+customers.filter(c=>balance(c.id)>0).length+'</b></span><span>✦ New <b>'+customers.filter(c=>!c.phone).length+'</b></span></div><div class="dk-contact-list" id="hubCustomerList">'+(customers.map(contactCard).join("")||'<div class="dk-contact-empty"><b>No customers yet</b><p>Add a customer to start WhatsApp, calls and reminders.</p><button class="btn primary" id="hubAddCustomer" type="button">＋ Add Customer</button></div>')+'</div><div class="dk-contact-bottom-actions"><button class="dk-contact-receive" id="hubReceiveBtn" type="button"><span>▣</span><span>Receive Payment / UPI QR<small>Open payment and QR options</small></span><span>›</span></button></div>';
  document.body.appendChild(root);document.body.classList.add("dk-contact-fullscreen-open");
  const list=document.getElementById("hubCustomerList"),search=document.getElementById("hubSearch");
  const close=()=>{root.remove();document.body.classList.remove("dk-contact-fullscreen-open")};
  root.querySelector(".dk-contact-back")?.addEventListener("click",close);
  const renderList=()=>{const q=(search?.value||"").trim().toLowerCase();const filtered=customers.filter(c=>String(c.name||"").toLowerCase().includes(q)||String(c.phone||"").toLowerCase().includes(q));if(list)list.innerHTML=filtered.map(contactCard).join("")||'<div class="dk-contact-empty">No matching customers found.</div>';};
  search?.addEventListener("input",renderList);
  list?.addEventListener("click",e=>{const button=e.target.closest("[data-contact-action]");if(!button)return;const card=button.closest("[data-contact-id]");const id=card?.dataset.contactId;if(!id)return;switch(button.dataset.contactAction){case"call":callCustomer(id);break;case"whatsapp":shareCustomer(id);break;case"remind":remindCustomer(id);break;case"open":close();customerView(id);break;}});
  document.getElementById("hubAddCustomer")?.addEventListener("click",()=>{close();addCustomer()});
  document.getElementById("hubReceiveBtn")?.addEventListener("click",()=>{close();openReceive()});
}
function openReminderCenter(){const a=state.customers.filter(c=>balance(c.id)>0);const history=state.reminders.slice(0,50).map(r=>{const c=state.customers.find(x=>x.id===r.customerId);return '<div class="activity" data-long-delete data-delete-type="reminder" data-delete-id="'+esc(r.id)+'"><div style="display:flex;justify-content:space-between;gap:10px"><span><b>'+esc(c?.name||"Customer")+'</b><small>'+new Date(r.date).toLocaleString("en-IN")+'</small></span><b>'+money(r.amount)+'</b></div><small class="muted">Reminder • Long press to delete</small></div>'}).join("");modal('<h2>Reminder Center</h2>'+(a.map(c=>'<div class="customer"><div><b>'+esc(c.name)+'</b><small>Due '+money(balance(c.id))+'</small></div><button class="btn small" onclick="remindCustomer(\''+esc(c.id)+'\')">🔔 Remind</button></div>').join("")||'<p class="muted">No outstanding customers.</p>')+'<h3>Reminder History</h3>'+(history||'<p class="muted">No reminders yet.</p>'))}
function openDigitalPass(){
 const s=state.shop&&typeof state.shop==="object"?state.shop:{};
 const name=String(s.name||"").trim()||"My Dukaan",owner=String(s.owner||"").trim()||"Shop Owner",type=String(s.shopType||s.type||"Your Shop").trim(),address=String(s.address||"").trim()||"Address not added",phone=String(s.phone||"").trim(),upi=String(s.upi||"").trim();
 const passText=["DIGITAL APP PASS",name,"Shop Type: "+type,"Owner: "+owner,"Phone: "+(phone||"Not added"),"Address: "+address,"UPI ID: "+(upi||"Not added")].join("\n");
 const row=(ico,label,value)=>'<div class="dsp-row"><i>'+ico+'</i><div><small>'+label+'</small><b>'+esc(value||"Not added")+'</b></div></div>';
 modal('<div class="dsp-page"><div class="dsp-back-row" style="display:flex!important;justify-content:flex-start!important;width:100%!important;margin:0 0 14px!important;position:relative!important;z-index:20!important"><button type="button" class="dsp-back-button" onclick="closeModal()" aria-label="Back to previous screen" style="display:inline-flex!important;align-items:center!important;justify-content:center!important;visibility:visible!important;opacity:1!important;min-width:132px!important;min-height:46px!important;padding:10px 16px!important;border:2px solid #f4c75e!important;border-radius:13px!important;background:linear-gradient(135deg,#176b4d,#174b83)!important;color:#fff!important;font-size:15px!important;font-weight:900!important;cursor:pointer!important;box-shadow:0 3px 14px #0008!important">← BACK TO APP</button></div><header class="dsp-page-header"><span>♛</span><div class="dsp-heading-copy"><h2>Digital App Pass</h2><small>Your Digital Identity • Always With You</small></div></header><section class="dsp-frame"><div class="dsp-frame-title"><b>♛ Digital App Pass</b><em>● ACTIVE</em></div><div class="dsp-card"><div class="dsp-shop"><span>'+(s.profilePic?'<img src="'+esc(s.profilePic)+'" alt="Shop">':'🏪')+'</span><div><b>'+esc(name)+'</b><small>'+esc(type)+'</small></div></div><div class="dsp-qr"><div id="digitalPassQr" role="img" aria-label="QR code containing shop details"></div><small>SCAN SHOP DETAILS</small></div><div class="dsp-brief"><p>⌖ '+esc(address)+'</p>'+(phone?'<p>☎ '+esc(phone)+'</p>':'')+(upi?'<p>▣ '+esc(upi)+'</p>':'')+'</div></div></section><nav class="dsp-tabs" aria-label="Digital Shop Pass sections"><button type="button" class="active" data-dsp="details">Details</button><button type="button" data-dsp="benefits">Benefits</button><button type="button" data-dsp="how">How to Use</button></nav><section class="dsp-panel" data-dsp-panel="details"><h3>Shop Details</h3>'+row("▣","Shop Name",name)+'<div class="dsp-row"><i>▤</i><div style="flex:1;min-width:0"><small>Shop Type</small><b>'+esc(type||"Not added")+'</b></div><button type="button" class="dsp-shop-type-edit" onclick="editDigitalPassShopType()" aria-label="Edit shop type" title="Edit shop type" style="flex:0 0 auto;border:1px solid #c99b43;border-radius:8px;background:#fff8e8;color:#68460b;padding:5px 8px;font-size:12px;font-weight:800;cursor:pointer">✎ Edit</button></div>'+row("♙","Owner Name",owner)+row("☎","Phone Number",phone)+row("⌖","Address",address)+row("◈","UPI ID",upi)+'</section><section class="dsp-panel" data-dsp-panel="benefits" hidden><h3>Benefits</h3><p>✓ Share your shop identity in one pass</p><p>✓ Customers can scan the QR to read your shop details</p><p>✓ Keep your shop contact information together</p></section><section class="dsp-panel" data-dsp-panel="how" hidden><h3>How to Use</h3><p><b>01</b> Show your Digital Shop Pass to a customer.</p><p><b>02</b> Let them scan the QR using their phone camera.</p><p><b>03</b> Share your shop identity and contact details.</p></section><button class="btn primary" id="shareDigitalPassBtn" type="button">↗ Share Profile</button></div>');
 const root=document.querySelector("#modal .dsp-page");

 root?.querySelectorAll("[data-dsp]").forEach(t=>t.addEventListener("click",()=>{root.querySelectorAll("[data-dsp]").forEach(x=>x.classList.toggle("active",x===t));root.querySelectorAll("[data-dsp-panel]").forEach(x=>x.hidden=x.dataset.dspPanel!==t.dataset.dsp)}));
 const box=document.getElementById("digitalPassQr");
 const fallbackQr=()=>{if(!box||!document.body.contains(box))return;box.innerHTML="";const img=document.createElement("img");img.alt="Shop details QR code";img.width=150;img.height=150;img.src="https://api.qrserver.com/v1/create-qr-code/?size=240x240&format=png&data="+encodeURIComponent(passText);img.onerror=()=>{box.innerHTML='<span class="dsp-qr-error">QR unavailable. Connect to the internet and reopen this pass.</span>'};box.appendChild(img);};
 const drawQr=()=>{if(!box||!document.body.contains(box))return false;try{const QR=window.QRCode;if(!QR){fallbackQr();return false;}box.innerHTML="";new QR(box,{text:passText,width:220,height:220,colorDark:"#071a32",colorLight:"#ffffff",correctLevel:QR.CorrectLevel?.H??2});if(!box.querySelector("canvas,img")){fallbackQr();return false;}return true;}catch(err){console.warn("Digital Shop Pass QR generation failed:",err);fallbackQr();return false;}};
 if(!drawQr()){let tries=0;const retry=()=>{if(drawQr()||tries++>=8)return;setTimeout(retry,350)};retry();}
 document.getElementById("shareDigitalPassBtn")?.addEventListener("click",shareShopPass);
}
function editDigitalPassShopType(){
 const current=state.shop&&typeof state.shop==="object"?state.shop:{};
 const existing=String(current.shopType||current.type||"").trim();
 modal('<div class="dk-modal" style="max-width:420px;padding:22px;border-radius:20px;background:linear-gradient(155deg,#10243a,#173d4b);color:#fff;border:1px solid #d6ad57;box-shadow:0 18px 55px #0008"><div style="display:flex;align-items:center;gap:12px;margin-bottom:16px"><span style="width:42px;height:42px;display:grid;place-items:center;border-radius:13px;background:#d6ad5722;color:#f4ce79;font-size:23px">✎</span><div><h2 style="margin:0;color:#fff;font-size:20px">Edit Shop Type</h2><p style="margin:4px 0 0;color:#c6d5df;font-size:13px">Change the category shown on your Digital Shop Pass</p></div></div><label for="digitalPassShopTypeInput" style="display:block;margin:0 0 7px;color:#f4ce79;font-size:13px;font-weight:800">SHOP TYPE</label><input id="digitalPassShopTypeInput" type="text" maxlength="60" value="'+esc(existing)+'" placeholder="e.g. Grocery Store, Clothing Shop" style="width:100%;box-sizing:border-box;padding:13px 14px;border:1px solid #7893a4;border-radius:11px;background:#fff;color:#172638;font-size:16px;outline:none"><div style="display:flex;gap:10px;margin-top:18px"><button type="button" onclick="openDigitalPass()" style="flex:1;padding:12px;border:1px solid #8ca0ae;border-radius:11px;background:transparent;color:#fff;font-weight:800">Cancel</button><button type="button" onclick="saveDigitalPassShopType()" style="flex:1;padding:12px;border:1px solid #f1cf80;border-radius:11px;background:linear-gradient(135deg,#f4d78f,#c99539);color:#263448;font-weight:900">Save Changes</button></div></div>');
 setTimeout(()=>document.getElementById("digitalPassShopTypeInput")?.focus(),0);
}
async function saveDigitalPassShopType(){
 const value=String(document.getElementById("digitalPassShopTypeInput")?.value||"").trim();
 if(!value)return toast("Please enter a shop type");
 const current=state.shop&&typeof state.shop==="object"?state.shop:{};
 state.shop={...current,shopType:value};
 if(!saveState())return;
 closeModal();openDigitalPass();toast("Shop type updated");
 if(typeof window.dkSyncNow==="function"){
  try{await window.dkSyncNow();}
  catch(err){console.warn("Shop type cloud sync failed:",err);toast("Shop type saved on this device; cloud sync will retry when online");}
 }
}
async function shareShopPass(){
 const s=state.shop&&typeof state.shop==="object"?state.shop:{};
 const name=String(s.name||"My Dukaan");
 const details=["Digital Shop Pass",name,"Shop Type: "+(s.shopType||s.type||"Your Shop"),"Owner: "+(s.owner||"Not added"),"Phone: "+(s.phone||"Not added"),"Address: "+(s.address||"Not added"),"UPI ID: "+(s.upi||"Not added")].join("\n");
 const data={title:name+" • Digital Shop Pass",text:details,url:location.href};
 if(navigator.share){try{await navigator.share(data);return;}catch(err){if(err&&err.name==="AbortError")return;console.warn("Native share unavailable; using fallback",err);}}
 try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(details);toast("Shop profile copied. Paste it into WhatsApp or any app.");return;}}catch(err){console.warn("Clipboard fallback unavailable",err);}
 const link=document.createElement("a");link.href="https://wa.me/?text="+encodeURIComponent(details+"\n"+location.href);link.target="_blank";link.rel="noopener";link.style.display="none";document.body.appendChild(link);link.click();link.remove();toast("Opening WhatsApp to share your shop profile");
}
function paintShopHeaderLogo(){const box=document.querySelector(".uvms-logo-button");if(!box)return;box.innerHTML='<span class="uvms-crown">◆</span><strong>UVMS</strong><i></i>';box.setAttribute("aria-label","Open UVMS logo");box.onclick=()=>openUVMSLogo()}
function openShopSettings(){
  const shop=state.shop&&typeof state.shop==="object"?state.shop:{};
  const rows=[
    ["🏪","Shop Name",shop.name||"Not added","gold"],
    ["▤","Shop Type",shop.shopType||shop.type||"General Store","blue"],
    ["👤","Owner Name",shop.owner||"Not added","red"],
    ["☎","Contact Number",shop.phone||"Not added","green"],
    ["₹","UPI ID",shop.upi||"Not added","purple"],
    ["📍","Shop Address",shop.address||"Not added","blue"]
  ];
  const details=rows.filter(r=>r[1]!=="Shop Type"||shop.shopType||shop.type).map(r=>'<div class="dk-profile-info-row dk-profile-'+r[3]+'"><span class="dk-profile-info-icon">'+r[0]+'</span><span class="dk-profile-info-label">'+r[1]+'</span><strong>'+esc(r[2])+'</strong></div>').join("");
  const pic=shop.profilePic?'<img src="'+esc(shop.profilePic)+'" alt="Shop profile picture">':'<span>🏪</span>';
  modal('<div class="dk-modal dk-shop-profile-page"><div class="dk-profile-page-head"><div class="dk-profile-page-title"><span class="dk-profile-page-icon">▣</span><div><h2>Shop Profile</h2><p>Manage your shop details</p></div></div><button type="button" class="dk-profile-edit-button" onclick="openShopProfileEditor()" aria-label="Edit shop profile">✎</button></div><div class="dk-profile-summary-card"><div class="dk-profile-shop-picture">'+pic+'</div><div class="dk-profile-summary-text"><h3>'+esc(shop.name||"My Dukaan")+'</h3><p>'+esc(shop.shopType||shop.type||"Your Shop")+'</p><span class="dk-profile-summary-status">● Shop profile</span></div></div><div class="dk-profile-info-card">'+details+'</div><div class="dk-profile-page-actions"><button type="button" class="dk-shop-profile-save-neon" onclick="openShopProfileEditor()">✎ &nbsp; Edit Shop Profile</button></div></div>');
}
function openShopProfileEditor(){
  const shop=state.shop&&typeof state.shop==="object"?state.shop:{};
  window.__shopProfilePicDraft=shop.profilePic||"";
  modal('<div class="dk-modal dk-shop-profile-neon"><div class="dk-shop-profile-heading"><div class="dk-shop-profile-mark">🏪</div><div><h2>Edit Shop Profile</h2><p>Update your shop details</p></div></div><div class="dk-shop-profile-list">'+
    '<label class="dk-shop-profile-row dk-shop-row-gold"><span class="dk-shop-row-icon">🏪</span><span class="dk-shop-row-content"><b>Shop Name</b><input id="shopName" type="text" autocomplete="organization" placeholder="Enter shop name" value="'+esc(shop.name||"")+'"></span></label>'+
    '<label class="dk-shop-profile-row dk-shop-row-blue"><span class="dk-shop-row-icon">📍</span><span class="dk-shop-row-content"><b>Shop Address</b><input id="shopAddress" type="text" autocomplete="street-address" placeholder="Enter shop address" value="'+esc(shop.address||"")+'"></span></label>'+
    '<label class="dk-shop-profile-row dk-shop-row-green"><span class="dk-shop-row-icon">☎</span><span class="dk-shop-row-content"><b>Contact Number</b><input id="shopPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Enter contact number" value="'+esc(shop.phone||"")+'"></span></label>'+
    '<label class="dk-shop-profile-row dk-shop-row-red"><span class="dk-shop-row-icon">👤</span><span class="dk-shop-row-content"><b>Owner Name</b><input id="shopOwner" type="text" autocomplete="name" placeholder="Enter owner name" value="'+esc(shop.owner||"")+'"></span></label>'+
    '<label class="dk-shop-profile-row dk-shop-row-purple"><span class="dk-shop-row-icon">₹</span><span class="dk-shop-row-content"><b>UPI ID</b><input id="shopUpi" type="text" inputmode="email" autocomplete="off" placeholder="Enter UPI ID" value="'+esc(shop.upi||"")+'"></span></label>'+
    '</div><button type="button" class="dk-shop-profile-save-neon" onclick="saveShopSettings()">▣ &nbsp; Save Profile</button><p class="dk-shop-profile-foot">Your details are saved when you tap Save Profile.</p></div>');
}
function openShopBackgroundTheme(){
  window.__shopProfileDraft={name:document.getElementById("shopName")?.value??state.shop.name??"",owner:document.getElementById("shopOwner")?.value??state.shop.owner??"",phone:document.getElementById("shopPhone")?.value??state.shop.phone??"",upi:document.getElementById("shopUpi")?.value??state.shop.upi??"",address:document.getElementById("shopAddress")?.value??state.shop.address??""};
  window.__returnToShopProfileAfterTheme=true;
  openBackgroundTheme();
}
function returnToShopProfile(){
  window.__returnToShopProfileAfterTheme=false;
  openShopSettings();
}
function shopProfileStep(step){const fields=[{id:"shopName",key:"name",label:"Shop name",hint:"Enter your shop name",placeholder:"e.g. Sri Lakshmi Stores",type:"text",auto:"organization"},{id:"shopOwner",key:"owner",label:"Owner name",hint:"Who runs this shop?",placeholder:"Enter owner name",type:"text",auto:"name"},{id:"shopPhone",key:"phone",label:"Shop phone",hint:"Customer contact number",placeholder:"Enter phone number",type:"tel",auto:"tel"},{id:"shopUpi",key:"upi",label:"UPI ID",hint:"For receiving digital payments",placeholder:"e.g. shop@upi",type:"text",auto:"off"},{id:"shopAddress",key:"address",label:"Shop address",hint:"Where customers can find you",placeholder:"Enter full shop address",type:"textarea",auto:"street-address"}];const d=window.__shopProfileDraft||(window.__shopProfileDraft={name:state.shop.name||"",owner:state.shop.owner||"",phone:state.shop.phone||"",upi:state.shop.upi||"",address:state.shop.address||""});if(step<0||step>=fields.length)return;const old=fields[window.__shopProfileStep];if(old){const el=document.getElementById(old.id);if(el)d[old.key]=el.value}window.__shopProfileStep=step;const f=fields[step],value=d[f.key]||"",input=f.type==="textarea"?'<textarea id="'+f.id+'" placeholder="'+f.placeholder+'" autocomplete="'+f.auto+'">'+esc(value)+'</textarea>':'<input id="'+f.id+'" type="'+f.type+'" value="'+esc(value)+'" placeholder="'+f.placeholder+'" autocomplete="'+f.auto+'" '+(f.type==="tel"?'inputmode="tel"':'')+'>';const hidden=fields.filter(x=>x.id!==f.id).map(x=>'<input type="hidden" id="'+x.id+'" value="'+esc(d[x.key]||"")+'">').join("");modal('<div class="dk-modal dk-shop-theme dk-shop-theme-mint dk-shop-profile-step"><div class="dk-modal-head"><div class="dk-modal-icon">🏪</div><div><span>YOUR BUSINESS</span><h2>Shop Profile</h2><small>One detail at a time</small></div><b>'+(step+1)+' / '+fields.length+'</b></div><div class="dk-shop-progress" aria-label="Step '+(step+1)+' of '+fields.length+'"><span style="width:'+((step+1)/fields.length*100)+'%"></span></div><div class="dk-shop-step-card"><div class="dk-shop-step-kicker">DETAIL '+String(step+1).padStart(2,"0")+' OF 05</div><label for="'+f.id+'">'+f.label+'</label><p>'+f.hint+'</p>'+input+'<div class="dk-shop-step-nav">'+(step>0?'<button type="button" class="dk-shop-back" onclick="shopProfileStep('+(step-1)+')">← Back</button>':'<span class="dk-shop-nav-spacer"></span>')+(step<fields.length-1?'<button type="button" class="dk-shop-next" onclick="shopProfileStep('+(step+1)+')">Next →</button>':'<button type="button" class="dk-shop-next dk-shop-save" onclick="saveShopSettings()">✓ Save Profile</button>')+'</div></div><div class="dk-shop-step-foot">Your existing profile details stay saved until you tap Save Profile.</div>'+hidden+'</div>');const el=document.getElementById(f.id);if(el)el.focus({preventScroll:true})}
function popupShopProfilePic(){const src=window.__shopProfilePicDraft||state.shop.profilePic||"";if(!src)return toast("Choose or load a profile picture first");modal('<div class="dk-profile-photo-popup"><button class="dk-profile-photo-close" onclick="openShopSettings()" aria-label="Close photo">✕</button><img src="'+esc(src)+'" alt="Owner profile photo" referrerpolicy="no-referrer"><p>Owner / Shop Profile Picture</p></div>')}
function previewShopProfilePic(input){const file=input?.files?.[0];if(!file)return;if(!file.type.startsWith("image/")){toast("Please choose an image");return}if(file.size>3*1024*1024){toast("Choose an image smaller than 3 MB");input.value="";return}const reader=new FileReader();reader.onload=()=>{window.__shopProfilePicDraft=String(reader.result||"");const box=document.getElementById("shopProfilePicPreview");if(box)box.innerHTML='<img src="'+window.__shopProfilePicDraft+'" alt="Profile preview">'};reader.readAsDataURL(file)}
async function saveShopSettings(){
  const current=state.shop&&typeof state.shop==="object"?state.shop:{};
  const read=(id,key)=>{const el=document.getElementById(id);return el?el.value.trim():String(current[key]||"")};
  state.shop={...current,name:read("shopName","name")||"My Dukaan",owner:read("shopOwner","owner"),phone:read("shopPhone","phone"),upi:read("shopUpi","upi"),address:read("shopAddress","address"),profilePic:window.__shopProfilePicDraft||current.profilePic||""};
  if(!saveState())return;
  closeModal();render();toast("Shop profile saved on this device");
  if(typeof window.dkSyncNow==="function"){
    try{await window.dkSyncNow();toast("Shop profile saved");}
    catch(e){console.error("Shop profile cloud sync failed:",e);toast("Profile saved here; cloud sync will retry when online");}
  }
}
function openExpenses(){const history=state.expenses.slice(0,50).map(x=>'<div class="activity" data-long-delete data-delete-type="expense" data-delete-id="'+esc(x.id)+'"><div style="display:flex;justify-content:space-between;gap:10px"><span><b>'+esc(x.name)+'</b><small>'+esc(x.mode||"cash")+' • '+new Date(x.date).toLocaleString("en-IN")+'</small></span><b>'+money(x.amount)+'</b></div><small class="muted">Long press to delete</small></div>').join("");modal('<h2>💸 Expenses</h2><p class="muted">Only shop expenses are shown here. Your owner/shop profile details are kept in Shop Profile.</p><input id="exName" placeholder="Expense name"><input id="exAmount" type="number" min="0.01" placeholder="Amount"><select id="exMode"><option>cash</option><option>upi</option><option>bank</option><option>card</option></select><button class="btn primary" onclick="saveExpense()">Save Expense</button><h3>Expense History</h3>'+(history||'<p class="muted">No expenses yet.</p>'))}
function saveExpense(){const n=(document.getElementById("exName")?.value||"").trim(),a=Number(document.getElementById("exAmount")?.value)||0;if(!n||a<=0)return toast("Enter expense details");state.expenses.unshift({id:uid(),name:n,amount:a,mode:document.getElementById("exMode")?.value,date:new Date().toISOString()});saveState();closeModal();render();toast("Expense saved")}
function openReturns(){
  const returns=Array.isArray(state.returns)?state.returns:[];
  const history=returns.slice(0,50).map(x=>{
    const stamp=Date.parse(x.date||"");
    const dateLabel=Number.isFinite(stamp)&&stamp>0?new Date(stamp).toLocaleString("en-IN"):"Date not available";
    return '<div class="activity" data-long-delete data-delete-type="return" data-delete-id="'+esc(x.id)+'"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><span><b>'+esc(x.name||"Return")+'</b><small>'+esc(dateLabel)+'</small></span><b>'+money(x.amount)+'</b></div><small class="muted">Long press a return to delete it</small></div>';
  }).join("");
  modal('<div class="dk-returns-panel"><h2>↩ Returns</h2><label for="retName">Item / customer</label><input id="retName" type="text" autocomplete="off" placeholder="Item / customer"><label for="retAmount">Return amount (₹)</label><input id="retAmount" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="Return amount"><button type="button" class="btn primary" onclick="saveReturn()">Save Return</button><h3>Return History</h3><div class="dk-returns-history">'+(history||'<p class="muted">No returns yet.</p>')+'</div></div>');
}
async function saveReturn(){
  const name=(document.getElementById("retName")?.value||"").trim();
  const amount=Number(document.getElementById("retAmount")?.value)||0;
  if(!name||!Number.isFinite(amount)||amount<=0)return toast("Enter an item/customer and a valid return amount");
  if(!Array.isArray(state.returns))state.returns=[];
  const record={id:uid(),name,amount,date:new Date().toISOString()};
  state.returns.unshift(record);
  if(!saveState()){state.returns=state.returns.filter(x=>String(x.id)!==String(record.id));return;}
  closeModal();render();toast("Return saved on this device");
  if(typeof window.dkSyncNow==="function"){
    try{await window.dkSyncNow();toast("Return saved");}
    catch(e){console.error("Return cloud sync failed:",e);toast("Return saved here; cloud sync will retry when online");}
  }
}
function openBackup(){modal('<h2>Backup & Restore</h2><p>Your data is stored on this device/browser.</p><button class="btn" onclick="exportData()">⇩ Download backup</button><label class="btn" style="display:block;text-align:center;margin-top:8px">⇧ Restore backup<input type="file" accept=".json,application/json" onchange="importData(event)" hidden></label>')}
function exportData(){const backup={format:"dukaan-khata-backup",version:2,exportedAt:new Date().toISOString(),state,passProfile:(()=>{try{return JSON.parse(localStorage.getItem("dukaan_khata_pass_profile")||"null")}catch(e){return null}})()};const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}));a.download="dukaan-khata-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);toast("Backup downloaded")}
function importData(e){const f=e.target.files?.[0];if(!f)return;if(f.size>10*1024*1024){toast("Backup file is too large (10 MB max)");e.target.value="";return}const r=new FileReader();r.onload=()=>{let previousState=null,previousPass=null,hadState=false,hadPass=false;try{const raw=JSON.parse(r.result);if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("Invalid backup structure");const x=raw.format==="dukaan-khata-backup"?raw.state:raw;if(!x||typeof x!=="object"||Array.isArray(x)||!Array.isArray(x.customers)||!Array.isArray(x.tx))throw new Error("Invalid backup structure");for(const k of ["expenses","returns","reminders"])if(x[k]!==undefined&&!Array.isArray(x[k]))throw new Error("Invalid backup section");if(x.shop!==undefined&&(typeof x.shop!=="object"||x.shop===null||Array.isArray(x.shop)))throw new Error("Invalid shop settings");if(x.settings!==undefined&&(typeof x.settings!=="object"||x.settings===null||Array.isArray(x.settings)))throw new Error("Invalid app settings");if(raw.passProfile!==undefined&&raw.passProfile!==null&&(typeof raw.passProfile!=="object"||Array.isArray(raw.passProfile)))throw new Error("Invalid Digital Shop Pass profile");const safe={...defaults(),...x,shop:{...defaults().shop,...(x.shop||{})},settings:{...defaults().settings,...(x.settings||{})},customers:x.customers,tx:x.tx,expenses:Array.isArray(x.expenses)?x.expenses:[],returns:Array.isArray(x.returns)?x.returns:[],reminders:Array.isArray(x.reminders)?x.reminders:[],deletedCustomerIds:Array.isArray(x.deletedCustomerIds)?x.deletedCustomerIds.map(String):[]};previousState=localStorage.getItem(KEY);hadState=previousState!==null;previousPass=localStorage.getItem("dukaan_khata_pass_profile");hadPass=previousPass!==null;localStorage.setItem(KEY,JSON.stringify(safe));if(raw.format==="dukaan-khata-backup"&&raw.passProfile!==undefined){if(raw.passProfile===null){localStorage.removeItem("dukaan_khata_pass_profile");safe.cloudPreferences={...(safe.cloudPreferences||{}),dukaan_khata_pass_profile:null}}else{localStorage.setItem("dukaan_khata_pass_profile",JSON.stringify(raw.passProfile));safe.cloudPreferences={...(safe.cloudPreferences||{}),dukaan_khata_pass_profile:JSON.stringify(raw.passProfile)}}}state=loadState();if(window.dkQueueSync)window.dkQueueSync();closeModal();render();toast("Backup restored successfully")}catch(err){try{if(hadState)localStorage.setItem(KEY,previousState);else localStorage.removeItem(KEY);if(hadPass)localStorage.setItem("dukaan_khata_pass_profile",previousPass);else localStorage.removeItem("dukaan_khata_pass_profile");state=loadState()}catch(rollbackErr){console.error("Backup rollback failed:",rollbackErr)}console.warn("Backup restore rejected:",err);toast("Invalid backup. Your current data was not changed.")}finally{e.target.value=""}};r.onerror=()=>{toast("Could not read backup file");e.target.value=""};r.readAsText(f)}
function openLanguage(){
  modal('<div class="dk-language-showcase dk-language-fullscreen">'+
    '<button type="button" class="dk-language-back" onclick="closeModal()">← Back</button>'+
    '<div class="dk-language-top"><div class="dk-language-brand"><span>PERSONALIZE</span><h2>Language</h2><small>Change app language</small></div><b class="dk-language-pro">✦ INDIA</b></div>'+
    '<div class="dk-language-world"><div class="dk-globe">🌍<i></i><em></em></div><div class="dk-orbit-label dk-orbit-en">🇬🇧 English</div><div class="dk-orbit-label dk-orbit-hi">🇮🇳 हिन्दी</div><div class="dk-orbit-label dk-orbit-te">🇮🇳 తెలుగు</div><div class="dk-orbit-label dk-orbit-kn">🇮🇳 ಕನ್ನಡ</div></div>'+
    '<div class="dk-language-panel"><div class="dk-language-panel-title"><span>🌐</span><div><b>Choose your language</b><small>Select one to personalize Dukaan Khata</small></div></div>'+
    '<div class="dk-language-list">'+
    '<button class="dk-lang-option" onclick="setLanguage(\'English\')"><span class="dk-lang-flag">🇬🇧</span><span><b>English</b><small>Default language</small></span><i>✓</i></button>'+
    '<button class="dk-lang-option" onclick="setLanguage(\'Hindi\')"><span class="dk-lang-flag">🇮🇳</span><span><b>हिन्दी</b><small>हिंदी में उपयोग करें</small></span><i>○</i></button>'+
    '<button class="dk-lang-option" onclick="setLanguage(\'Telugu\')"><span class="dk-lang-flag">🇮🇳</span><span><b>తెలుగు</b><small>తెలుగులో ఉపయోగించండి</small></span><i>○</i></button>'+
    '<button class="dk-lang-option" onclick="setLanguage(\'Kannada\')"><span class="dk-lang-flag">🇮🇳</span><span><b>ಕನ್ನಡ</b><small>ಕನ್ನಡದಲ್ಲಿ ಬಳಸಿ</small></span><i>○</i></button>'+
    '<button class="dk-lang-option" onclick="setLanguage(\'Marathi\')"><span class="dk-lang-flag">🇮🇳</span><span><b>मराठी</b><small>मराठीत वापरा</small></span><i>○</i></button>'+
    '</div></div>'+
    '<div class="dk-language-save">🌐 <span>Your preferred language<br>will be saved automatically</span><b>✓</b></div>'+
    '</div>');
}
function voiceEntry(){const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R)return toast("Voice input is not supported in this browser");const r=new R();r.lang=state.settings.language==="Telugu"?"te-IN":state.settings.language==="Hindi"?"hi-IN":"en-IN";r.onresult=e=>toast("Heard: "+e.results[0][0].transcript);r.start()}
function openAbout(){modal('<h2>✦ Dukaan Khata Infinity</h2><p>Simple digital tools for Indian shops.</p><div class="line"><span>Digital Khata</span><b>✓</b></div><div class="line"><span>Many items with individual prices</span><b>✓</b></div><div class="line"><span>UPI QR Receive</span><b>✓</b></div><div class="line"><span>Customer Connect</span><b>✓</b></div><div class="line"><span>Backup & Restore</span><b>✓</b></div>')}
function toggleTheme(){state.settings.theme=state.settings.theme==="dark"?"light":"dark";try{saveSharedPreference("dukaan_khata_background_theme",state.settings.theme)}catch(e){}saveState();applyAppTheme();render()}
function applyAppTheme(){let mode="light";try{const saved=localStorage.getItem("dukaan_khata_background_theme");mode=(saved==="dark"||saved==="light")?saved:(state?.settings?.theme==="dark"?"dark":"light")}catch(e){mode=state?.settings?.theme==="dark"?"dark":"light"}if(state?.settings)state.settings.theme=mode;document.documentElement.dataset.dkTheme=mode;document.body.classList.toggle("darkmode",mode==="dark");document.body.dataset.dkTheme=mode;document.body.style.colorScheme=mode;}
function clearDemo(){
  if(!confirm("Clear all Dukaan Khata data on this device?"))return;
  // Keep deletion tombstones so cloud restoration cannot bring cleared records back.
  const next={...state,customers:[],tx:[],expenses:[],returns:[],reminders:[],
    deletedCustomerIds:Array.from(new Set([...(state.deletedCustomerIds||[]),...(state.customers||[]).map(x=>String(x.id))])),
    deletedRecordIds:{...(state.deletedRecordIds||{})}};
  for(const key of ["tx","expenses","returns","reminders"]){
    next.deletedRecordIds[key]=Array.from(new Set([...(next.deletedRecordIds[key]||[]),...(state[key]||[]).map(x=>String(x.id))]));
  }
  state=next;saveState();render();toast("Data cleared");
  if(typeof window.dkSyncNow==="function")window.dkSyncNow().catch(e=>console.error("Data clear sync failed:",e));
}

function renderKhata(){
  const box=document.getElementById("khataList");if(!box)return;
  const q=(document.getElementById("khataSearch")?.value||"").toLowerCase();
  // Due = outstanding balance. Paid = ANY customer with at least one recorded payment.
  // A customer can appear in BOTH lists when they have paid something and still owe money.
  const dueCustomers=state.customers.filter(c=>balance(c.id)>0);
  const paidCustomers=state.customers.filter(c=>state.tx.some(t=>String(t.customerId)===String(c.id)&&t.type==="payment"&&Number(t.amount)>0));
  const paidTotal=paidCustomers.reduce((s,c)=>s+receivedTotal(c.id),0);
  const dueTotal=dueCustomers.reduce((s,c)=>s+balance(c.id),0);
  const allBtn=document.querySelector('.khata-filter[onclick*="filterKhata(\'all\'"]');
  const dueBtn=document.querySelector('.khata-filter[onclick*="filterKhata(\'due\'"]');
  const paidBtn=document.querySelector('.khata-filter[onclick*="filterKhata(\'paid\'"]');
  if(allBtn)allBtn.textContent="All ("+state.customers.length+")";
  if(dueBtn)dueBtn.innerHTML="Due ("+dueCustomers.length+") • <span class=\"khata-filter-due\" style=\"color:#dc2626!important;-webkit-text-fill-color:#dc2626!important;font-weight:900\">"+money(dueTotal)+"</span>";
  if(paidBtn)paidBtn.innerHTML="Paid ("+paidCustomers.length+") • <span class=\"khata-filter-paid\" style=\"color:#16a34a!important;-webkit-text-fill-color:#16a34a!important;font-weight:900\">"+money(paidTotal)+"</span>";
  // Sort Khata by latest customer ledger activity: bills OR payments (including edited records).
  const latestKhataActivity=(customerId)=>{
    let latest=0;
    for(const tx of (Array.isArray(state.tx)?state.tx:[])){
      const type=String(tx?.type||"").toLowerCase();
      if(!["sale","bill","payment"].includes(type))continue;
      const ownerId=tx.customerId??tx.customer_id;
      if(String(ownerId)!==String(customerId))continue;
      const raw=tx.updatedAt||tx.date||tx.createdAt||tx.created;
      const stamp=raw?Date.parse(raw):0;
      if(Number.isFinite(stamp)&&stamp>latest)latest=stamp;
    }
    return latest;
  };
  const newestFirst=[...state.customers].sort((a,b)=>{
    const activityDiff=latestKhataActivity(b.id)-latestKhataActivity(a.id);
    if(activityDiff!==0)return activityDiff;
    const at=Date.parse(a.created||a.createdAt||a.addedAt||"")||0;
    const bt=Date.parse(b.created||b.createdAt||b.addedAt||"")||0;
    return bt-at;
  });
  box.innerHTML=newestFirst.filter(c=>{
    const b=balance(c.id),received=receivedTotal(c.id),matches=(c.name+" "+c.phone).toLowerCase().includes(q);
    const show=khataFilter==="all"||(khataFilter==="due"&&b>0)||(khataFilter==="paid"&&received>0);
    return matches&&show;
  }).map(c=>{
    const b=balance(c.id),received=receivedTotal(c.id);
    let right="";
    if(khataFilter==="paid") right='<div class="khata-money-paid" style="color:#16a34a!important;-webkit-text-fill-color:#16a34a!important;font-weight:900;font-size:20px">Paid '+money(received)+'</div>';
    else if(khataFilter==="due") right='<div class="khata-money-due" style="color:#dc2626!important;-webkit-text-fill-color:#dc2626!important;font-weight:900;font-size:20px">Due '+money(b)+'</div>';
    else right=b>0?'<div class="khata-money-due" style="color:#dc2626!important;-webkit-text-fill-color:#dc2626!important;font-weight:900;font-size:20px">Due '+money(b)+'</div>':'<div class="khata-money-paid" style="color:#16a34a!important;-webkit-text-fill-color:#16a34a!important;font-weight:900;font-size:20px">Paid '+money(received)+'</div>';
    return '<div class="customer" data-long-delete data-delete-type="customer" data-delete-id="'+esc(c.id)+'"><div onclick="customerView(\''+esc(c.id)+'\')" style="flex:1;cursor:pointer"><h3>'+esc(c.name)+'</h3><small>'+esc(c.phone||"No phone added")+(received>0?" • Total paid "+money(received):"")+'</small></div><div style="text-align:right">'+right+(!c.phone?'<button class="btn small" onclick="event.stopPropagation();addCustomerNumber(\''+esc(c.id)+'\')">＋ Add Mobile</button>':"")+'</div></div>';
  }).join("")||'<p class="muted">No customers found.</p>';
}
function filterCustomers(status){
  customerStatusFilter=(customerStatusFilter===status)?"all":status;
  renderCustomers();
}
function renderCustomers(){
  const box=document.getElementById("customerList");
  if(!box)return;
  const q=(document.getElementById("customerSearch")?.value||"").trim().toLowerCase();
  const dueCount=state.customers.filter(c=>balance(c.id)>0).length;
  const clearCount=state.customers.length-dueCount;
  const dueBtn=document.getElementById("customerDueFilter");
  const clearBtn=document.getElementById("customerClearFilter");
  if(dueBtn){dueBtn.innerHTML='<b id="customerDueCount">'+dueCount+'</b> with due';dueBtn.classList.toggle("active",customerStatusFilter==="due");dueBtn.setAttribute("aria-pressed",String(customerStatusFilter==="due"))}
  if(clearBtn){clearBtn.innerHTML='<b id="customerPaidCount">'+clearCount+'</b> clear';clearBtn.classList.toggle("active",customerStatusFilter==="clear");clearBtn.setAttribute("aria-pressed",String(customerStatusFilter==="clear"))}
  const lastBillActivity=(customerId)=>{
    let latest=0;
    for(const tx of (Array.isArray(state.tx)?state.tx:[])){
      if(tx?.type!=="sale"||String(tx.customerId)!==String(customerId))continue;
      const raw=tx.date||tx.createdAt||tx.created;
      const stamp=raw?new Date(raw).getTime():0;
      if(Number.isFinite(stamp)&&stamp>latest)latest=stamp;
    }
    return latest;
  };
  const customers=state.customers.filter(c=>{
    const b=balance(c.id),matches=(c.name+" "+c.phone).toLowerCase().includes(q);
    return matches&&(customerStatusFilter==="all"||(customerStatusFilter==="due"&&b>0)||(customerStatusFilter==="clear"&&b<=0));
  }).sort((a,b)=>lastBillActivity(b.id)-lastBillActivity(a.id));
  box.innerHTML=customers.map(c=>
    '<div class="customer" data-long-delete data-delete-type="customer" data-delete-id="'+esc(c.id)+'" data-customer-open="'+esc(c.id)+'">'+
      '<div><h3>'+esc(c.name)+'</h3><small>'+esc(c.phone||"No phone")+'</small></div>'+
      '<b class="'+(balance(c.id)>0?"due":"paid")+'">'+(balance(c.id)>0?"Due ":"Clear ")+money(Math.abs(balance(c.id)))+'</b>'+
    '</div>'
  ).join("") || '<p class="muted">'+(customerStatusFilter==="due"?"No customers with due.":customerStatusFilter==="clear"?"No clear customers found.":"No customers yet.")+'</p>';
  try{window.applyLanguage?.()}catch(e){}
  box.querySelectorAll("[data-customer-open]").forEach(el=>el.addEventListener("click",()=>customerView(el.dataset.customerOpen)));
}
function renderBills(){const box=document.getElementById("billList");if(!box)return;box.innerHTML=sales().slice(0,50).map(t=>{const c=state.customers.find(x=>x.id===t.customerId);return'<div class="bill" data-long-delete data-delete-type="sale" data-delete-id="'+esc(t.id)+'" onclick="billView(\''+esc(t.id)+'\')"><div><h3>'+esc(c?.name||"Walk-in")+'</h3><small>'+esc(dkRecordDate(t.date||t.createdAt||t.created))+'</small></div><b>'+money(t.total)+'</b></div>'}).join("")||'<p class="muted">No bills yet.</p>'}
function billView(id){const t=state.tx.find(x=>x.id===id);if(!t)return;const c=state.customers.find(x=>x.id===t.customerId),when=dkRecordDate(t.date||t.createdAt||t.created);const lines=(t.lines||[]).map(l=>'<div class="line"><span style="display:flex;flex-direction:column;gap:3px">'+esc(l.name)+' × '+(Number(l.qty)||1)+'<small class="muted">Added with this bill: '+esc(when)+'</small></span><b>'+money(l.total)+'</b></div>').join("");modal('<h2>Bill</h2><p><b>'+esc(c?.name||"Walk-in")+'</b><br><small>'+esc(when)+'</small></p>'+lines+'<div class="line"><b>Total</b><b>'+money(t.total)+'</b></div><button class="btn" style="background:#dc2626" onclick="deleteSale(\''+esc(id)+'\')">Delete Bill</button>')}

function deleteSaleItem(id,index){
  const tx=state.tx.find(x=>x.id===id&&x.type==="sale");if(!tx||!Array.isArray(tx.lines)||!tx.lines[index])return;
  const item=tx.lines[index];
  deleteConfirm("Delete item “"+item.name+"” from this bill?",()=>{
    tx.lines.splice(index,1);
    if(!tx.lines.length){
      markRecordDeleted("tx",id);
      state.tx=state.tx.filter(x=>String(x.id)!==String(id));
    }else{
      tx.total=tx.lines.reduce((sum,line)=>sum+(Number(line.total)||((Number(line.price)||0)*(Number(line.qty)||1))),0);
      tx.date=new Date().toISOString();
    }
    saveState();render();
    const customerId=tx.customerId;
    toast("Item deleted");
    if(customerId&&state.customers.some(x=>x.id===customerId))customerView(customerId);
    if(typeof window.dkSyncNow==="function")window.dkSyncNow().catch(e=>console.error("Deleted bill item sync failed:",e));
  });
}

function deleteSale(id){if(!state.tx.some(t=>String(t.id)===String(id)))return;deleteConfirm("Delete this bill?",()=>{markRecordDeleted("tx",id);state.tx=state.tx.filter(t=>String(t.id)!==String(id));saveState();render();toast("Bill deleted");if(typeof window.dkSyncNow==="function")window.dkSyncNow().catch(e=>console.error("Bill deletion cloud sync failed:",e))})}
function deleteTransaction(id){
  const recordId=String(id);
  const t=state.tx.find(x=>String(x?.id)===recordId);if(!t)return;
  const label=t.type==="sale"?"sale/bill":"payment";
  deleteConfirm("Delete this "+label+" transaction?",()=>{
    // Recent Activity uses this handler. Persist a tombstone before removing the
    // row so a stale cloud snapshot cannot restore it after refresh.
    markRecordDeleted("tx",recordId);
    state.tx=state.tx.filter(x=>String(x?.id)!==recordId);
    saveState();render();toast("Transaction deleted");
    if(typeof window.dkSyncNow==="function")window.dkSyncNow().catch(e=>console.error("Recent Activity deletion cloud sync failed:",e));
  })
}
function deleteExpense(id){const x=state.expenses.find(e=>String(e.id)===String(id));if(!x)return;deleteConfirm("Delete this expense?",()=>{markRecordDeleted("expenses",id);state.expenses=state.expenses.filter(e=>String(e.id)!==String(id));saveState();render();toast("Expense deleted");if(typeof window.dkSyncNow==="function")window.dkSyncNow().catch(e=>console.error("Expense deletion cloud sync failed:",e))})}
function deleteReturn(id){const x=state.returns.find(e=>String(e.id)===String(id));if(!x)return;deleteConfirm("Delete this return from all devices?",async()=>{markRecordDeleted("returns",id);state.returns=state.returns.filter(e=>String(e.id)!==String(id));if(!saveState())return;render();if(typeof window.dkSyncNow==="function"){try{await window.dkSyncNow();if(localStorage.getItem("dukaan_khata_local_dirty")==="1"){toast("Return deleted here; cloud sync will retry");return}toast("Return deleted from synced account")}catch(e){console.error("Return deletion cloud sync failed:",e);toast("Return deleted here; cloud sync will retry")}}else toast("Return deleted")})}
function deleteReminder(id){const x=state.reminders.find(e=>String(e.id)===String(id));if(!x)return;deleteConfirm("Delete this reminder?",()=>{markRecordDeleted("reminders",id);state.reminders=state.reminders.filter(e=>String(e.id)!==String(id));saveState();render();toast("Reminder deleted");if(typeof window.dkSyncNow==="function")window.dkSyncNow().catch(e=>console.error("Reminder deletion cloud sync failed:",e))})}
function filterKhata(f,el){khataFilter=f;document.querySelectorAll(".khata-filter").forEach(x=>x.classList.remove("active"));el?.classList.add("active");renderKhata()}

function renderReports(){const chart=document.getElementById("activityChart");if(chart){const days=[];for(let n=6;n>=0;n--){const d=new Date();d.setDate(d.getDate()-n);days.push({d,v:sales().filter(t=>new Date(t.date).toDateString()===d.toDateString()).reduce((a,t)=>a+(Number(t.total)||0),0)})}const max=Math.max(1,...days.map(x=>x.v));chart.innerHTML=days.map(x=>'<div class="bar" style="height:'+Math.max(7,x.v/max*125)+'px"><small>'+x.d.toLocaleDateString("en-IN",{weekday:"short"})+'</small></div>').join("")}const top=document.getElementById("topCustomers");if(top)top.innerHTML=state.customers.map(c=>({c,v:balance(c.id)})).sort((a,b)=>b.v-a.v).slice(0,5).map(x=>'<div class="line"><span>'+esc(x.c.name)+'</span><b class="'+(x.v>0?"due":"paid")+'">'+money(x.v)+'</b></div>').join("")||'<p class="muted">No customers yet.</p>';renderDailyCoach()}
function renderDailyCoach(){
 const box=document.getElementById("dailyCoachInsights");if(!box)return;
 const now=new Date(),today=now.toDateString(),yesterday=new Date(now);yesterday.setDate(yesterday.getDate()-1);
 const todaySales=sales().filter(t=>new Date(t.date).toDateString()===today).reduce((n,t)=>n+(Number(t.total)||0),0);
 const yesterdaySales=sales().filter(t=>new Date(t.date).toDateString()===yesterday.toDateString()).reduce((n,t)=>n+(Number(t.total)||0),0);
 const dueCustomers=state.customers.map(c=>({c,v:balance(c.id)})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v);
 const totalDue=dueCustomers.reduce((n,x)=>n+x.v,0);
 const oldDue=sales().filter(t=>t.date&&((now-new Date(t.date))/86400000)>=7&&balance(t.customerId)>0).length;
 const ideas=[];
 if(!state.customers.length)ideas.push({icon:"👋",title:"Add your first customer",body:"Save a customer name and phone number to organize khata and payment history."});
 else if(dueCustomers.length)ideas.push({icon:"💬",title:"Follow up on pending dues",body:dueCustomers.length+" customer"+(dueCustomers.length===1?" has":"s have")+" a pending balance. Total currently due: "+money(totalDue)+".",action:"openReminderCenter()"});
 else ideas.push({icon:"✅",title:"Your dues look clear",body:"No positive customer balances are recorded right now. Keep recording payments when received."});
 if(todaySales>0)ideas.push({icon:"📈",title:"Today's recorded sales",body:"You have recorded "+money(todaySales)+" in sales today."});
 else ideas.push({icon:"🧾",title:"Keep today's books up to date",body:"No sales are recorded for today yet. Add each sale to keep reports useful.",action:"openManyItems()"});
 if(yesterdaySales>0)ideas.push({icon:"📊",title:"Compare with yesterday",body:todaySales>=yesterdaySales?"Today's recorded sales have reached or passed yesterday's total of "+money(yesterdaySales)+".":"Yesterday's recorded sales were "+money(yesterdaySales)+". Today's total is "+money(todaySales)+" so far."});
 if(oldDue>0)ideas.push({icon:"⏰",title:"Review older unpaid sales",body:oldDue+" sale record"+(oldDue===1?" is":"s are")+" at least 7 days old and linked to a customer with a current due. Check the khata before contacting them.",action:"showPage('khata')"});
 if(!ideas.length)ideas.push({icon:"💡",title:"Your shop coach is ready",body:"As you record customers, sales, and payments, this area will show practical suggestions."});
 box.innerHTML=ideas.map(x=>'<div class="dk-coach-item"><span class="dk-coach-icon">'+x.icon+'</span><div><b>'+esc(x.title)+'</b><p>'+esc(x.body)+'</p>'+(x.action?'<button class="text-link" onclick="'+x.action+'">Take action →</button>':'')+'</div></div>').join("");
}

/* Numeric keyboard helper: amount/price fields open the number keypad on phones. */
function enableNumericKeyboards(){
  document.querySelectorAll('input[type="number"]').forEach(el=>{
    el.setAttribute("inputmode","decimal");
    el.setAttribute("autocomplete","off");
  });
}
document.addEventListener("focusin",e=>{
  const el=e.target;
  if(el&&el.matches&&el.matches('input[type="number"]')){
    el.setAttribute("inputmode","decimal");
  }
});

function dkCopilotLocale(){
  const v=String(state.settings?.language||"English").toLowerCase();
  const map={"english":"en-IN","telugu":"te-IN","hindi":"hi-IN","tamil":"ta-IN","kannada":"kn-IN","malayalam":"ml-IN","marathi":"mr-IN","bengali":"bn-IN","gujarati":"gu-IN","punjabi":"pa-IN","odia":"or-IN","assamese":"as-IN","urdu":"ur-IN","nepali":"ne-NP"};
  return map[v]||(/^[a-z]{2}(-[A-Z]{2})?$/.test(state.settings?.language||"")?state.settings.language:"en-IN");
}
function dkCopilotSpeak(text){
  if(window.dkCopilotVoiceEnabled&&window.dkCopilotVoiceEnabled()===false)return;
  if(!("speechSynthesis" in window))return;
  try{window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(String(text||""));u.lang=dkCopilotLocale();const voices=window.speechSynthesis.getVoices();u.voice=voices.find(v=>v.lang.toLowerCase()===u.lang.toLowerCase())||voices.find(v=>v.lang.toLowerCase().startsWith(u.lang.slice(0,2).toLowerCase()))||null;window.speechSynthesis.speak(u)}catch(e){}
}
function dkOpenShopCopilot(){
  const plan=dkSubscriptionUsage().plan;
  if(!["premium","ultra-premium"].includes(plan)){
    modal('<div class="dk-copilot dk-copilot-lux"><div class="dk-copilot-kicker">DUKAAN KHATA · OWNER ASSISTANT</div><h2>✦ UVMS Assistant</h2><p>UVMS Assistant is included with Premium and VIP. Upgrade to use the voice assistant.</p><button type="button" class="btn primary" id="dkCopilotViewPlans">View plans</button></div>');
    document.getElementById("dkCopilotViewPlans")?.addEventListener("click",openSubscriptionPlans);return;
  }
  modal('<div class="dk-copilot dk-copilot-lux dk-copilot-voice dk-copilot-fullscreen"><header class="dk-copilot-top"><button type="button" id="dkCopilotBack" aria-label="Close assistant">×</button><span>UVMS ASSISTANT</span><button type="button" id="dkCopilotMute" aria-label="Mute voice replies">🔊</button></header><div class="dk-copilot-main"><h2>UVMS Assistant</h2><p id="dkCopilotStatus" role="status">Starting voice assistant…</p><div class="dk-copilot-speaking-orb" role="group" aria-label="UVMS Assistant voice control"><button type="button" id="dkCopilotOrbListen" class="dk-copilot-orb-listen" aria-label="Start listening"><span aria-hidden="true">✦</span><small>Tap to speak</small></button></div><div id="dkCopilotHeard" class="dk-copilot-heard">Hello! Hello! I’m UVMS Assistant. Ask me anything or tell me what you want to do.</div><div id="dkCopilotResult" class="dk-copilot-result" aria-live="polite"></div></div><form id="dkCopilotTextForm" class="dk-copilot-compose"><button type="button" id="dkCopilotPlus" aria-label="Focus message">＋</button><input id="dkCopilotText" type="text" autocomplete="off" placeholder="Ask UVMS Assistant…" aria-label="Ask UVMS Assistant"/><button type="submit" aria-label="Send message">➤</button><button type="button" id="dkCopilotStop" aria-label="Stop listening">×</button></form><p class="dk-copilot-safety">I can answer questions and help with your shop. Payments and deletions need confirmation; calls and WhatsApp open for you to review.</p></div>');
  const status=document.getElementById("dkCopilotStatus");
  const heard=document.getElementById("dkCopilotHeard");
  const listenBtn=document.getElementById("dkCopilotListen");
  const stopBtn=document.getElementById("dkCopilotStop");
  const orbListenBtn=document.getElementById("dkCopilotOrbListen");
  const syncOrb=()=>{if(orbListenBtn){orbListenBtn.classList.toggle("is-listening",active);orbListenBtn.setAttribute("aria-label",active?"Stop listening":"Start listening");const small=orbListenBtn.querySelector("small");if(small)small.textContent=active?"Listening…":"Tap to speak";}};
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  let recognition=null,active=false,processing=false;
  const setStatus=(message)=>{if(status)status.textContent=message;};
  const stop=()=>{active=false;try{recognition?.stop()}catch(e){};if(listenBtn)listenBtn.textContent="🎙 Start listening";syncOrb();setStatus("Voice assistant paused.");};
  const listen=()=>{
    if(!SR){setStatus("This browser does not support voice recognition. Please open Dukaan Khata in the latest Chrome browser and allow microphone access.");dkCopilotSpeak("This browser does not support voice recognition. Please use the latest Chrome browser.");return;}
    if(active)return;
    try{
      recognition=new SR();recognition.lang=dkCopilotLocale();recognition.interimResults=false;recognition.maxAlternatives=1;recognition.continuous=false;
      active=true;processing=false;if(listenBtn)listenBtn.textContent="🔴 Listening…";syncOrb();setStatus("Listening in "+(state.settings?.language||"English")+"…");
      recognition.onresult=async e=>{
        const command=String(e.results?.[e.results.length-1]?.[0]?.transcript||"").trim();
        if(!command)return;
        processing=true;active=false;syncOrb();if(heard)heard.textContent="You said: “"+command+"”";setStatus("Working on your command…");
        await dkRunShopCopilot(command);
        if(active)return;
        const restart=()=>{if(document.getElementById("dkCopilotStatus")&&!active){processing=false;setStatus("Ready for your next command. Listening again…");setTimeout(listen,500)}};
        if("speechSynthesis" in window){const synth=window.speechSynthesis;const check=()=>{if(!document.getElementById("dkCopilotStatus"))return;if(synth.speaking){setTimeout(check,400)}else restart()};setTimeout(check,500)}else restart();
      };
      recognition.onerror=e=>{
        active=false;if(listenBtn)listenBtn.textContent="🎙 Start listening";syncOrb();
        const code=e?.error;
        const message=code==="not-allowed"||code==="service-not-allowed"?"Please allow microphone access for Dukaan Khata.":code==="no-speech"?"I didn’t hear a command. I’ll listen again.":code==="network"?"Speech recognition needs an internet connection in this browser.":code==="language-not-supported"?"This browser does not support speech recognition in the selected language.":"Voice recognition had trouble. Tap Start listening to try again.";
        setStatus(message);if(code!=="no-speech"){dkCopilotSpeak(message);toast(message)}else setTimeout(listen,700);
      };
      recognition.onend=()=>{if(active){active=false;if(listenBtn)listenBtn.textContent="🎙 Start listening";syncOrb();if(!processing&&document.getElementById("dkCopilotStatus"))setStatus("Listening stopped. Tap Start listening to continue.")}};
      recognition.start();
    }catch(e){active=false;if(listenBtn)listenBtn.textContent="🎙 Start listening";syncOrb();setStatus("Could not start the microphone. Check browser permission and try again.");}
  };
  let voiceRepliesEnabled=true;
  const muteBtn=document.getElementById("dkCopilotMute");
  const textInput=document.getElementById("dkCopilotText");
  const textForm=document.getElementById("dkCopilotTextForm");
  const runText=async()=>{const value=String(textInput?.value||"").trim();if(!value)return;if(textInput)textInput.value="";if(heard)heard.textContent="You: "+value;setStatus("Working…");processing=true;await dkRunShopCopilot(value);processing=false;};
  textForm?.addEventListener("submit",e=>{e.preventDefault();stop();runText();});
  document.getElementById("dkCopilotBack")?.addEventListener("click",()=>{stop();window.speechSynthesis?.cancel();closeModal();});
  document.getElementById("dkCopilotPlus")?.addEventListener("click",()=>textInput?.focus());
  muteBtn?.addEventListener("click",()=>{voiceRepliesEnabled=!voiceRepliesEnabled;muteBtn.textContent=voiceRepliesEnabled?"🔊":"🔇";muteBtn.setAttribute("aria-label",voiceRepliesEnabled?"Mute voice replies":"Enable voice replies");if(!voiceRepliesEnabled)window.speechSynthesis?.cancel();});
  // Keep the voice toggle local to this assistant session; other app speech remains unchanged.
  window.dkCopilotVoiceEnabled=()=>voiceRepliesEnabled;
  orbListenBtn?.addEventListener("click",()=>active?stop():listen());
  listenBtn?.addEventListener("click",listen);
  stopBtn?.addEventListener("click",stop);
  // Start listening automatically, while retaining text entry for questions and commands.
  setTimeout(listen,350);
}
function dkSyncAssistantAccess(){
  const plan=String(state.settings?.subscriptionPlan||"free");
  const allowed=["premium","ultra-premium"].includes(plan);
  document.body?.classList.toggle("dk-assistant-enabled",allowed);
  const button=document.getElementById("dkCopilotLauncher");
  if(!button)return;
  button.style.display=allowed?"":"none";
  button.setAttribute("aria-hidden",allowed?"false":"true");
  button.tabIndex=allowed?0:-1;
}
document.getElementById("dkCopilotLauncher")?.addEventListener("click",()=>{
  const plan=String(state.settings?.subscriptionPlan||"free");
  if(!["premium","ultra-premium"].includes(plan)){openSubscriptionPlans();return;}
  dkOpenShopCopilot();
});
dkSyncAssistantAccess();
function dkCopilotTryDirectPaymentCommand(raw,out){
  const original=String(raw||"").trim(),q=original.toLowerCase();
  if(!/(?:\b(record|receive|received|payment|paid|collect)\b|చెల్లింపు|చెల్లించు|చెల్లించారు|பணம்|செலுத்த|भुगतान|पैसे|પેમેન્ટ|ચુકવણી|ભુગતાન|ਪੈਸੇ|ਭੁਗਤਾਨ|ଦେୟ|ପେମେଣ୍ଟ|পেমেন্ট|টাকা|ادائیگی|پیسے|भुक्तानी|पावती|ಪಾವತಿ|ಪಾವತಿಸಿ|പേയ്മെന്റ്|പണം)/iu.test(original))return false;
  if(!/\d/.test(original))return false;
  const customerMatches=state.customers.filter(c=>c?.name&&q.includes(String(c.name).toLowerCase()));
  if(customerMatches.length!==1){
    if(out){const msg="Please select one exact customer and say the payment amount, for example: record payment ₹500 from Ravi.";out.innerHTML="<p>"+esc(msg)+"</p>";dkCopilotSpeak(msg);}
    return true;
  }
  const customer=customerMatches[0];
  let amountMatches=[...original.matchAll(/₹\s*(\d+(?:\.\d{1,2})?)|\b(\d+(?:\.\d{1,2})?)\s*(?:rupees?|rs\.?|రూపాయలు|రూపాయి|रुपये|ரூபாய்|ரூபாய)\b/giu)];
  if(!amountMatches.length)amountMatches=[...original.matchAll(/\b(\d+(?:\.\d{1,2})?)\b/g)];
  if(amountMatches.length!==1)return false;
  const amount=Number(amountMatches[0][1]||amountMatches[0][2]);
  if(!Number.isFinite(amount)||amount<=0)return false;
  const locale=dkCopilotLocale().slice(0,2);
  const prompt={
    te:customer.name+" నుండి "+money(amount)+" చెల్లింపు నమోదు చేయాలా?",
    hi:customer.name+" से "+money(amount)+" का भुगतान दर्ज करना है?",
    ta:customer.name+" அவர்களிடமிருந்து "+money(amount)+" பணம் பெற்றதாக பதிவு செய்யவா?",
    kn:customer.name+" ಅವರಿಂದ "+money(amount)+" ಪಾವತಿಯನ್ನು ದಾಖಲಿಸಬೇಕೇ?",
    ml:customer.name+"ൽ നിന്ന് "+money(amount)+" പേയ്മെന്റ് രേഖപ്പെടുത്തട്ടേ?",
    en:"Record a payment of "+money(amount)+" from "+customer.name+"?"
  }[locale]||"Record a payment of "+money(amount)+" from "+customer.name+"?";
  if(out)out.innerHTML="<b>Confirm payment</b><p>"+esc(prompt)+"</p><button type=\"button\" id=\"dkCopilotConfirmPayment\">Confirm and record payment</button><button type=\"button\" id=\"dkCopilotCancelPayment\">Cancel</button>";
  dkCopilotSpeak(prompt);
  document.getElementById("dkCopilotConfirmPayment")?.addEventListener("click",()=>{
    state.tx.unshift({id:uid(),type:"payment",customerId:customer.id,amount,mode:"cash",date:new Date().toISOString()});
    saveState();render();
    const done={
      te:customer.name+" కోసం "+money(amount)+" చెల్లింపు నమోదు చేయబడింది.",
      hi:customer.name+" के लिए "+money(amount)+" का भुगतान दर्ज कर दिया गया।",
      ta:customer.name+" க்கான "+money(amount)+" பணம் பதிவு செய்யப்பட்டது.",
      kn:customer.name+" ಅವರ "+money(amount)+" ಪಾವತಿ ದಾಖಲಿಸಲಾಗಿದೆ.",
      ml:customer.name+"ന്റെ "+money(amount)+" പേയ്മെന്റ് രേഖപ്പെടുത്തി.",
      mr:customer.name+" यांच्यासाठी "+money(amount)+" चे पेमेंट नोंदवले.",
      bn:customer.name+"-এর জন্য "+money(amount)+" পেমেন্ট রেকর্ড করা হয়েছে।",
      gu:customer.name+" માટે "+money(amount)+" ની ચુકવણી નોંધાઈ છે.",
      pa:customer.name+" ਲਈ "+money(amount)+" ਦੀ ਅਦਾਇਗੀ ਦਰਜ ਕੀਤੀ ਗਈ।",
      or:customer.name+"ଙ୍କ ପାଇଁ "+money(amount)+" ଦେୟ ରେକର୍ଡ ହେଲା।",
      as:customer.name+"ৰ বাবে "+money(amount)+" পেমেণ্ট নথিভুক্ত কৰা হৈছে।",
      ur:customer.name+" کے لیے "+money(amount)+" کی ادائیگی درج کر دی گئی۔",
      ne:customer.name+" का लागि "+money(amount)+" भुक्तानी रेकर्ड गरियो।",
      en:"Payment of "+money(amount)+" recorded for "+customer.name+"."
    }[locale]||"Payment of "+money(amount)+" recorded for "+customer.name+".";
    if(out)out.innerHTML="<p>"+esc(done)+"</p>";
    dkCopilotSpeak(done);window.dkNotify?.("Payment recorded",customer.name+" • "+money(amount));
  });
  document.getElementById("dkCopilotCancelPayment")?.addEventListener("click",()=>{if(out)out.textContent="Payment cancelled.";});
  return true;
}
function dkCopilotWhatsAppCustomer(id,raw){
  const c=state.customers.find(x=>String(x.id)===String(id));
  if(!c)return toast("Customer not found");
  const p=dkNormalizePhone(c.phone);
  if(!p)return toast("Add customer phone first");
  const q=String(raw||"").toLowerCase(),tx=state.tx.filter(t=>String(t.customerId)===String(id));
  let text;
  if(/\b(bill|invoice|items|purchase|sale)\b|బిల్లు|பில்|बिल|ಬಿಲ್|ബിൽ/iu.test(q)){
    const sale=tx.find(t=>t.type==="sale");
    if(!sale)return toast("No bill found for this customer yet");
    const lines=(sale.lines||[]).map(l=>String(l.name||"Item")+" × "+(Number(l.qty)||1)+": "+money(Number(l.total)||0)).join("\n");
    text="Hello "+c.name+", here is your latest bill from "+(state.shop.name||"our shop")+":\n"+lines+"\nTotal: "+money(sale.total)+". Thank you.";
  }else if(/\b(payment|paid|received|receipt)\b|చెల్లింపు|பணம்|भुगतान|ಪಾವತಿ|പേയ്മെന്റ്/iu.test(q)){
    const payment=tx.find(t=>t.type==="payment");
    if(!payment)return toast("No recorded payment found for this customer yet");
    text="Hello "+c.name+", we recorded your payment of "+money(payment.amount)+" at "+(state.shop.name||"our shop")+". Thank you.";
  }else if(/\b(due|balance|remind|outstanding|unpaid)\b|బాకీ|நிலுவை|बाकी|ಬಾಕಿ|കുടിശ്ശിക/iu.test(q)){
    text="Hello "+c.name+", your outstanding balance at "+(state.shop.name||"our shop")+" is "+money(balance(id))+". Please contact us if you have questions.";
  }else{
    text="Hello "+c.name+" 👋 Your Dukaan Khata balance is "+money(balance(id))+".";
  }
  dkOpenExternal("https://wa.me/"+p+"?text="+encodeURIComponent(text));
}
function dkCopilotTryDirectItemCommand(raw,out){
  const original=String(raw||"").trim(),q=original.toLowerCase();
  if(!original)return false;
  if(/\b(payment|paid|receive|received|record|collect|remittance|amount received)\b|చెల్లింపు|చెల్లించు|చెల్లించారు|భుగతానం|பணம்|செலுத்த|भुगतान|पैसे|પેમેન્ટ|ચુકવણી|ਭੁਗਤਾਨ|ଦେୟ|পেমেন্ট|ادائیگی|भुक्तानी|ಪಾವತಿ|പേയ്മെന്റ്/iu.test(original))return false;
  const actionWords=/\b(add|add item|add items|add bill|bill|include|put)\b|जोड़|जोड|சேர்|சேர்க்க|జోడించ|కలుపు|సేర్చు|సేరిసు|ಸೇರಿಸು|ಸೇರಿಸಿ|ചേർക്ക|जोडा|जोड़ें|जोड़ो|વધારો|ઉમેરો|योग करा|যোগ করুন|যোগ করো|ਜੋੜੋ|ਸ਼ਾਮਲ|ଯୋଡ଼|ଯୋଡନ୍ତୁ|যোগ কৰক|شامل کریں|थप्नुहोस्|जोड्नुहोस्|వస్తువు|వస్తువులు/iu;
  if(!actionWords.test(original))return false;
  const customerMatches=state.customers.filter(c=>c?.name&&q.includes(String(c.name).toLowerCase()));
  if(customerMatches.length!==1)return false;
  const customer=customerMatches[0];
  const priceRe=/(?:₹\s*\d+(?:\.\d{1,2})?|\b(?:at|for|price(?:\s+is)?|rupees?|rs\.?|rupee|రూపాయలు|రూపాయి|ரூபாய்|ரூபாய|रुपये|रुपया|रुपए|రూపాయలకు|रुपए में)\s*₹?\s*\d+(?:\.\d{1,2})?|\b\d+(?:\.\d{1,2})?\s*(?:rupees?|rs\.?|rupee|రూపాయలు|రూపాయి|ரூபாய்|ரூபாய|रुपये|रुपया|रुपए)\b)/iu;
  const allPrices=[...original.matchAll(new RegExp(priceRe.source,"giu"))];
  const escapedName=customer.name.replace(/[.*+?^$()|[\]\\]/g,"\\$&");
  if(allPrices.length>1){
    let cleaned=original.replace(new RegExp(escapedName,"ig")," ");
    cleaned=cleaned.replace(/\b(add|add item|add items|add bill|bill|include|put|to|for|at|price|is|rupees?|rs\.?|rupee|and|the|please|jod|jodo|jodein|joda|ke|liye|me)\b/giu," ");
    cleaned=cleaned.replace(/में|को|के|लिए|जोड़ें|जोड़|जोडा|जोडें|சேர்|சேர்க்க|க்கு|కోసం|జోడించండి|జోడించు|కి|కు|సేర్చు|సేరిసు|ಸೇರಿಸು|ಸೇರಿಸಿ|ಗೆ|ചേർക്കുക|ചേർക്ക|ക്ക്|रूपये|रुपये|રકમ|ઉમેરો|વધારો|যোগ করুন|যোগ করো|ਜੋੜੋ|ਸ਼ਾਮਲ|ଯୋଡ଼ନ୍ତୁ|ଯୋଡ଼|যোগ কৰক|شامل کریں|थप्नुहोस्|जोड्नुहोस्|రూపాయలు|రూపాయి|ரூபாய்|₹/gu," ").replace(/\s+/g," ").trim();
    const parsed=parseSpokenItems(cleaned);
    if(parsed.length!==allPrices.length||parsed.length<2)return false;
    if(!dkCheckSubscription("bill")){dkCopilotSpeak("Please check your subscription bill limit.");return true;}
    const lines=parsed.map(item=>({name:item.name,qty:1,price:item.price,total:item.price}));
    const total=lines.reduce((sum,line)=>sum+line.total,0);
    state.tx.unshift({id:uid(),type:"sale",customerId:customer.id,total,paid:0,mode:"credit",lines,date:new Date().toISOString()});
    saveState();render();
    const locale=dkCopilotLocale().slice(0,2);
    const replies={
      te:customer.name+" బిల్లులో "+lines.length+" వస్తువులు జోడించబడ్డాయి. మొత్తం "+money(total)+".",
      hi:customer.name+" के बिल में "+lines.length+" आइटम जोड़ दिए गए। कुल "+money(total)+".",
      ta:customer.name+" அவர்களின் பில்லில் "+lines.length+" பொருட்கள் சேர்க்கப்பட்டன. மொத்தம் "+money(total)+".",
      kn:customer.name+" ಅವರ ಬಿಲ್‌ಗೆ "+lines.length+" ಐಟಂಗಳನ್ನು ಸೇರಿಸಲಾಗಿದೆ. ಒಟ್ಟು "+money(total)+".",
      ml:customer.name+"ന്റെ ബില്ലിൽ "+lines.length+" ഇനങ്ങൾ ചേർത്തു. ആകെ "+money(total)+".",
      mr:customer.name+" यांच्या बिलात "+lines.length+" वस्तू जोडल्या. एकूण "+money(total)+".",
      bn:customer.name+"-এর বিলে "+lines.length+"টি আইটেম যোগ করা হয়েছে। মোট "+money(total)+".",
      gu:customer.name+"ના બિલમાં "+lines.length+" વસ્તુઓ ઉમેરાઈ. કુલ "+money(total)+".",
      pa:customer.name+" ਦੇ ਬਿੱਲ ਵਿੱਚ "+lines.length+" ਚੀਜ਼ਾਂ ਜੋੜੀਆਂ ਗਈਆਂ। ਕੁੱਲ "+money(total)+".",
      or:customer.name+"ଙ୍କ ବିଲ୍‌ରେ "+lines.length+"ଟି ଜିନିଷ ଯୋଡ଼ାଗଲା। ମୋଟ "+money(total)+".",
      as:customer.name+"ৰ বিলত "+lines.length+"টা বস্তু যোগ কৰা হৈছে। মুঠ "+money(total)+".",
      ur:customer.name+" کے بل میں "+lines.length+" اشیاء شامل کی گئیں۔ کل "+money(total)+".",
      ne:customer.name+" को बिलमा "+lines.length+" वस्तु थपियो। जम्मा "+money(total)+".",
      en:"Added "+lines.length+" items to "+customer.name+"'s bill. Total "+money(total)+"."
    };
    const reply=replies[locale]||replies.en;
    if(out)out.innerHTML="<b>Shop Copilot</b><p>"+esc(reply)+"</p><p class=\"muted\">Saved to this device's current shop records.</p>";
    dkCopilotSpeak(reply);window.dkNotify?.("New bill saved",customer.name+" • "+money(total));
    return true;
  }
  const priceMatch=priceRe.exec(original);
  if(!priceMatch)return false;
  const numberMatch=priceMatch[0].match(/\d+(?:\.\d{1,2})?/);
  const price=numberMatch?Number(numberMatch[0]):NaN;
  if(!Number.isFinite(price)||price<=0)return false;
  let itemText=original.slice(0,priceMatch.index)+" "+original.slice(priceMatch.index+priceMatch[0].length);
  itemText=itemText.replace(new RegExp(escapedName,"ig")," ");
  itemText=itemText.replace(/\b(add|add item|add items|add bill|bill|include|put|to|for|at|price|is|rupees?|rs\.?|rupee|and|the|please|jod|jodo|jodein|joda|ke|liye|me)\b/giu," ");
  itemText=itemText.replace(/में|को|के|लिए|जोड़ें|जोड़|जोडा|जोडें|சேர்|சேர்க்க|க்கு|కోసం|జోడించండి|జోడించు|కి|కు|సేర్చు|సేరిసు|ಸೇರಿಸು|ಸೇರಿಸಿ|ಗೆ|ಚೇರ್ಕ್|ചേർക്കുക|ചേർക്ക|ക്ക്|रूपये|रुपये|રકમ|ઉમેરો|વધારો|যোগ করুন|যোগ করো|ਜੋੜੋ|ਸ਼ਾਮਲ|ଯୋଡ଼ନ୍ତୁ|ଯୋଡ଼|যোগ কৰক|شامل کریں|थપ्नुहोस्|जोड्नुहोस्|రూపాయలు|రూపాయి|ரூபாய்/gu," ");
  itemText=itemText.replace(/[₹,]/g," ").replace(/\s+/g," ").trim();
  let qty=1;
  const qtyMatch=itemText.match(/^(\d+(?:\.\d+)?)\s+(.+)$/u);
  if(qtyMatch){qty=Number(qtyMatch[1]);itemText=qtyMatch[2].trim();}
  if(!itemText||itemText.length>100||!Number.isFinite(qty)||qty<=0||qty>10000)return false;
  const total=Math.round(qty*price*100)/100;
  if(!dkCheckSubscription("bill")){dkCopilotSpeak("Please check your subscription bill limit.");return true;}
  const line={name:itemText,qty,price,total};
  state.tx.unshift({id:uid(),type:"sale",customerId:customer.id,total,paid:0,mode:"credit",lines:[line],date:new Date().toISOString()});
  saveState();render();
  const locale=dkCopilotLocale().slice(0,2);
  const replyText={
    te:"బిల్‌లో "+customer.name+" కోసం "+qty+" "+itemText+" జోడించబడింది. ఒక్కొక్కటి "+money(price)+". మొత్తం "+money(total)+".",
    hi:customer.name+" के बिल में "+qty+" "+itemText+" जोड़ दिया गया। प्रति आइटम "+money(price)+". कुल "+money(total)+".",
    ta:customer.name+" அவர்களின் பில்லில் "+qty+" "+itemText+" சேர்க்கப்பட்டது. ஒவ்வொன்றும் "+money(price)+". மொத்தம் "+money(total)+".",
    kn:customer.name+" ಅವರ ಬಿಲ್‌ಗೆ "+qty+" "+itemText+" ಸೇರಿಸಲಾಗಿದೆ. ಪ್ರತಿ ಐಟಂ "+money(price)+". ಒಟ್ಟು "+money(total)+".",
    ml:customer.name+"ന്റെ ബില്ലിൽ "+qty+" "+itemText+" ചേർത്തു. ഓരോന്നിനും "+money(price)+". ആകെ "+money(total)+".",
    mr:customer.name+" यांच्या बिलात "+qty+" "+itemText+" जोडले. प्रत्येकाची किंमत "+money(price)+". एकूण "+money(total)+".",
    bn:customer.name+"-এর বিলে "+qty+" "+itemText+" যোগ করা হয়েছে। প্রতিটির দাম "+money(price)+". মোট "+money(total)+".",
    gu:customer.name+"ના બિલમાં "+qty+" "+itemText+" ઉમેર્યું. દરેકની કિંમત "+money(price)+". કુલ "+money(total)+".",
    pa:customer.name+" ਦੇ ਬਿੱਲ ਵਿੱਚ "+qty+" "+itemText+" ਜੋੜਿਆ ਗਿਆ। ਹਰ ਇੱਕ ਦੀ ਕੀਮਤ "+money(price)+". ਕੁੱਲ "+money(total)+".",
    or:customer.name+"ଙ୍କ ବିଲ୍‌ରେ "+qty+" "+itemText+" ଯୋଡ଼ାଗଲା। ପ୍ରତିଟିର ମୂଲ୍ୟ "+money(price)+". ମୋଟ "+money(total)+".",
    as:customer.name+"ৰ বিলত "+qty+" "+itemText+" যোগ কৰা হৈছে। প্ৰতিটোৰ মূল্য "+money(price)+". মুঠ "+money(total)+".",
    ur:customer.name+" کے بل میں "+qty+" "+itemText+" شامل کیا گیا۔ فی آئٹم "+money(price)+". کل "+money(total)+".",
    ne:customer.name+" को बिलमा "+qty+" "+itemText+" थपियो। प्रति वस्तु "+money(price)+". जम्मा "+money(total)+".",
    en:"Added "+qty+" "+itemText+" at "+money(price)+" each to "+customer.name+"'s bill. Total "+money(total)+"."
  };
  const reply=replyText[locale]||replyText.en;
  if(out)out.innerHTML="<b>Shop Copilot</b><p>"+esc(reply)+"</p><p class=\"muted\">Saved to this device's current shop records.</p>";
  dkCopilotSpeak(reply);
  window.dkNotify?.("New bill saved",customer.name+" • "+money(total));
  return true;
}
async function dkRunShopCopilot(raw){
  const original=String(raw||"").trim(),q=original.toLowerCase(),out=document.getElementById("dkCopilotResult");if(!out)return;if(dkCopilotTryDirectItemCommand(original,out))return;if(dkCopilotTryDirectPaymentCommand(original,out))return;
  let serverNotice="";
  // Secure AI call: the provider key stays in Supabase Edge Function secrets, never in this browser app.
  try{
    const sb=window.dkSupabase;
    const sessionResult=sb?.auth?.getSession?await sb.auth.getSession():null;
    const token=sessionResult?.data?.session?.access_token;
    if(token&&original){
      const response=await fetch("https://dukaan-khata-pudaykumarpudaykumar7-hub.vercel.app/api/shop-copilot",{
        method:"POST",
        headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},
        body:JSON.stringify({message:original,language:state.settings?.language||"English"})
      });
      const data=await response.json().catch(()=>({}));
      if(response.ok&&data.reply){
        const language=dkCopilotLocale().slice(0,2);
        const customerMatch=state.customers.find(c=>c.name&&q.includes(c.name.toLowerCase()));
        const actions={
          summary:()=>{closeModal();showPage("reports")},
          dues:()=>{closeModal();showPage("khata")},
          add_customer:()=>{closeModal();addCustomer()},
          add_items:()=>{closeModal();openManyItems(customerMatch?.id)},
          record_payment:()=>{closeModal();openReceive(customerMatch?.id)},
          expenses:()=>{closeModal();openExpenses()},
          call_customer:customerMatch?()=>{closeModal();callCustomer(customerMatch.id)}:null,
          whatsapp_customer:customerMatch?()=>{closeModal();dkCopilotWhatsAppCustomer(customerMatch.id,original)}:null,
          delete_record:()=>{closeModal();showPage("khata")}
        };
        const action=actions[data.intent];
        const labels={summary:"Open reports",dues:"Review Khata",add_customer:"Add customer",add_items:"Add items",record_payment:"Record payment",expenses:"Open expenses",call_customer:"Call customer",whatsapp_customer:"Open WhatsApp",delete_record:"Review records"};
        out.innerHTML="<b>"+esc("Shop Copilot · AI")+"</b><p>"+esc(data.reply)+"</p>"+(action?'<button type="button" id="dkCopilotAction">'+esc(labels[data.intent]||"Review workflow")+"</button>":"")+(data.needs_confirmation?'<p class="muted">Review the details and confirm in the app before saving or sending.</p>':"");
        if(action)document.getElementById("dkCopilotAction")?.addEventListener("click",action);
        dkCopilotSpeak(data.reply);
        return;
      }
      if(data.error==="ai_provider_key_missing")serverNotice="Secure AI endpoint is connected, but OPENAI_API_KEY still needs to be added to Supabase Edge Function secrets. Basic local workflows remain available.";
      else if(data.error==="owner_sign_in_required"||data.error==="invalid_or_expired_session")serverNotice="Sign in with the owner Google account to use server-side AI. Basic local workflows remain available.";
      else if(data.error)serverNotice="Server-side AI is not ready yet ("+String(data.error)+"). Basic local workflows remain available.";
    }else if(original){serverNotice="Sign in with the owner Google account to enable secure AI. Basic local workflows remain available."}
  }catch(e){serverNotice="Secure AI connection could not be reached. Basic local workflows remain available."}
  const lang=dkCopilotLocale().slice(0,2);
  const words={
    en:{dues:"Customer dues",add:"Add customer",bill:"Create bill",payment:"Receive payment",expense:"Expenses",summary:"Shop summary",call:"Call customer",wa:"WhatsApp customer",delete:"Find record to delete",unknown:"I could not confidently match that request. Try a suggested task below."},
    te:{dues:"కస్టమర్ బకాయిలు",add:"కస్టమర్‌ను జోడించండి",bill:"బిల్లు తయారు చేయండి",payment:"చెల్లింపు నమోదు",expense:"ఖర్చులు",summary:"షాప్ సారాంశం",call:"కస్టమర్‌కు కాల్",wa:"వాట్సాప్ సందేశం",delete:"తొలగించాల్సిన రికార్డు",unknown:"అభ్యర్థనను స్పష్టంగా గుర్తించలేకపోయాను. దయచేసి మళ్లీ ప్రయత్నించండి."},
    hi:{dues:"ग्राहक बकाया",add:"ग्राहक जोड़ें",bill:"बिल बनाएँ",payment:"भुगतान दर्ज करें",expense:"खर्चे",summary:"दुकान का सारांश",call:"ग्राहक को कॉल",wa:"व्हाट्सऐप संदेश",delete:"हटाने के लिए रिकॉर्ड चुनें",unknown:"मैं इस अनुरोध को स्पष्ट रूप से नहीं पहचान पाया। कृपया फिर से कोशिश करें।"},
    ta:{dues:"வாடிக்கையாளர் நிலுவை",add:"வாடிக்கையாளரைச் சேர்க்கவும்",bill:"பில் உருவாக்கவும்",payment:"பணம் பெறுதல்",expense:"செலவுகள்",summary:"கடை சுருக்கம்",call:"வாடிக்கையாளரை அழைக்கவும்",wa:"வாட்ஸ்அப் செய்தி",delete:"நீக்க வேண்டிய பதிவைத் தேர்ந்தெடுக்கவும்",unknown:"கோரிக்கையை தெளிவாகப் புரிந்துகொள்ள முடியவில்லை. மீண்டும் முயற்சிக்கவும்."},
    kn:{dues:"ಗ್ರಾಹಕರ ಬಾಕಿ",add:"ಗ್ರಾಹಕರನ್ನು ಸೇರಿಸಿ",bill:"ಬಿಲ್ ರಚಿಸಿ",payment:"ಪಾವತಿ ದಾಖಲಿಸಿ",expense:"ವೆಚ್ಚಗಳು",summary:"ಅಂಗಡಿ ಸಾರಾಂಶ",call:"ಗ್ರಾಹಕರಿಗೆ ಕರೆ",wa:"ವಾಟ್ಸಾಪ್ ಸಂದೇಶ",delete:"ಅಳಿಸಲು ದಾಖಲೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ",unknown:"ವಿನಂತಿಯನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."},
    ml:{dues:"ഉപഭോക്തൃ കുടിശ്ശിക",add:"ഉപഭോക്താവിനെ ചേർക്കുക",bill:"ബിൽ സൃഷ്ടിക്കുക",payment:"പേയ്മെന്റ് രേഖപ്പെടുത്തുക",expense:"ചെലവുകൾ",summary:"കടയുടെ സംഗ്രഹം",call:"ഉപഭോക്താവിനെ വിളിക്കുക",wa:"വാട്ട്‌സ്ആപ്പ് സന്ദേശം",delete:"ഇല്ലാതാക്കാനുള്ള റെക്കോർഡ് തിരഞ്ഞെടുക്കുക",unknown:"അഭ്യർത്ഥന വ്യക്തമായി മനസ്സിലായില്ല. വീണ്ടും ശ്രമിക്കുക."}
  };
  const w=words[lang]||words.en;
  const speak=(text)=>{dkCopilotSpeak(text);};
  const act=(title,body,fn,label,spoken=body)=>{out.innerHTML=(serverNotice?'<p class="dk-copilot-server-note">'+esc(serverNotice)+'</p>':"")+"<b>"+esc(title)+"</b><p>"+esc(body)+"</p>"+(fn?'<button type="button" id="dkCopilotAction">'+esc(label||"Open workflow")+'</button>':"");if(fn)document.getElementById("dkCopilotAction")?.addEventListener("click",fn);speak(spoken||title)};
  const dues=state.customers.map(c=>({c,amount:Math.max(0,balance(c.id))})).filter(x=>x.amount>0).sort((a,b)=>b.amount-a.amount);
  const has=(...terms)=>terms.some(t=>q.includes(t));
  const customer=state.customers.find(c=>c.name&&q.includes(c.name.toLowerCase()));
  if(has("due","owe","unpaid","overdue","బాకీ","కర్జ","बाकी","நிலுவை","ಬಾಕಿ","കുടിശ്ശിക"))act(w.dues,dues.length?dues.slice(0,5).map(x=>x.c.name+" — "+money(x.amount)).join(" · "):"No outstanding dues found.",()=>{closeModal();showPage("khata")}, "Review Khata",dues.length?dues.slice(0,3).map(x=>x.c.name+" "+money(x.amount)).join(". "):"No outstanding dues");
  else if(has("add customer","new customer","customer add","కస్టమర్ జోడించ","ग्राहक जोड़","வாடிக்கையாளரைச் சேர","ಗ್ರಾಹಕರನ್ನು ಸೇರ","ഉപഭോക്താവിനെ ചേർക്ക"))act(w.add,"Open the customer form and check details before saving.",()=>{closeModal();addCustomer()},"Open customer form",w.add);
  else if(has("add item","items","bill","sale","invoice","item add","వస్తువు","బిల్లు","आइटम","बिल","பொருள்","பில்","ಐಟಂ","ಬಿಲ್","ബിൽ"))act(w.bill,"The item form will open. Check item names, prices and total before saving.",()=>{closeModal();openManyItems(customer?.id)},"Open Add Many Items",w.bill);
  else if(has("payment","receive","collect","paid","చెల్లింపు","పేమెంట్","भुगतान","पैसे","பணம்","ಪಾವತಿ","പേയ്മെന്റ്"))act(w.payment,"Choose the customer and amount in the payment form; confirm before saving.",()=>{closeModal();openReceive(customer?.id)},"Open payment form",w.payment);
  else if(has("expense","profit","cost","ఖర్చు","खर्च","செலவு","ವೆಚ್ಚ","ചെലവ്"))act(w.expense,"Review the recorded shop expenses.",()=>{closeModal();openExpenses()},"Open expenses",w.expense);
  else if(has("report","sales","today","summary","సేల్స్","ఈరోజు","बिक्री","आज","விற்பனை","ಇಂದಿನ","വിൽപ്പന")){const today=new Date().toDateString(),salesToday=state.tx.filter(t=>t.type==="sale"&&new Date(t.date).toDateString()===today),total=salesToday.reduce((n,t)=>n+(Number(t.total)||0),0),body="Today's sales: "+money(total)+". Bills today: "+salesToday.length+". Outstanding dues: "+money(dues.reduce((n,x)=>n+x.amount,0))+".";act(w.summary,body,()=>{closeModal();showPage("reports")},"Open reports",body)}
  else if(has("call","phone","dial","కాల్","ఫోన్","कॉल","फोन","அழை","ಕರೆ","വിളി")&&customer)act(w.call,"Open phone call for "+customer.name+".",()=>{closeModal();callCustomer(customer.id)},"Call "+customer.name,w.call+" "+customer.name);
  else if(has("whatsapp","whats app","message","msg","వాట్సాప్","సందేశం","व्हाट्सऐप","संदेश","வாட்ஸ்அப்","ಸಂದేశ","വാട്ട്സ്ആപ്പ്","व्हॉट्सअॅप","বার্তা","হোয়াটসঅ্যাপ","વોટ્સએપ","ਸੁਨੇਹਾ","ਵਟਸਐਪ","ବାର୍ତ୍ତା","ହ୍ୱାଟ୍ସଆପ୍","মেছেজ","واٹس ایپ","پیغام","सन्देश","ह्वाट्सएप")&&customer)act(w.wa,"Open WhatsApp for "+customer.name+". Review the message before sending.",()=>{closeModal();dkCopilotWhatsAppCustomer(customer.id,original)},"Open WhatsApp",w.wa+" "+customer.name);
  else if(has("delete","remove","తొలగించు","हटाओ","நீக்கு","ಅಳಿಸು","ഇല്ലാതാക്ക്"))act(w.delete,"For safety, choose the exact customer or record and confirm deletion in the existing screen.",()=>{closeModal();showPage("khata")},"Review records",w.delete);
  else act("Shop Copilot",w.unknown+" Try: show dues, today's sales, add customer, add items, record payment, expenses, or call/WhatsApp followed by the exact customer name.",null,"",w.unknown);
}
function dkRenderHomePlanBadge(){const u=dkSubscriptionUsage(),meta={"free":{emoji:"🆓",label:"FREE PLAN"},"pro":{emoji:"🔷",label:"PRO PLAN"},"premium":{emoji:"⭐",label:"PREMIUM"},"ultra-premium":{emoji:"👑",label:"VIP PLAN"}}[u.plan]||{emoji:"🆓",label:"FREE PLAN"};const button=document.getElementById("dkHomePlanShortcut");if(!button)return;const icon=button.querySelector("[data-home-plan-emoji]"),label=button.querySelector("[data-home-plan-label]");if(icon)icon.textContent=meta.emoji;if(label)label.textContent=meta.label;button.setAttribute("aria-label","Current subscription plan: "+u.label+". Open subscription plans");button.title="Current plan: "+u.label+" · Tap to view plans"}
function render(){dkEnableLiveActionBackground();const now=new Date(),today=now.toDateString(),tod=state.tx.filter(t=>new Date(t.date).toDateString()===today);const revenue=sales().reduce((a,t)=>a+(Number(t.total)||0),0),received=payments().reduce((a,t)=>a+(Number(t.amount)||0),0),due=state.customers.reduce((a,c)=>a+Math.max(0,balance(c.id)),0),expenses=state.expenses.reduce((a,t)=>a+(Number(t.amount)||0),0);const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v};set("ownerHeader",state.shop.name+" • Infinity");dkRenderHomePlanBadge();paintShopHeaderLogo();dkRefreshHomeGreeting();set("totalDue",money(due));set("todaySales",money(tod.filter(t=>t.type==="sale").reduce((a,t)=>a+(Number(t.total)||0),0)));set("todaySalesCount",tod.filter(t=>t.type==="sale").length+" bills");set("todayPaid",money(tod.filter(t=>t.type==="payment").reduce((a,t)=>a+(Number(t.amount)||0),0)));set("customerCount",state.customers.length);set("newCustomers",state.customers.length+" active");set("overdueCount",state.customers.filter(c=>balance(c.id)>0).length+" with due");set("collectionRate",revenue?Math.round(received/revenue*100)+"% collected":"0% collected");set("rRevenue",money(revenue));set("rCredit",money(Math.max(0,revenue-received)));set("rPaid",money(received));set("rExpense",money(expenses));set("rTx",state.tx.length);const rec=document.getElementById("recent");if(rec){const activityRecords=(Array.isArray(state.tx)?state.tx:[]).filter(t=>t&&typeof t==="object").slice().sort((a,b)=>{const at=Date.parse(a.date||a.created||a.createdAt||"")||0;const bt=Date.parse(b.date||b.created||b.createdAt||"")||0;return bt-at;});rec.innerHTML=activityRecords.slice(0,8).map(t=>{const isSale=t.type==="sale"||t.type==="bill";const customer=state.customers.find(c=>String(c.id)===String(t.customerId));const when=Date.parse(t.date||t.created||t.createdAt||"");const dateLabel=Number.isFinite(when)&&when>0?new Date(when).toLocaleString("en-IN"):"Date not available";const amount=isSale?(Number(t.total)||0):(Number(t.amount)||0);const title=isSale?"Bill / Sale":t.type==="payment"?"Payment":"Record";return '<div class="activity" data-long-delete data-delete-type="transaction" data-delete-id="'+esc(t.id||"")+'"><div style="display:flex;justify-content:space-between;gap:10px"><span>'+(isSale?"🧾":"💰")+' '+esc(customer?.name||"Walk-in customer") +'</span><b>'+money(amount)+'</b></div><small class="muted">'+title+' • '+esc(dateLabel)+' • Long press to delete</small></div>'}).join("")||'<p class="muted">No bills or activity records yet.</p>';}renderKhata();renderCustomers();renderBills();renderReports();applyAppTheme();if(window.applyLanguage)setTimeout(window.applyLanguage,0)}

function setupLongPress(){
  document.addEventListener("pointerdown",e=>{
    const el=e.target.closest?.("[data-long-delete]");if(!el)return;
    clearTimeout(longPress?.t);
    longPress={el,fired:false,t:setTimeout(()=>{
      longPress.fired=true;suppressClickUntil=Date.now()+1000;el.classList.add("long-press-delete");
      const id=el.dataset.deleteId,type=el.dataset.deleteType;
      if(type==="customer")deleteCustomer(id);
      else if(type==="sale")deleteSale(id);
       else if(type==="sale-item")deleteSaleItem(id,Number(el.dataset.deleteIndex));
      else if(type==="transaction")deleteTransaction(id);
      else if(type==="expense")deleteExpense(id);
      else if(type==="return")deleteReturn(id);
      else if(type==="reminder")deleteReminder(id);
    },750)}
  });
  document.addEventListener("pointerup",e=>{
    if(longPress){clearTimeout(longPress.t);if(longPress.fired)e.preventDefault();longPress.el?.classList.remove("long-press-delete");longPress=null}
  });
  document.addEventListener("pointercancel",()=>{if(longPress){clearTimeout(longPress.t);longPress.el?.classList.remove("long-press-delete");longPress=null}});
  document.addEventListener("click",e=>{
    if(Date.now()<suppressClickUntil && e.target.closest?.("[data-long-delete]")){e.preventDefault();e.stopPropagation();}
  },true);
}
document.addEventListener("click",e=>{
  const b=e.target.closest?.(".bottom-nav button[data-page]");
  if(b){const p=b.dataset.page;if(p&&typeof showPage==="function")showPage(p)}
},true);
document.addEventListener("DOMContentLoaded",()=>{
  try{
    setupLongPress();
    document.querySelectorAll(".bottom-nav button,.top-menu button").forEach(btn=>{
      btn.addEventListener("click",e=>{
        const page=btn.dataset.page;
        if(page&&typeof showPage==="function"){e.preventDefault();e.stopPropagation();showPage(page)}
      });
    });
    document.querySelectorAll(".khata-filter").forEach((btn,i)=>{
      btn.addEventListener("click",e=>{
        e.preventDefault();e.stopPropagation();
        const filters=["all","due","paid"];
        filterKhata(filters[i]||"all",btn);
      });
    });
    if(typeof applyAppTheme==="function")applyAppTheme();
    if(typeof dkApplyGlobalTheme==="function")dkApplyGlobalTheme();
    if(typeof render==="function")render();
    if(typeof applyHomeLogo==="function")applyHomeLogo();
    if(typeof applyOutstandingColor==="function")applyOutstandingColor();
    window.__DUKAAN_READY__=true;
  }catch(e){
    console.error("Dukaan Khata startup error:",e);
    window.__DUKAAN_READY__=false;
    try{toast("App startup error. Please reload.")}catch(_){}
  }
});





/* ===== GLOBAL BACKGROUND THEME EDITOR ===== */
const DK_GLOBAL_THEME_KEY="dukaan_khata_global_background_v1";
function dkGetGlobalTheme(){
  try{return JSON.parse(localStorage.getItem(DK_GLOBAL_THEME_KEY)||"null")||{mode:"futuristic",image:"",fit:"cover",position:"center",overlay:.18}}
  catch(e){return{mode:"futuristic",image:"",fit:"cover",position:"center",overlay:.18}}
}
function dkEnableLiveActionBackground(){document.body.classList.add("dk-live-background");}
function dkApplyGlobalTheme(){
  const t=dkGetGlobalTheme(),b=document.body;
  b.dataset.globalTheme=t.mode||"futuristic";b.classList.add("dk-live-background");b.style.setProperty("--dk-gradient-1",t.color1||"#6d28d9");b.style.setProperty("--dk-gradient-2",t.color2||"#0b0620");b.style.setProperty("--dk-gradient-3",t.color3||"#04020a");
  b.style.setProperty("--dk-global-image",t.image?"url("+JSON.stringify(t.image)+")":"none");
  b.style.setProperty("--dk-global-fit",t.fit||"cover");
  b.style.setProperty("--dk-global-position",t.position||"center");
  b.style.setProperty("--dk-global-overlay",String(Number(t.overlay??.18)));
}
function dkSaveGlobalTheme(t){
  try{saveSharedPreference(DK_GLOBAL_THEME_KEY,JSON.stringify(t));dkApplyGlobalTheme();document.body.classList.add("dk-live-background");toast("Background theme saved on this device ✓")}
  catch(e){toast("Could not save this theme")}
}
function openBackgroundTheme(){
  const t=dkGetGlobalTheme();
  modal('<div class="dk-bg-editor">'+
    '<div class="dk-bg-head"><div><span>GLOBAL APPEARANCE</span><h2>🎨 Background Theme</h2><small>One theme across Home • Khata • Customers • Bills • More</small></div><b>EDIT</b></div>'+
    '<div class="dk-bg-preview" id="dkBgPreview"><strong>Live Preview</strong><small>All pages use this background</small></div>'+
    '<div class="dk-bg-label">Choose a theme</div>'+
    '<div class="dk-color-title">Gradient colours</div>'+
    '<div class="dk-color-palette">'+
      '<button type="button" class="dk-color-dot" style="--dot:#7c3aed" aria-label="Purple gradient" onclick="dkSetGradientColor(\'#7c3aed\',\'#2563eb\',\'#09031b\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#06b6d4" aria-label="Cyan gradient" onclick="dkSetGradientColor(\'#06b6d4\',\'#0f766e\',\'#02151d\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#22c55e" aria-label="Green gradient" onclick="dkSetGradientColor(\'#22c55e\',\'#15803d\',\'#052e16\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#f59e0b" aria-label="Gold gradient" onclick="dkSetGradientColor(\'#f59e0b\',\'#ea580c\',\'#431407\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#ef4444" aria-label="Red gradient" onclick="dkSetGradientColor(\'#ef4444\',\'#be123c\',\'#3f0710\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#ec4899" aria-label="Pink gradient" onclick="dkSetGradientColor(\'#ec4899\',\'#9333ea\',\'#2e1065\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#3b82f6" aria-label="Blue gradient" onclick="dkSetGradientColor(\'#3b82f6\',\'#1d4ed8\',\'#172554\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#14b8a6" aria-label="Teal gradient" onclick="dkSetGradientColor(\'#14b8a6\',\'#0f766e\',\'#042f2e\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#f43f5e" aria-label="Rose gradient" onclick="dkSetGradientColor(\'#f43f5e\',\'#7f1d1d\',\'#2a0710\')"></button>'+
      '<button type="button" class="dk-color-dot" style="--dot:#ffffff" aria-label="Light gradient" onclick="dkSetGradientColor(\'#ffffff\',\'#e0e7ff\',\'#f5f3ff\')"></button>'+
    '</div>'+
    '<div class="dk-custom-colors"><div class="dk-color-title">Customize this theme — choose any colours</div><div class="dk-custom-color-grid">'+
      '<label>Glow colour <input id="dkThemeColor1" type="color" value="'+(t.color1||"#7c3aed")+'" oninput="dkSetPresetColor(1,this.value)"></label>'+
      '<label>Middle colour <input id="dkThemeColor2" type="color" value="'+(t.color2||"#2563eb")+'" oninput="dkSetPresetColor(2,this.value)"></label>'+
      '<label>Base colour <input id="dkThemeColor3" type="color" value="'+(t.color3||"#09031b")+'" oninput="dkSetPresetColor(3,this.value)"></label>'+
    '</div><small>Pick a preset first, then change any of its three colours. Your choices are saved automatically.</small></div>'+
    '<div class="dk-bg-presets">'+
      '<button type="button" onclick="dkChooseGlobalPreset(\'futuristic\')">✦<b>Futuristic</b><small>Purple AI</small></button>'+
      '<button type="button" onclick="dkChooseGlobalPreset(\'midnight\')">◐<b>Midnight</b><small>Deep dark</small></button>'+
      '<button type="button" onclick="dkChooseGlobalPreset(\'ocean\')">◈<b>Ocean</b><small>Blue glow</small></button>'+
      '<button type="button" onclick="dkChooseGlobalPreset(\'sunset\')">◉<b>Sunset</b><small>Warm gradient</small></button>'+
      '<button type="button" onclick="dkChooseGlobalPreset(\'light\')">☀<b>Light</b><small>Clean bright</small></button>'+
    '</div>'+
    '<label class="dk-bg-upload">🖼️ <b>Use your own background image</b><small>JPG, PNG or WebP • automatically fitted to screen<input id="dkBgFile" type="file" accept="image/png,image/jpeg,image/webp" onchange="dkGlobalImageSelected(event)" hidden></small></label>'+
    '<div class="dk-bg-controls"><label>Image fit<select id="dkBgFit"><option value="cover">Cover — fill screen</option><option value="contain">Contain — show full image</option><option value="auto">Original size</option></select></label><label>Position<select id="dkBgPosition"><option value="center">Center</option><option value="top">Top</option><option value="bottom">Bottom</option><option value="left">Left</option><option value="right">Right</option></select></label></div>'+
    '<label class="dk-bg-slider">Background overlay <input id="dkBgOverlay" type="range" min="0" max="0.55" step="0.05" value="'+Number(t.overlay??.18)+'"><span id="dkBgOverlayValue">'+Math.round(Number(t.overlay??.18)*100)+'%</span></label>'+
    '<div class="dk-bg-actions">'+(window.__returnToShopProfileAfterTheme?'<button class="btn" type="button" onclick="returnToShopProfile()">← Back to Shop Profile</button>':'')+'<button class="btn" onclick="dkResetGlobalTheme()">↺ Reset</button><button class="btn primary" onclick="dkSaveGlobalThemeFromEditor()">✓ Apply Everywhere</button></div>'+
  '</div>');
  setTimeout(()=>{
    const f=document.getElementById("dkBgFit"),p=document.getElementById("dkBgPosition"),r=document.getElementById("dkBgOverlay");
    if(f)f.value=t.fit||"cover";if(p)p.value=t.position||"center";
    if(r)r.oninput=()=>{const x=document.getElementById("dkBgOverlayValue");if(x)x.textContent=Math.round(Number(r.value)*100)+"%"};
    dkUpdateGlobalPreview();
  },0);
}
function dkUpdateGlobalPreview(){
  const p=document.getElementById("dkBgPreview");if(!p)return;
  const t=dkGetGlobalTheme();
  p.dataset.previewTheme=t.mode||"futuristic";if(["futuristic","midnight","ocean","sunset","light","gradient"].includes(t.mode))p.style.background="radial-gradient(ellipse 80% 60% at 50% 0%,"+(t.color1||"#7c3aed")+"99,transparent 65%),linear-gradient(135deg,"+(t.color1||"#7c3aed")+","+(t.color2||"#2563eb")+" 50%,"+(t.color3||"#09031b")+")";
  p.style.backgroundImage=t.image?"linear-gradient(#0005,#0005),url("+JSON.stringify(t.image)+")":"";
  p.style.backgroundSize=t.fit||"cover";p.style.backgroundPosition=t.position||"center";
}
function dkToggleLiveBackground(){
  const t=dkGetGlobalTheme();
  t.live=!t.live;
  if(!t.mode)t.mode="gradient";
  dkSaveGlobalTheme(t);
  document.body.classList.toggle("dk-live-background",!!t.live);
  dkUpdateGlobalPreview();
}
const DK_PRESET_COLORS={
  futuristic:["#7c3aed","#2563eb","#09031b"],
  midnight:["#64748b","#1e293b","#020617"],
  ocean:["#06b6d4","#0f766e","#02151d"],
  sunset:["#fb7185","#f97316","#2a0710"],
  light:["#ffffff","#e0e7ff","#f5f3ff"]
};
function dkChooseGlobalPreset(mode){
  const t=dkGetGlobalTheme(),colors=DK_PRESET_COLORS[mode]||DK_PRESET_COLORS.futuristic;
  t.mode=mode;t.image="";t.color1=colors[0];t.color2=colors[1];t.color3=colors[2];
  dkSaveGlobalTheme(t);dkUpdateGlobalPreview();
  [1,2,3].forEach((n)=>{const el=document.getElementById("dkThemeColor"+n);if(el)el.value=t["color"+n]});
}
function dkSetPresetColor(slot,color){
  if(!/^#[0-9a-f]{6}$/i.test(color))return;
  const t=dkGetGlobalTheme();if(!["futuristic","midnight","ocean","sunset","light","gradient"].includes(t.mode))t.mode="futuristic";
  t.image="";t["color"+slot]=color;
  dkSaveGlobalTheme(t);dkUpdateGlobalPreview();
}
function dkSetGradientColor(a,b,c){const t=dkGetGlobalTheme();t.mode="gradient";t.image="";t.color1=a;t.color2=b;t.color3=c;dkSaveGlobalTheme(t);dkUpdateGlobalPreview();}
function dkGlobalImageSelected(e){
  const f=e.target.files?.[0];if(!f)return;
  if(f.size>12*1024*1024)return toast("Choose an image under 12 MB");
  const rd=new FileReader();
  rd.onload=()=>{const img=new Image();img.onload=()=>{
    const max=1800,s=Math.min(1,max/Math.max(img.width,img.height)),w=Math.max(1,Math.round(img.width*s)),h=Math.max(1,Math.round(img.height*s));
    const cv=document.createElement("canvas");cv.width=w;cv.height=h;cv.getContext("2d").drawImage(img,0,0,w,h);
    const t=dkGetGlobalTheme();t.mode="custom";t.image=cv.toDataURL("image/jpeg",.82);
    dkSaveGlobalTheme(t);dkUpdateGlobalPreview();toast("Your background is ready ✓");
  };img.src=rd.result};rd.readAsDataURL(f);
}
function dkSaveGlobalThemeFromEditor(){
  const t=dkGetGlobalTheme();
  t.fit=document.getElementById("dkBgFit")?.value||"cover";
  t.position=document.getElementById("dkBgPosition")?.value||"center";
  t.overlay=Number(document.getElementById("dkBgOverlay")?.value||.18);
  dkSaveGlobalTheme(t);closeModal();
  if(window.__returnToShopProfileAfterTheme){window.__returnToShopProfileAfterTheme=false;openShopSettings();}
}
function dkResetGlobalTheme(){
  saveSharedPreference(DK_GLOBAL_THEME_KEY,null);dkApplyGlobalTheme();toast("Background reset ✓");openBackgroundTheme();
}
dkApplyGlobalTheme();


// Keep the home greeting in sync with the device's local clock, even while the app stays open.
function dkRefreshHomeGreeting(){
  const now=new Date();
  const hour=now.getHours(); // Device-local time: 00:00–11:59 morning, 12:00–16:59 afternoon, 17:00–23:59 evening.
  const greeting=document.getElementById("greeting");
  const today=document.getElementById("todayLabel");
  const period=hour<12?"Good morning":hour<17?"Good afternoon":"Good evening";
  if(greeting)greeting.textContent=period+" 🙏";
  if(today)today.textContent=now.toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long"});
}
setInterval(dkRefreshHomeGreeting,2500);
window.addEventListener("pageshow",dkRefreshHomeGreeting);
window.addEventListener("focus",dkRefreshHomeGreeting);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)dkRefreshHomeGreeting()});
