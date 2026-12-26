-- ข้อมูลบริษัทที่กรอกในแอป (หน้า บริษัท ใช้โดย company.js) เห็นได้เฉพาะเจ้าของบัญชี
-- แยกจากตาราง companies เพราะตารางนั้นถูกชีตเขียนทับทุกครั้งที่ซิงก์
-- เพิ่มตารางใหม่อย่างเดียว ไม่แตะตารางเดิม
create table public.company_profiles (
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  company_id text not null references public.companies(company_id) on delete cascade,
  vat_registered boolean,          -- null = ยังไม่ระบุ แอปจะดูจากงาน ภ.พ.30 แทน
  vat_date date,
  business_type text check (length(business_type) <= 300),
  registered_on date,
  contact_name text check (length(contact_name) <= 200),
  contact_phone text check (length(contact_phone) <= 200),
  contact_email text check (length(contact_email) <= 200),
  note text check (length(note) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (user_id, company_id)
);
create index company_profiles_company_idx on public.company_profiles (company_id);

alter table public.company_profiles enable row level security;
revoke all on public.company_profiles from anon, authenticated;
grant select, insert, update on public.company_profiles to authenticated;

create policy "own profiles read" on public.company_profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "own profiles insert" on public.company_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own profiles update" on public.company_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
