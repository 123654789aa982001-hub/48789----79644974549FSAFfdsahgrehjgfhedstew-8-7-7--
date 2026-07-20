-- ============================================================================
-- شغّل الكود ده مرة واحدة بس، من داخل مشروع Supabase بتاعك:
-- Supabase Dashboard → SQL Editor → New Query → الصق الكود ده → Run
-- ============================================================================

-- 1) إنشاء جدول تخزين بيانات اللوحة
create table if not exists public.dashboard_data (
    id text primary key,
    payload jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
);

-- 2) تفعيل الحماية على مستوى الصفوف (RLS)
-- بدون الخطوة دي، أي حد عنده الـ anon key (وهو مكشوف في كود أي موقع بطبيعته)
-- يقدر يقرأ ويعدل الجدول مباشرة من غير ما يمر بتسجيل الدخول خالص.
alter table public.dashboard_data enable row level security;

-- 3) السماح فقط للمستخدمين المسجلين دخولهم (authenticated) بالقراءة
create policy "authenticated users can read dashboard data"
on public.dashboard_data
for select
to authenticated
using (true);

-- 4) السماح فقط للمستخدمين المسجلين دخولهم بالإضافة
create policy "authenticated users can insert dashboard data"
on public.dashboard_data
for insert
to authenticated
with check (true);

-- 5) السماح فقط للمستخدمين المسجلين دخولهم بالتعديل
create policy "authenticated users can update dashboard data"
on public.dashboard_data
for update
to authenticated
using (true)
with check (true);

-- ملحوظة: مفيش policy للحذف (delete) عمداً — الموقع بيستخدم upsert بس،
-- فمفيش داعي إن أي حد (حتى المسجل دخوله) يقدر يمسح الصف الأساسي بالكامل.
