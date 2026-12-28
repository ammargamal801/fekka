// Access tokens stay in this page's memory. Drive stores immutable, private appData batches.
const Drive=(()=>{
 const prefix="fekka-drive-",key=prefix+"client", uid=()=>crypto.randomUUID();
 let access="",expires=0,account="",email="",working=false,timer,scheduled=false,tokenClient,
 status="مش متصل",cache=new Map(),resolution=null,denied=false;
 const uri="https://www.googleapis.com/drive/v3/files";
 const online=()=>Boolean(access)&&Date.now()<expires;
 const allowed=()=>!demoEngine&&!DeviceLock.locked();
 const last=()=>localStorage.getItem(prefix+"last");
 const client=()=>localStorage.getItem(key)||"";
 function message(text){
   status=text;
   document.querySelectorAll(".drive-status").forEach(el=>el.textContent=status);
   const badge=$('[data-do="drivePanel"]');
   if(badge){badge.textContent=denied||resolution?"☁ !":"☁";badge.title=status;badge.setAttribute("aria-label","Google Drive · "+status);badge.classList.toggle("connected",online()&&!denied)}
 }
 function badge(){return demoEngine?"":btn("☁","drivePanel","drive-icon"+(online()&&!denied?" connected":""))}
 function cardBody(){
   return '<div class="drive-state"><b class="drive-status">'+esc(status)+'</b><small>'+esc(email||"المزامنة اختيارية")+'</small></div>'+
   (last()?'<small>آخر مزامنة ناجحة '+esc(new Date(Number(last())).toLocaleString("ar-EG-u-nu-latn"))+'</small>':"")+
   '<div class="actions">'+(online()?btn("زامن دلوقتي","driveSync","primary")+btn("قطع الاتصال","driveStop"):btn(client()?"تسجيل الدخول بجوجل":"إعداد Google Drive","drivePanel","soft"))+'</div>';
 }
 function panel(){
   if(!allowed())return;
   popup("Google Drive",'<p>استخدم نفس حساب Google ونفس معرّف التطبيق على الجهازين. التغييرات بتتحفظ على جهازك الأول وبعدين في مساحة التطبيق الخاصة على Drive. مفيش مشاركة عامة.</p>'+
   '<p class="drive-status">'+esc(status)+'</p>'+
   (online()?cardBody():'<label>معرّف الويب من Google Cloud<input id="client-id" dir="ltr" autocomplete="off" placeholder="…apps.googleusercontent.com" value="'+esc(client())+'"></label><small>المصدر المطلوب في Google Cloud</small><p dir="ltr">'+esc(location.origin)+'</p><p class="actions">'+btn("تجهيز تسجيل الدخول","drivePrepare","soft")+'</p>')+
   '<div id="drive-controls"></div><p class="bad" role="alert"></p>');
   if(online()&&resolution)showChoice();
   if(!online()&&client())prepare();
 }
 async function prepare(){
   const field=$("#client-id"); if(!field)return;
   const id=field.value.trim();
   if(!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id))return complain(Error("اكتب Client ID من نوع Web application"));
   localStorage.setItem(key,id);
   const controls=$("#drive-controls");
   controls.textContent="جاري تجهيز Google…";
   try{
    if(!window.google?.accounts?.oauth2)await new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://accounts.google.com/gsi/client";script.async=true;
      script.onerror=reject;script.onload=resolve;document.head.append(script);
    });
    tokenClient=google.accounts.oauth2.initTokenClient({
      client_id:id,scope:"openid email https://www.googleapis.com/auth/drive.appdata",include_granted_scopes:false,
      error_callback:()=>message("تسجيل الدخول ما اكتملش"),
      callback:async r=>{
       if(!r.access_token||r.error)return message("محتاج توافق على صلاحية ملفات فكّة");
       access=r.access_token; expires=Date.now()+Number(r.expires_in)*1000-30000;
       try{
        const user=await request("https://openidconnect.googleapis.com/v1/userinfo");
        if(!user.sub)throw Error("تعذّر التحقق من حساب Google");
        account=user.sub;email=user.email||"";
        if(!allowed()){message("افتح القفل لتكملة الربط");return}
        message("متصل · "+email);panel();await runSync(true);
       }catch(e){stop();message(e.message)}
      }
    });
    controls.innerHTML=btn("المتابعة بحساب Google","driveLogin","primary");
   }catch{controls.textContent="ما قدرناش نفتح Google. راجع الإنترنت وحاول تاني."}
 }
 function stop(){access="";expires=0;email=account="";cache.clear();resolution=null;clearTimeout(timer);message("الاتصال متوقف · بيانات الجهاز محفوظة")}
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
     const incoming=[...FekkaMerge.heads(log)].filter(([k,v])=>k.startsWith("tx:")&&[...v.values()].some(t=>t&&!t.deleted)).length;
     area.innerHTML='<hr><b>أول ربط</b><p>على الجهاز '+local.data.tx.filter(t=>!t.deleted).length+' عملية · على Drive '+incoming+'</p>'+
       (!log.length?btn("رفع بيانات الجهاز لأول مرة","driveFirst","primary","merge"):
       (!local.data.wallets.length?btn("تنزيل بياناتي من Drive","driveFirst","primary","pull"):
       '<p>لو سجلت عمليات مختلفة على الجهازين اختار الدمج. لو بيانات الجهاز تجريبية، تنزيل Drive هيستبدلها بعد نسخة محلية.</p>'+btn("دمج ومراجعة الاختلافات","driveFirst","primary","merge")+btn("استبدال بيانات الجهاز بنسخة Drive","driveFirst","","pull")));
   }else{
    area.innerHTML='<hr><b>اختار النسخة اللي تحتفظ بيها</b>'+conflicts.map((c,i)=>'<label>'+esc(c.key)+'<select required id="version'+i+'"><option value="">اختار…</option>'+c.candidates.map((v,j)=>'<option value="'+j+'">'+esc(describe(v))+'</option>').join('')+'</select></label>').join("")+btn("تأكيد الاختيارات","driveResolve","primary");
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
   localStorage.setItem(prefix+"last",String(Date.now()));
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
    if(!allowed()||!account||working||status==="افتح القفل لتكملة الربط")return;
    if(!online()){denied=true;message("جدّد تسجيل الدخول بجوجل");return}
    if(resolution&&!manual)return;
    if(!navigator.onLine)return message("أوفلاين · مستني الإنترنت");
    const identity=account;
    await attempt(async()=>{
      const local=await bridge("sync_read");
      if(local.anchor&&local.anchor.account!==account){stop();throw Error("الجهاز مرتبط بحساب تاني. استخدم نفس الإيميل.")}
      if(!local.anchor&&!manual)return message("كمّل أول ربط من الإعدادات");
      const log=await readLog(),ctx={local,log,account:identity};
      if(!local.anchor){resolution=ctx;message("راجع أول ربط");showChoice();return}
      await integrate(ctx,"merge");
    });
 }
 function queue(){
    if(!client()||demoEngine)return;
    if(!online())return message("محفوظ محليًا · جدّد الاتصال للمزامنة");
    if(working){scheduled=true;return}
    clearTimeout(timer);message("محفوظ محليًا · في انتظار المزامنة");
    timer=setTimeout(()=>runSync(),1400);
 }
 Object.assign(actions,{
   drivePanel:panel,drivePrepare:prepare,driveLogin:()=>tokenClient?.requestAccessToken({prompt:"select_account"}),
   driveSync:()=>{panel();return runSync(true)},driveStop:()=>{stop();modal.close();render()},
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
 if(client())status="اضغط لتجديد الاتصال بجوجل";
 function resume(){
   if(account&&online()&&status==="افتح القفل لتكملة الربط"){message("متصل");panel();runSync(true)}
   else runSync();
 }
 return {queue,badge,cardBody,runSync,stop,resume};
})();
