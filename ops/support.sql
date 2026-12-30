begin;
create schema if not exists support_private;
revoke all on schema support_private from public, anon, authenticated;
create table support_private.jobs (
 id uuid primary key, created timestamptz default now(), available timestamptz default now(),
 attempts int default 0, lease uuid, payload jsonb, done boolean default false
);
alter table support_private.jobs enable row level security;
create function public.studio_queue(op text, job uuid default null, ticket uuid default null, data jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rec support_private.jobs;
begin
 if op='put' then
  perform pg_advisory_xact_lock(7389264);
  if exists(select from support_private.jobs where id=job) then return 'true'; end if;
  if (select count(*) from support_private.jobs where not done)>=100
    or (select count(*) from support_private.jobs where created>now()-interval '24 hours')>=90
    or (select coalesce(sum(octet_length(payload::text)),0) from support_private.jobs)+octet_length(data::text)>40000000 then return 'false'; end if;
  insert into support_private.jobs(id,payload) values(job,data);
  return 'true';
 elsif op='claim' then
  delete from support_private.jobs where done and created<now()-interval '2 days';
  update support_private.jobs set available=now()+interval '10 minutes',attempts=attempts+1,lease=gen_random_uuid()
    where id=(select id from support_private.jobs where not done and available<=now() order by created limit 1 for update skip locked)
    returning * into rec;
  return to_jsonb(rec);
 elsif op='ack' then
  update support_private.jobs set payload=null,done=true,lease=null where id=job and lease=ticket;
  return to_jsonb(found);
 end if;
 raise exception 'unknown operation';
end $$;
revoke all on function public.studio_queue(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.studio_queue(text,uuid,uuid,jsonb) to service_role;
commit;
