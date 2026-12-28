// Immutable Drive batches. A parent only supersedes the SAME row in that batch.
(function(root){
"use strict";
const tables=["wallets","cats","goals","bills","shortcuts","stored","debts","settings","tx"];
const shared=new Set(["start_day","usd_rate","confirm_min","gold_goal","savings_wallet_id","protected_wallets","commutes","charity_pct","zakat_hawl_start","gold_24_price"]);
const canonical=row=>row==null?"null":JSON.stringify(row,Object.keys(row).sort());
const equal=(a,b)=>canonical(a)===canonical(b);
function requireOk(test){if(!test)throw Error("بيانات المزامنة ناقصة أو غير متوافقة. ما غيّرناش بيانات الجهاز.")}
function rows(data){
 const map=new Map();
 for(const table of tables){
  requireOk(Array.isArray(data[table]));
  for(const item of data[table]){
    const row={...item};
    if(table==="settings"&&!shared.has(row.key))continue;
    if(table==="tx"){
      row.deleted=Number(row.deleted||0);
      for(const field of ["wallet_id","cat_id","to_id","bill_id","goal_id","ref_id","debt_id","due"])row[field]??=null;
      requireOk(typeof row.id==="string"&&/^[A-Za-z0-9._:-]+$/.test(row.id)&&Number.isSafeInteger(row.amount));
    }else if(table!=="settings")requireOk(Number.isSafeInteger(row.id)&&row.id>0);
    const key=table+":"+(table==="settings"?row.key:row.id);
    requireOk(!map.has(key));
    map.set(key,row);
  }
 }
 return map;
}
function materialize(map,original){
 const data=Object.fromEntries(tables.map(k=>[k,[]]));
 for(const [key,row] of map){
   if(!row)continue;
   const table=key.split(":")[0];
   requireOk(tables.includes(table)&&key===table+":"+(table==="settings"?row.key:row.id));
   if(table==="settings")requireOk(shared.has(row.key));
   data[table].push(row);
 }
 data.settings.push(...original.settings.filter(x=>!shared.has(x.key)));
 const clean=rows(data);
 for(const t of data.tx){
   for(const [field,table] of Object.entries({wallet_id:"wallets",to_id:"wallets",bill_id:"bills",goal_id:"goals",debt_id:"debts",cat_id:"cats",ref_id:"tx"}))
     if(t[field]!=null)requireOk(clean.has(table+":"+t[field]));
 }
 return data;
}
function heads(log){
 const all=new Map(),obsolete=new Set(),keys=new Set();
 for(const batch of log){
   requireOk(batch.format==="fekka-changes-1"&&typeof batch.id==="string"&&Array.isArray(batch.changes));
   for(const c of batch.changes){
     requireOk(typeof c.key==="string"&&Array.isArray(c.parents));
     const ref=batch.id+"/"+c.key;
     keys.add(ref);
     if(!all.has(c.key))all.set(c.key,new Map());
     all.get(c.key).set(batch.id,c.row);
     for(const prev of c.parents)obsolete.add(prev+"/"+c.key);
   }
 }
 for(const ref of obsolete)requireOk(keys.has(ref));
 for(const [key,items] of all){
   for(const id of items.keys())if(obsolete.has(id+"/"+key))items.delete(id);
   requireOk(items.size);
 }
 return all;
}
function plan(data,seen,log,choices={},mode="merge"){
 const local=rows(data),known=new Set(seen);
 const base=heads(log.filter(b=>known.has(b.id))),remote=heads(log);
 requireOk(seen.every(id=>log.some(b=>b.id===id)));
 const result=new Map(),changes=[],conflicts=[];
 for(const key of new Set([...remote.keys(),...local.keys()])){
   const here=local.get(key)??null,prior=base.get(key)?.values().next().value??null;
   const current=remote.get(key)||new Map(),values=[...current.values()];
   const localEdit=mode!=="pull"&&!equal(here,prior);
   let candidates=localEdit?[here]:[];
   for(const [id,row] of current)if(!localEdit||!known.has(id))candidates.push(row);
   if(!candidates.length)candidates=[null];
   candidates=candidates.filter((v,i)=>candidates.findIndex(x=>equal(x,v))===i);
   if(candidates.length>1&&!Object.hasOwn(choices,key)){
      conflicts.push({key,candidates});continue;
   }
   const selected=candidates[choices[key]??0];
   requireOk(selected!==undefined);
   result.set(key,selected);
   if(current.size>1||!equal(values[0],selected))changes.push({key,parents:[...current.keys()],row:selected});
 }
 if(conflicts.length)return {conflicts};
 const merged=materialize(result,data);
 const changed=local.size!==rows(merged).size||[...result].some(([key,row])=>!equal(local.get(key),row));
 return {merged,changes,changed,conflicts};
}
const api={plan,rows,heads,tables};
if(typeof module!=="undefined")module.exports=api;else root.FekkaMerge=api;
})(globalThis);
