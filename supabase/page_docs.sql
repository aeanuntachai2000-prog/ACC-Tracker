-- ข้อมูลหน้า "ภาษีมูลค่าเพิ่ม" และ "แพลตฟอร์ม" (ใช้โดย cloud.js) เอกสารละบริษัท เห็นได้เฉพาะเจ้าของบัญชี
-- รันครั้งเดียวก่อนใช้งาน เพิ่มตารางใหม่อย่างเดียว ไม่แตะตารางเดิม
-- ใช้ json ไม่ใช่ jsonb เพื่อเก็บลำดับคีย์เดิม
create table public.page_docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  page text not null check (page in ('vat','platform')),
  key text not null check (length(key) between 1 and 200),
  data json not null,
  rev bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, page, key)
);

-- สำเนาก่อนถูกเขียนทับ: auto = วันละชุด เก็บ 5 ชุดล่าสุด, conflict = ชุดที่ผู้ใช้ไม่เลือก เก็บไว้ตลอด
create table public.page_docs_history (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  page text not null check (page in ('vat','platform')),
  key text not null check (length(key) between 1 and 200),
  data json not null,
  rev bigint,
  reason text not null default 'conflict' check (reason in ('auto','conflict')),
  saved_at timestamptz not null default now()
);
create index page_docs_history_doc_idx on public.page_docs_history (user_id, page, key, saved_at desc);

alter table public.page_docs enable row level security;
alter table public.page_docs_history enable row level security;
revoke all on public.page_docs, public.page_docs_history from anon, authenticated;
grant select, insert, update on public.page_docs to authenticated;
grant select, insert on public.page_docs_history to authenticated;

create policy "own docs read" on public.page_docs for select to authenticated using ((select auth.uid()) = user_id);
create policy "own docs insert" on public.page_docs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own docs update" on public.page_docs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own history read" on public.page_docs_history for select to authenticated using ((select auth.uid()) = user_id);
create policy "own history insert" on public.page_docs_history for insert to authenticated with check ((select auth.uid()) = user_id and reason = 'conflict');

create function public.page_docs_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then new.rev := 1; return new; end if;
  new.rev := old.rev + 1;
  if new.data::text is distinct from old.data::text and not exists (
    select 1 from public.page_docs_history h
    where h.user_id = old.user_id and h.page = old.page and h.key = old.key
      and h.reason = 'auto' and h.saved_at > now() - interval '1 day'
  ) then
    insert into public.page_docs_history (user_id, page, key, data, rev, reason)
      values (old.user_id, old.page, old.key, old.data, old.rev, 'auto');
    delete from public.page_docs_history where id in (
      select h.id from public.page_docs_history h
      where h.user_id = old.user_id and h.page = old.page and h.key = old.key and h.reason = 'auto'
      order by h.saved_at desc, h.id desc offset 5);
  end if;
  return new;
end $$;
revoke all on function public.page_docs_before_write() from public, anon, authenticated;
create trigger page_docs_before_write before insert or update on public.page_docs
  for each row execute function public.page_docs_before_write();
