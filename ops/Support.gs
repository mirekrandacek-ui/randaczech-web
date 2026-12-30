// Install a single five-minute time trigger for deliverSupport in the studio account.
function deliverSupport(){
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(1000))return;
 try {
  const props=PropertiesService.getScriptProperties();
  const url=props.getProperty('QUEUE_URL'),key=props.getProperty('SUPPORT_WORKER_KEY');
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/studio-support$/.test(url)||!key||key.length<40)throw Error('Missing configuration');
  function rpc(body){
   return JSON.parse(UrlFetchApp.fetch(url,{method:'post',headers:{'x-worker-key':key},contentType:'application/json',payload:JSON.stringify(body),followRedirects:false}).getContentText()).value;
  }
  for(let n=0;n<5&&MailApp.getRemainingDailyQuota()>0;n++){
   const j=rpc({op:'claim'});
   if(!j)return;
   const p=j.payload,marker='sent_'+j.id;
   if(!props.getProperty(marker)){
    const mail={to:'randaczechstudio@gmail.com',replyTo:p.email.trim(),subject:'Support – '+p.game+' ['+j.id.slice(0,8)+']',body:p.email+'\n\n'+p.message};
    if(p.image)mail.attachments=[Utilities.newBlob(Utilities.base64Decode(p.image.bytes),p.image.type,'screenshot.'+p.image.type.split('/')[1])];
    MailApp.sendEmail(mail);
    props.setProperty(marker,'1');
   }
   if(!rpc({op:'ack',job:j.id,ticket:j.lease}))throw Error('Queue acknowledgement failed');
   props.deleteProperty(marker);
  }
 } finally {lock.releaseLock()}
}
