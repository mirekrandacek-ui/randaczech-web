// Vercel Node.js function. Never forward the Turnstile token to FormSubmit.
export default {
  async fetch(req) {
    const reply = status => Response.json({ok:status===200},{status,headers:{'Cache-Control':'no-store'}});
    if (req.method !== 'POST') return reply(405);
    const secret = process.env.TURNSTILE_SECRET_KEY;
    if (!secret) return reply(503);
    const form = await req.formData().catch(()=>null);
    if (!form) return reply(400);
    const field = key => typeof form.get(key)==='string' ? form.get(key).trim() : '';
    const token = field('cf-turnstile-response');
    if (!token || token.length>2048 || form.get('_honey')) return reply(403);
    const email=field('email'), message=field('message'), game=field('Game');
    const file=form.get('attachment');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 ||
        !message || message.length>4000 ||
        !['Block Crumble: Puzzle','Země Město','DartScore Pro'].includes(game)) return reply(400);
    if (file?.size && (file.size>4194304 || !/^image\/(jpeg|png|webp|gif|avif|heic|heif|bmp)$/i.test(file.type))) return reply(400);
    try {
      const check=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
        method:'POST',body:new URLSearchParams({secret,response:token}),signal:AbortSignal.timeout(8000)
      });
      if (!check.ok) return reply(503);
      const result=await check.json();
      if (!result.success || result.action!=='support' ||
          !['randaczech.com','www.randaczech.com'].includes(result.hostname)) return reply(403);
      const next='https://randaczech.com/support/?sent=1';
      const body=new FormData();
      for (const [k,v] of Object.entries({email,message,Game:game,Language:field('Language')==='cs'?'cs':'en',
          _subject:'Support form - RandaCzech Studio',_template:'table',_captcha:'false',_next:next})) body.set(k,v);
      if (file?.size) body.set('attachment',file,'screenshot.'+file.type.split('/')[1]);
      const sent=await fetch('https://formsubmit.co/ajax/randaczechstudio@gmail.com',{
        method:'POST',body,redirect:'manual',signal:AbortSignal.timeout(20000),
        headers:{Accept:'application/json',Origin:'https://randaczech.com',Referer:'https://randaczech.com/support/'}
      });
      const receipt=await sent.json().catch(()=>null);
      const accepted=sent.ok && (receipt?.success===true || receipt?.success==='true');
      if(!accepted) console.warn('Support delivery rejected',sent.status,receipt?'json':'non-json');
      return reply(accepted?200:502);
    } catch (e) { console.warn('Support service unavailable',e.name); return reply(502); }
  }
};
