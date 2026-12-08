import { createClient } from "npm:@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS", "Content-Type":"application/json" };
const reply=(body:Record<string,unknown>,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return reply({error:"method_not_allowed"},405);
 try {
  const m=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i); if(!m) return reply({error:"missing_bearer_token"},401);
  const url=Deno.env.get("SUPABASE_URL"), pubRaw=Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"), secRaw=Deno.env.get("SUPABASE_SECRET_KEYS");
  if(!url||!pubRaw||!secRaw) return reply({error:"server_configuration_error"},500);
  const pub=JSON.parse(pubRaw).default, secret=JSON.parse(secRaw).default;
  if(!pub||!secret) return reply({error:"server_configuration_error"},500);
  const auth=createClient(url,pub,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:userData,error:authErr}=await auth.auth.getUser(m[1]);
  if(authErr||!userData.user) return reply({error:"invalid_user_token"},401);
  let b:Record<string,unknown>; try{b=await req.json()}catch{return reply({error:"invalid_json"},400)}
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(typeof b.session_id!=="string"||!uuid.test(b.session_id)||!Number.isSafeInteger(b.epoch)||(b.epoch as number)<1||!Number.isSafeInteger(b.revision)||(b.revision as number)<0||!Number.isSafeInteger(b.size_bytes)||(b.size_bytes as number)<1||(b.size_bytes as number)>20971520) return reply({error:"invalid_reservation_request"},400);
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await admin.rpc("reserve_world_snapshot",{p_session_id:b.session_id,p_user_id:userData.user.id,p_epoch:b.epoch,p_revision:b.revision,p_size_bytes:b.size_bytes});
  if(error){const map:Record<string,number>={P0002:404,42501:403,P0001:409,"40001":409,"55000":409,"22023":400,"23505":409};return reply({error:"reservation_failed"},map[error.code]??500)}
  const {data:signed,error:signErr}=await admin.storage.from("world-snapshots").createSignedUploadUrl(data.storage_path,{upsert:false});
  if(signErr||!signed){await admin.rpc("release_world_snapshot_reservation",{p_reservation_id:data.reservation_id,p_user_id:userData.user.id});return reply({error:"signed_upload_url_failed"},500)}
  return reply({ok:true,reservation_id:data.reservation_id,snapshot_id:data.snapshot_id,storage_path:data.storage_path,reserved_bytes:data.reserved_bytes,expires_at:data.expires_at,upload_token:signed.token});
 }catch(e){console.error("reserve-world-snapshot failed",e);return reply({error:"internal_server_error"},500)}
});