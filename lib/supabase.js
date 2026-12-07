import {config,requireConfig} from "./config.js";

function headers(accessToken){
  const apiKey=config.supabase.publishableKey||process.env.SUPABASE_SERVICE_TOKEN;
  requireConfig(apiKey,"SUPABASE_PUBLISHABLE_KEY or SUPABASE_SERVICE_TOKEN is not configured");
  const useUser=Boolean(accessToken);
  return {apikey:apiKey,Authorization:`Bearer ${useUser?accessToken:(process.env.SUPABASE_SERVICE_TOKEN||apiKey)}`,"Content-Type":"application/json",Prefer:"return=representation"};
}
export async function supabaseRequest(path,{method="GET",body,accessToken,prefer}={}){
  const url=requireConfig(config.supabase.url,"SUPABASE_URL is not configured");
  const h=headers(accessToken);if(prefer)h.Prefer=prefer;
  let response;
  try{
    response=await fetch(`${url.replace(/\/$/,"")}/rest/v1/${path}`,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});
  }catch(error){
    const wrapped=new Error("Supabase connection failed");
    wrapped.status=502;
    wrapped.cause=error;
    throw wrapped;
  }
  const text=await response.text();let data={};try{data=text?JSON.parse(text):{};}catch{data={raw:text};}
  if(!response.ok)throw new Error(data?.message||data?.error_description||data?.hint||`Supabase request failed (${response.status})`);
  return data;
}
function authError(message,status){return Object.assign(new Error(message),{status});}
export async function getAuthenticatedUser(accessToken){
  if(!accessToken)throw authError("Authentication required",401);
  const url=requireConfig(config.supabase.url,"SUPABASE_URL is not configured");
  const key=requireConfig(config.supabase.publishableKey,"SUPABASE_PUBLISHABLE_KEY is not configured");
  const r=await fetch(`${url.replace(/\/$/,"")}/auth/v1/user`,{headers:{apikey:key,Authorization:`Bearer ${accessToken}`}});
  if(r.status===401||r.status===403)throw authError("Invalid or expired Supabase session",401);
  if(!r.ok)throw authError("Authentication provider unavailable",502);
  return r.json();
}
export function bearerToken(req){const value=req.headers?.authorization||"";return value.startsWith("Bearer ")?value.slice(7):"";}
