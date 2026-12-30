import {encodeBase64} from "jsr:@std/encoding@1/base64";
import {createClient} from "npm:@supabase/supabase-js@2";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
Deno.serve(async req=>{
 const origin=req.headers.get("origin")||"";
 const allowed=["https://randaczech.com","https://www.randaczech.com"].includes(origin);
 const headers={"Access-Control-Allow-Origin":allowed?origin:"https://randaczech.com","Cache-Control":"no-store",Vary:"Origin"};
 const reply=(status:number,obj:unknown={ok:false})=>Response.json(obj,{status,headers});
 if(req.method!=="POST")return reply(405);
 try{
  if(req.headers.has("x-worker-key")){
   const key=Deno.env.get("SUPPORT_WORKER_KEY");
   if(!key||key.length<40||req.headers.get("x-worker-key")!==key)return reply(403);
   const {op,job,ticket}=await req.json();
   if(!["claim","ack"].includes(op))return reply(400);
   const {data,error}=await db.rpc("studio_queue",{op,job,ticket});
   return error?reply(503):reply(200,{value:data});
  }
  if(!allowed||Number(req.headers.get("content-length"))>5400000)return reply(400);
  const form=await req.formData(),job=String(form.get("job"));
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(job))return reply(400);
  const file=form.get("attachment");
  form.delete("attachment");
  let image=null;
  if(file instanceof File&&file.size){
   if(file.size>5242880||!/^image\/(png|jpeg|webp|gif|avif|heic|heif|bmp)$/.test(file.type))return reply(400);
   image={type:file.type,bytes:encodeBase64(await file.arrayBuffer())};
  }
  const verified=await fetch("https://randaczech.com/api/support",{method:"POST",body:form,signal:AbortSignal.timeout(10000)});
  if(!verified.ok||!(await verified.json()).ok)return reply(verified.status===403?403:503);
  const {data,error}=await db.rpc("studio_queue",{op:"put",job,data:{email:form.get("email"),message:form.get("message"),game:form.get("Game"),image}});
  return error||data!==true?reply(503):reply(202,{ok:true});
 }catch{return reply(503)}
});
