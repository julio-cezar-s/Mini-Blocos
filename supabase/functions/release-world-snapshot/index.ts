import { createClient } from "npm:@supabase/supabase-js@2";
const cors={ "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS", "Content-Type":"application/json" };
const reply=(body:Record<string,unknown>,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 try{
  const m=(req.headers.get("Authorization")??"").match(/^Bearer\\s+(.+)$/i);
  if(!m)return reply({error:"missing_bearer_token"},401);
  const url=Deno.env.get("SUPABASE_URL"),pubRaw=Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"),secretRaw=Deno.env.get("SUPABASE_SECRET_KEYS");
  if(!url||!pubRaw||!secretRaw)return reply({error:"server_configuration_error"},500);
  const pub=JSON.parse(pubRaw).default,secret=JSON.parse(secretRaw).default;
  if(!pub||!secret)return reply({error:"server_configuration_error"},500);
  const auth=createClient(url,pub,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:ud,error:ue}=await auth.auth.getUser(m[1]);
  if(ue||!ud.user)return reply({error:"invalid_user_token"},401);
  let body:Record<string,unknown>;try{body=await req.json()}catch{return reply({error:"invalid_json"},400)}
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(typeof body.reservation_id!=="string"||!uuid.test(body.reservation_id))return reply({error:"invalid_reservation_id"},400);
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await admin.rpc("release_world_snapshot_reservation",{p_reservation_id:body.reservation_id,p_user_id:ud.user.id});
  if(error){console.error("release-world-snapshot failed",error.message);return reply({error:"reservation_release_failed"},409)}
  return reply({ok:data===true,released:data===true});
 }catch(e){console.error("release-world-snapshot failed",e);return reply({error:"internal_server_error"},500)}
});