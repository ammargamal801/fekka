// A local screen lock, not encryption. Only a public key and credential ID are stored.
const DeviceLock=(()=>{
 const storageKey="fekka-device-v1",rp=location.hostname;
 const supported=()=>window.isSecureContext&&!!window.PublicKeyCredential&&!!navigator.credentials&&!!crypto.subtle;
 const load=()=>JSON.parse(localStorage.getItem(storageKey)||"null");
 const bytes=x=>new Uint8Array(x);
 const encode=x=>btoa(String.fromCharCode(...bytes(x))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
 const decode=x=>Uint8Array.from(atob(x.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
 const random=()=>crypto.getRandomValues(new Uint8Array(32));
 const check=test=>{if(!test)throw Error("تعذّر التحقق من قفل الجهاز")};
 let locked=!!load(),verifying=false;
 // WebAuthn ES256 signatures are DER. Web Crypto uses fixed-width r || s.
 function signature(buffer){
   const der=bytes(buffer),result=new Uint8Array(64);
   check(der[0]===48&&der[1]===der.length-2);
   let pos=2;
   for(const offset of [0,32]){
     check(der[pos++]===2);const length=der[pos++];
     check(length>0&&length<=33&&pos+length<=der.length);
     const n=der.slice(pos,pos+length);pos+=length;
     check(length<33||n[0]===0);
     result.set(n.slice(-32),offset+Math.max(0,32-length));
   }
   check(pos===der.length);return result;
 }
 async function validate(reply,challenge,create=false){
   const data=JSON.parse(new TextDecoder().decode(reply.clientDataJSON));
   check(data.type===(create?"webauthn.create":"webauthn.get")&&data.origin===location.origin&&!data.crossOrigin&&data.challenge===encode(challenge));
   const auth=bytes(create?reply.getAuthenticatorData():reply.authenticatorData);
   const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(rp));
   check(auth.length>=37&&encode(auth.slice(0,32))===encode(hash)&&(auth[32]&5)===5);
   return auth;
 }
 async function enroll(){
   if(!supported()||load()||demoEngine)return;
   const challenge=random(),id=random();
   const cred=await navigator.credentials.create({publicKey:{
     rp:{name:"Fekka",id:rp},user:{id,name:"fekka-"+encode(id).slice(0,8),displayName:"فكّة · قفل الجهاز"},
     challenge,pubKeyCredParams:[{type:"public-key",alg:-7}],timeout:60000,attestation:"none",
     authenticatorSelection:{authenticatorAttachment:"platform",userVerification:"required",residentKey:"preferred"}
   }});
   await validate(cred.response,challenge,true);
   const key=cred.response.getPublicKey();
   check(key&&cred.response.getPublicKeyAlgorithm()===-7);
   await crypto.subtle.importKey("spki",key,{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
   localStorage.setItem(storageKey,JSON.stringify({id:encode(cred.rawId),key:encode(key)}));
   modal.close();render();toast("اتفعّل قفل الجهاز. جرّب زر العين.",null);
 }
 async function verify(){
    const saved=load();check(saved&&supported());
    const challenge=random();
    const result=await navigator.credentials.get({publicKey:{challenge,rpId:rp,timeout:60000,userVerification:"required",
      allowCredentials:[{id:decode(saved.id),type:"public-key",transports:["internal"]}]}});
    check(encode(result.rawId)===saved.id);
    const auth=await validate(result.response,challenge);
    const hash=await crypto.subtle.digest("SHA-256",result.response.clientDataJSON);
    const key=await crypto.subtle.importKey("spki",decode(saved.key),{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
    check(await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,signature(result.response.signature),new Uint8Array([...auth,...bytes(hash)])));
    check(load()?.id===saved.id&&!document.hidden);
 }
 function paint(){
    document.body.classList.toggle("device-locked",locked);
    if(!locked){$("#device-screen")?.remove();return}
    modal.close();$("#toast").textContent="";
    if(!$("#device-screen"))document.body.insertAdjacentHTML("beforeend",'<div id="device-screen"><section><h1>فكّة</h1><h2>بياناتك مخفية</h2><p>افتح بقفل الجهاز عشان تشوف حساباتك.</p>'+btn("إظهار بالتحقق من الجهاز","unlockDevice","primary")+'<p role="alert" id="lock-error"></p></section></div>');
 }
 function hide(){
   if(!load()||demoEngine)return;
   locked=true;paint();
 }
 async function authenticate(remove=false){
   if(verifying)return;
   verifying=true;
   try{
     await verify();
     if(remove)localStorage.removeItem(storageKey);
     locked=false;privacy=false;sessionStorage.setItem("fekka_privacy","0");paint();
     await api("state");render();Drive.resume();
   }catch(e){
     const msg="التحقق ما اكتملش. استخدم قفل الجهاز المسجّل وحاول تاني.";
     if($("#lock-error"))$("#lock-error").textContent=msg;else toast(msg,null);
   }finally{verifying=false}
 }
 Object.assign(actions,{
   unlockDevice:()=>authenticate(),disableDevice:()=>authenticate(true),
   enrollDevice:async()=>{try{await enroll()}catch{toast("التفعيل ما اكتملش. تأكد من إعداد Face ID أو Touch ID أو Windows Hello.",null)}}
 });
 const oldPrivacy=actions.privacy;
 actions.privacy=()=>{if(demoEngine||!load())return oldPrivacy(); if(locked)return authenticate(); hide()};
 window.addEventListener("storage",e=>{if(e.key===storageKey)location.reload()});
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&!verifying)hide()});
 window.addEventListener("pagehide",hide);
 document.addEventListener("keydown",e=>{if(locked&&e.key!=="Enter"&&e.key!=="Tab")e.stopImmediatePropagation()},true);
 function body(){return '<p>زر العين بيخفي فورًا، وإظهار الحسابات محتاج تحقق الجهاز. القفل بيتفعّل كمان لو سيبت الشاشة. فعّله على كل جهاز لوحده واحتفظ بنسخة خارجية قبل التفعيل. ده قفل عرض فقط.</p>'+
   (load()?btn("إيقاف بعد التحقق","disableDevice","soft"):supported()?btn("تفعيل قفل الجهاز","enrollDevice","primary"):"المتصفح مش بيدعم قفل الجهاز هنا.")}
 paint();
 return {body,locked:()=>locked};
})();
