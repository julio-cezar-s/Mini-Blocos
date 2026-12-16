import { createClient } from "npm:@supabase/supabase-js@2";
const cors={ "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS", "Content-Type":"application/json" };
const reply=(body:Record<string,unknown>,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 try{
  const match=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i);
  if(!match)return reply({error:"missing_bearer_token"},401);
  const url=Deno.env.get("SUPABASE_URL"),pubRaw=Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"),secretRaw=Deno.env.get("SUPABASE_SECRET_KEYS");
  if(!url||!pubRaw||!secretRaw)return reply({error:"server_configuration_error"},500);
  const pub=JSON.parse(pubRaw).default,secret=JSON.parse(secretRaw).default;
  if(!pub||!secret)return reply({error:"server_configuration_error"},500);
  const auth=createClient(url,pub,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:ud,error:ue}=await auth.auth.getUser(match[1]);
  if(ue||!ud.user)return reply({error:"invalid_user_token"},401);
  let body:Record<string,unknown>;try{body=await req.json()}catch{return reply({error:"invalid_json"},400)}
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(typeof body.session_id!=="string"||!uuid.test(body.session_id))return reply({error:"invalid_session_id"},400);
  const expected=body.expected_snapshot;
  if(expected!==undefined&&(!expected||typeof expected!=="object"||Array.isArray(expected)||
    typeof expected.snapshot_id!=="string"||!uuid.test(expected.snapshot_id)||
    !Number.isSafeInteger(expected.epoch)||(expected.epoch as number)<1||
    !Number.isSafeInteger(expected.revision)||(expected.revision as number)<0||
    typeof expected.checksum!=="string"||!/^[0-9a-f]{64}$/.test(expected.checksum)))
    return reply({error:"invalid_expected_snapshot"},400);
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:snapshot,error}=await admin.rpc("get_latest_world_snapshot",{p_session_id:body.session_id,p_user_id:ud.user.id});
  if(error){console.error("latest snapshot lookup failed",error.message);return reply({error:"snapshot_lookup_failed"},500)}
  if(!snapshot)return reply({ok:true,found:false});
  if(expected&&(snapshot.snapshot_id!==expected.snapshot_id||snapshot.epoch!==expected.epoch||
    snapshot.revision!==expected.revision||snapshot.checksum!==expected.checksum))
    return reply({error:"snapshot_manifest_conflict"},409);
  if(typeof snapshot.storage_path!=="string"||!snapshot.storage_path.startsWith(body.session_id+"/")||
    !Number.isSafeInteger(snapshot.size_bytes)||snapshot.size_bytes<1||snapshot.size_bytes>20971520||
    typeof snapshot.checksum!=="string"||!/^[0-9a-f]{64}$/.test(snapshot.checksum))
    return reply({error:"snapshot_manifest_invalid"},409);
  const {data:signed,error:signError}=await admin.storage.from("world-snapshots").createSignedUrl(snapshot.storage_path,60);
  if(signError||!signed?.signedUrl){console.error("snapshot signed URL failed",signError?.message);return reply({error:"snapshot_download_unavailable"},500)}
  const {storage_path,...manifest}=snapshot;
  return reply({ok:true,found:true,snapshot:manifest,download_url:signed.signedUrl,expires_in:60});
 }catch(e){console.error("download-world-snapshot failed",e);return reply({error:"internal_server_error"},500)}
});
