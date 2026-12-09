import { createClient } from "npm:@supabase/supabase-js@2";
const cors={ "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS", "Content-Type":"application/json" };
const reply=(body:Record<string,unknown>,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 try{
  const m=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i);if(!m)return reply({error:"missing_bearer_token"},401);
  const url=Deno.env.get("SUPABASE_URL"),pubRaw=Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"),secRaw=Deno.env.get("SUPABASE_SECRET_KEYS");
  if(!url||!pubRaw||!secRaw)return reply({error:"server_configuration_error"},500);
  const pub=JSON.parse(pubRaw).default,secret=JSON.parse(secRaw).default;if(!pub||!secret)return reply({error:"server_configuration_error"},500);
  const auth=createClient(url,pub,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:ud,error:ue}=await auth.auth.getUser(m[1]);if(ue||!ud.user)return reply({error:"invalid_user_token"},401);
  let b:Record<string,unknown>;try{b=await req.json()}catch{return reply({error:"invalid_json"},400)}
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(typeof b.reservation_id!=="string"||!uuid.test(b.reservation_id))return reply({error:"invalid_reservation_id"},400);
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:r,error:re}=await admin.rpc("get_world_snapshot_reservation",{p_reservation_id:b.reservation_id,p_user_id:ud.user.id});
  if(re||!r)return reply({error:"reservation_not_found"},404);
  if(r.status!=="reserved"&&r.status!=="finalized")return reply({error:"reservation_not_active"},409);
  if(r.status==="reserved"&&new Date(r.expires_at).getTime()<=Date.now())return reply({error:"reservation_not_active"},409);
  const {data:file,error:fe}=await admin.storage.from("world-snapshots").download(r.storage_path);
  if(fe||!file)return reply({error:"uploaded_snapshot_not_found"},404);
  if(file.size!==r.reserved_bytes||file.size>20971520)return reply({error:"snapshot_size_mismatch"},409);
  const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
  const checksum=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
  const {data:done,error:de}=await admin.rpc("finalize_world_snapshot",{p_reservation_id:r.reservation_id,p_user_id:ud.user.id,p_actual_size:file.size,p_checksum:checksum});
  if(de){console.error("snapshot finalize failed",de.message);return reply({error:"snapshot_validation_failed"},409)}

  // Retention is best-effort: a cleanup problem must never invalidate a snapshot already finalized.
  let retention:Record<string,unknown>={ok:false,reason:"not_attempted"};
  try{
   const cleanup=await fetch(url+"/functions/v1/cleanup-old-world-snapshots",{
    method:"POST",
    headers:{
     "Authorization":"Bearer "+m[1],
     "apikey":pub,
     "Content-Type":"application/json"
    },
    body:JSON.stringify({session_id:r.session_id})
   });
   const result=await cleanup.json().catch(()=>null);
   if(cleanup.ok&&result&&result.ok===true)retention={ok:true,removed:result.removed,freed_bytes:result.freed_bytes};
   else{
    retention={ok:false,reason:"cleanup_incomplete"};
    console.warn("snapshot retention did not finish",cleanup.status,result?.error||"unknown");
   }
  }catch(cleanupError){
   retention={ok:false,reason:"cleanup_unavailable"};
   console.warn("snapshot retention request failed",cleanupError);
  }
  return reply({ok:true,...done,retention});
 }catch(e){console.error("confirm-world-snapshot failed",e);return reply({error:"internal_server_error"},500)}
});