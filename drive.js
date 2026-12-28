// Access tokens stay in this page's memory. Drive stores immutable, private appData batches.
const Drive=(()=>{
 // معرّف التطبيق عند جوجل. مش سر: بيشتغل من عناوين فكّة المسجّلة بس
 const clientId="192055303352-hrq2i76g8d90b5tuojsr1kbus15h84h6.apps.googleusercontent.com";
 const prefix="fekka-drive-",mailKey=prefix+"email",waiting="افتح القفل لتكملة الربط", uid=()=>crypto.randomUUID();
 let access="",expires=0,account="",working=false,timer,scheduled=false,tokenClient,
 idle="مش متصل",status=idle,cache=new Map(),resolution=null,denied=false;
 const uri="https://www.googleapis.com/drive/v3/files";
 const online=()=>Boolean(access)&&Date.now()<expires;
 const allowed=()=>!demoEngine&&!DeviceLock.locked();
 const mail=()=>localStorage.getItem(mailKey)||"";
 function message(text){
   status=text;
   document.querySelectorAll(".drive-status").forEach(el=>el.textContent=status);
   const badge=$('[data-do="drivePanel"]');
   if(badge){badge.textContent=denied||resolution?"☁ !":"☁";badge.title=status;badge.setAttribute("aria-label","Google Drive · "+status);badge.classList.toggle("connected",online()&&!denied)}
 }
 function badge(){return demoEngine?"":btn("☁","drivePanel","drive-icon"+(online()&&!denied?" connected":""))}
 // بعد أول دخول بنفتكر الإيميل بس، عشان جوجل ما تسألش عنه كل مرة. مفتاح الدخول نفسه ما بيتحفظش.
 function cardBody(){
   const connected=online(),who=mail();
   return who?'<div class="drive-state"><b dir="ltr">'+esc(who)+'</b><small class="drive-status">'+esc(status)+'</small></div><div class="actions">'+
     (connected?btn("زامن دلوقتي","driveSync","soft"):btn("جدّد الدخول","driveLogin","primary"))+btn("خروج","driveStop","plain")+'</div>':
     '<p>سجّل بنفس الإيميل على اللاب والموبايل، وبياناتك تظهر على الاتنين.</p>'+btn("سجّل بحساب Google","driveLogin","primary")+'<small class="drive-status">'+(status===idle?"":esc(status))+'</small>';
 }
 function panel(){
   if(!allowed())return;
   popup("حساب Google",(online()&&resolution?"":cardBody())+'<div id="drive-controls"></div>');
   if(online()&&resolution)showChoice();
 }
 async function prepare(){
   if(tokenClient)return;
   if(!window.google?.accounts?.oauth2)await new Promise((resolve,reject)=>{
     const script=document.createElement("script");
     script.src="https://accounts.google.com/gsi/client";script.async=true;
     script.onerror=()=>{script.remove();reject()};script.onload=resolve;document.head.append(script);
   });
   tokenClient=google.accounts.oauth2.initTokenClient({
     client_id:clientId,scope:"openid email https://www.googleapis.com/auth/drive.appdata",include_granted_scopes:false,
     // المتصفح ممكن يمنع نافذة جوجل أول مرة لو تحميلها اتأخر. الضغطة التانية بتفتحها على طول
     error_callback:e=>{message(e?.type==="popup_failed_to_open"?"اضغط مرة كمان عشان نفتح جوجل":"تسجيل الدخول ما اكتملش");panel()},
     callback:async r=>{
      if(!r.access_token||r.error){message("لازم توافق على صلاحية ملفات فكّة");return panel()}
      access=r.access_token; expires=Date.now()+Number(r.expires_in)*1000-30000;
      try{
       const user=await request("https://openidconnect.googleapis.com/v1/userinfo");
       if(!user.sub)throw Error("تعذّر التحقق من حساب Google");
       account=user.sub;localStorage.setItem(mailKey,user.email||"Google");
       if(!allowed()){message(waiting);return}
       await syncNow();
      }catch(e){stop();message(e.message);panel()}
     }
   });
 }
 async function login(){
   if(!allowed())return;
   try{await prepare()}catch{message("ما قدرناش نفتح Google. راجع الإنترنت وحاول تاني");return panel()}
   const who=mail();
   tokenClient.requestAccessToken(who.includes("@")?{prompt:"",login_hint:who}:{prompt:"select_account"});
 }
 // مزامنة بطلب من المستخدم: لو محتاجة اختيار نفتحه، غير كده سطر صغير بالنتيجة
 async function syncNow(){
   if(modal.open)modal.close();
   await runSync(true);
   if(resolution)return panel();
   if(!$("#amount")?.value&&!DeviceLock.locked())render();
   toast(status,null);
 }
 function stop(){access="";expires=0;account="";cache.clear();resolution=null;clearTimeout(timer);message("الدخول خلص · بياناتك محفوظة على الجهاز")}
 async function request(url,options={}){
   if(!online())throw Error("جدّد تسجيل الدخول بجوجل");
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),30000);
   try{
    const response=await fetch(url,{...options,signal:controller.signal,headers:{...options.headers,Authorization:"Bearer "+access},cache:"no-store",referrerPolicy:"no-referrer"});
    if(response.status===401){stop();throw Error("انتهت الصلاحية · جدّد الاتصال بجوجل")}
    if(!response.ok)throw Error("Google Drive ما أكملش الطلب ("+response.status+"). راجع الصلاحية والمساحة.");
    return await response.json()
   }finally{clearTimeout(timeout)}
 }
 async function readLog(){
   let pageToken="",log=[];
   do{
    const params=new URLSearchParams({spaces:"appDataFolder",q:"trashed = false and name contains 'fekka-v1-'",fields:"nextPageToken,files(id,name,version)",pageSize:"1000"});
    if(pageToken)params.set("pageToken",pageToken);
    const result=await request(uri+"?"+params);
    for(const f of result.files){
      if(!/^fekka-v1-[0-9a-f-]+\.json$/.test(f.name))continue;
      const id=f.id+"-"+f.version;
      if(!cache.has(id))cache.set(id,await request(uri+"/"+encodeURIComponent(f.id)+"?alt=media"));
      const batch=cache.get(id);
      if(f.name!=="fekka-v1-"+batch.id+".json")throw Error("ملف مزامنة غير متوافق");
      log.push(batch);
    }
    pageToken=result.nextPageToken;
   }while(pageToken);
   return log.sort((a,b)=>a.time.localeCompare(b.time)||a.id.localeCompare(b.id));
 }
 async function publish(batch){
   const boundary="fekka"+uid(),meta={name:"fekka-v1-"+batch.id+".json",parents:["appDataFolder"]};
   const part=obj=>"--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(obj)+"\r\n";
   const result=await request("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,version",{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body:part(meta)+part(batch)+"--"+boundary+"--"});
   if(!result.id)throw Error("ما وصلش تأكيد الرفع");
   cache.set(result.id+"-"+result.version,batch);
 }
 async function bridge(name,body={}){
    if(window.FEKKA_LOCAL)return window.FEKKA_LOCAL(name,body);
    const r=await fetch("/api/"+name,{method:"POST",headers:{"X-Fekka":token},body:JSON.stringify(body)});
    const v=await r.json();if(!r.ok)throw Error(v.error);return v;
 }
 const names={tx:"عملية",wallets:"حساب",cats:"نوع",goals:"هدف",bills:"التزام",shortcuts:"اختصار",stored:"مدخرات",debts:"أمانة أو دين",settings:"إعداد"};
 function describe(x){
   if(!x||x.deleted)return "محذوف";
   const walletName=s.wallets.find(w=>w.id===x.wallet_id)?.name;
   const catName=s.cats.find(c=>c.id===x.cat_id)?.name;
   return [x.name,x.person,x.day,x.note,x.amount!=null?(x.amount/100).toLocaleString("en-US")+" ج.م":"",walletName,catName,x.value,x.due,x.target!=null?"الهدف "+x.target/100:"",x.monthly!=null?"شهري "+x.monthly/100:""].filter(Boolean).join(" · ")||JSON.stringify(x);
 }
 function showChoice(){
   if(!resolution)return;
   const {local,log,conflicts}=resolution;
   const area=$("#drive-controls");if(!area)return;
   if(!conflicts){
     const remote=FekkaMerge.heads(log),only=local.data.tx.filter(t=>!t.deleted&&!remote.has("tx:"+t.id)).length;
     area.innerHTML='<p>الجهاز ده عليه بيانات، وحسابك عليه بيانات.<br>'+(only?"<b>"+only+" عملية على الجهاز ده بس.</b>":"كل عمليات الجهاز ده موجودة في حسابك.")+'</p>'+
       btn("استخدم بيانات حسابي","driveFirst",only?"":"primary","pull")+(only?"<small>العمليات اللي هنا بس مش هتظهر، وبناخد نسخة منها قبلها.</small>":"")+
       btn("اجمع الاتنين","driveFirst",only?"primary":"","merge");
   }else{
    area.innerHTML='<b>اختار النسخة اللي تحتفظ بيها</b>'+conflicts.map((c,i)=>'<label>'+esc(names[c.key.split(":")[0]]||"بيان")+'<select required id="version'+i+'"><option value="">اختار…</option>'+c.candidates.map((v,j)=>'<option value="'+j+'">'+esc(describe(v))+'</option>').join('')+'</select></label>').join("")+btn("تأكيد الاختيارات","driveResolve","primary");
   }
 }
 async function integrate(ctx,mode,choices={}){
    const {local,log}=ctx;
    if(!allowed()||!account||ctx.account!==account)throw Error("أعد الاتصال بالحساب");
    const plan=FekkaMerge.plan(local.data,local.anchor?.seen||[],log,choices,mode);
    if(plan.conflicts.length){resolution={...ctx,mode,conflicts:plan.conflicts};message("في تغييرات محتاجة اختيارك");showChoice();return}
    if(!plan.merged.wallets.length)throw Error("ابدأ بحساب على جهاز واحد الأول");
    const seen=log.map(b=>b.id);
    if(!plan.changed&&!plan.changes.length&&local.anchor?.seen.length===seen.length){success();return}
    const validator=window.FEKKA_DEMO();
    await validator.call("sync_check",{data:plan.merged});
    const current=await bridge("sync_read");
    if(current.revision!==local.revision)throw Error("بيانات الجهاز اتغيّرت، زامن تاني");
    if(!allowed()||account!==ctx.account)throw Error("المزامنة متوقفة");
    if(plan.changes.length){
      const batch={format:"fekka-changes-1",id:uid(),time:new Date().toISOString(),changes:plan.changes};
      await publish(batch);seen.push(batch.id);
    }
    if(account!==ctx.account)throw Error("المزامنة متوقفة");
    await bridge("sync_apply",{expectedRevision:local.revision,anchor:{account,seen},data:plan.changed?plan.merged:null});
    success();
    if(!modal.open&&!$("#amount")?.value&&!busy&&!DeviceLock.locked()){await api("state");render()}
    else if($("#drive-controls")&&modal.open){modal.close();await api("state");render();toast("تمت المزامنة",null)}
    else window.dispatchEvent(new Event("fekka-refresh"));
 }
 function success(){
   resolution=null;denied=false;message("متزامن · "+new Date().toLocaleTimeString("ar-EG-u-nu-latn",{hour:"2-digit",minute:"2-digit"}));
 }
 async function attempt(fn){
   if(working)return;
   working=true;message("مزامنة…");
   try{await fn()}catch(e){
     denied=true;resolution=null;message(e.name==="TypeError"||e.name==="AbortError"?"الاتصال اتقطع · بيانات الجهاز محفوظة":e.message);
     if($("#drive-controls"))$("#drive-controls").textContent=status;
   }finally{working=false;if(scheduled){scheduled=false;queue()}}
 }
 async function runSync(manual=false){
    if(!allowed()||!account||working||status===waiting)return;
    if(!online()){denied=true;message("اضغط على ☁ لتجديد الدخول");return}
    if(resolution&&!manual)return;
    if(!navigator.onLine)return message("أوفلاين · مستني الإنترنت");
    const identity=account;
    await attempt(async()=>{
      const local=await bridge("sync_read");
      if(local.anchor&&local.anchor.account!==account){stop();throw Error("الجهاز مرتبط بحساب تاني. استخدم نفس الإيميل.")}
      const log=await readLog(),ctx={local,log,account:identity};
      if(!local.anchor){
        const here=local.data.wallets.length;
        if(!here&&!log.length)return message("تم الدخول · ضيف حساباتك وهتتحفظ لوحدها");
        if(here&&log.length){resolution=ctx;denied=true;message("اختار نبدأ بأنهي بيانات");showChoice();return}
        return integrate(ctx,here?"merge":"pull"); // ناحية واحدة بس فيها بيانات، فمفيش حاجة تتسأل
      }
      await integrate(ctx,"merge");
    });
 }
 function queue(){
    if(!mail()||demoEngine)return;
    if(!online())return message("محفوظ على الجهاز · جدّد الدخول للمزامنة");
    if(working){scheduled=true;return}
    clearTimeout(timer);message("محفوظ محليًا · في انتظار المزامنة");
    timer=setTimeout(()=>runSync(),1400);
 }
 Object.assign(actions,{
   // السحابة: لو الدخول خلص بتجدده بضغطة واحدة
   drivePanel:()=>mail()&&!online()?login():panel(),driveLogin:login,
   driveSync:syncNow,driveStop:()=>{stop();localStorage.removeItem(mailKey);message(idle);modal.close();render()},
   driveFirst:mode=>resolution&&attempt(()=>integrate(resolution,mode)),
   driveResolve:()=>{
     const ctx=resolution;if(!ctx)return;
     const choices={};ctx.conflicts.forEach((c,i)=>{const v=$("#version"+i).value;if(v==="")throw Error("اختار نسخة لكل اختلاف");choices[c.key]=+v});
     return attempt(()=>integrate(ctx,ctx.mode,choices))
   }
 });
 window.addEventListener("online",()=>runSync());
 window.addEventListener("focus",()=>{if(!modal.open)runSync()});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)runSync()});
 setInterval(()=>{if(!document.hidden)runSync()},60000);
 if(mail()){status="اضغط على ☁ لتجديد الدخول";prepare().catch(()=>{})}
 function resume(){
   if(account&&online()&&status===waiting){message("متصل");syncNow()}
   else runSync();
 }
 return {queue,badge,cardBody,runSync,stop,resume};
})();
