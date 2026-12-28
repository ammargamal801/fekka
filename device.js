// زر العين بيغطي الأرقام بس والبرنامج يفضل شغّال. لو متفعّل، إظهارها محتاج تحقق الجهاز.
// Visual cover, not encryption. Only a public key and credential ID are stored.
const DeviceLock=(()=>{
 const storageKey="fekka-device-v1",coveredKey="fekka-covered",rp=location.hostname;
 const supported=()=>window.isSecureContext&&!!window.PublicKeyCredential&&!!navigator.credentials&&!!crypto.subtle;
 const load=()=>JSON.parse(localStorage.getItem(storageKey)||"null");
 const bytes=x=>new Uint8Array(x);
 const encode=x=>btoa(String.fromCharCode(...bytes(x))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
 const decode=x=>Uint8Array.from(atob(x.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
 const random=()=>crypto.getRandomValues(new Uint8Array(32));
 const check=test=>{if(!test)throw Error("تعذّر التحقق من قفل الجهاز")};
 let verifying=false;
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
   localStorage.setItem(storageKey,JSON.stringify({id:encode(cred.rawId),key:encode(key)}));localStorage.setItem(coveredKey,privacy?"1":"");
   modal.close();render();toast("اتفعّلت. جرّب زر العين",null);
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
    check(load()?.id===saved.id);
 }
 async function authenticate(remove=false){
   if(verifying)return;
   verifying=true;
   try{
     await verify();
     if(remove)localStorage.removeItem(storageKey);
     if(privacy)toggle();else render();
   }catch{toast("التحقق ما اكتملش. حاول تاني",null)}
   finally{verifying=false}
 }
 Object.assign(actions,{
   disableDevice:()=>authenticate(true),
   enrollDevice:async()=>{try{await enroll()}catch{toast("التفعيل ما اكتملش. تأكد من إعداد Face ID أو Touch ID أو Windows Hello.",null)}}
 });
 // التغطية محفوظة على الجهاز، عشان قفل البرنامج وفتحه ما يكشفش الأرقام من غير تحقق
 const cover=actions.privacy,toggle=()=>{cover();localStorage.setItem(coveredKey,privacy?"1":"")};
 actions.privacy=()=>demoEngine||!load()?cover():privacy?authenticate():toggle();
 if(load())privacy=!!localStorage.getItem(coveredKey);
 window.addEventListener("storage",e=>{if([storageKey,coveredKey].includes(e.key))location.reload()});
 function body(){return '<p>زر العين يغطي الأرقام بس، وإظهارها بالوش أو البصمة أو رقم الجهاز.</p>'+
   (load()?btn("إيقاف","disableDevice","soft"):supported()?btn("فعّلها على الجهاز ده","enrollDevice","primary"):"المتصفح مش بيدعم قفل الجهاز هنا.")}
 return {body};
})();
