-- Kịch bản khởi tạo và nâng cấp an toàn (idempotent) cho Supabase PostgreSQL.
-- Có thể chạy trên project mới hoặc chạy lại trên project đã có dữ liệu mà không làm mất bản ghi cũ.
begin;

create table if not exists public.reminder_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  channel text not null check (channel in ('Teams','Slack')),
  repeat_mode text not null check (repeat_mode in ('daily','weekly')),
  weekdays smallint[] not null default '{}',
  remind_at time not null check (remind_at < time '24:00'),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id,id),
  check (weekdays <@ array[1,2,3,4,5,6,7]::smallint[]
    and ((repeat_mode = 'daily' and cardinality(weekdays) = 0)
      or (repeat_mode = 'weekly' and cardinality(weekdays) between 1 and 7)))
);

create table if not exists public.reminder_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  rule_id uuid not null,
  scheduled_at timestamptz not null,
  channel text not null check (channel in ('Teams','Slack')),
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  unique (user_id,id),
  unique (rule_id,scheduled_at),
  foreign key (user_id,rule_id) references public.reminder_rules(user_id,id) on delete cascade,
  check (confirmed_at is null or (cancelled_at is null and confirmed_at >= scheduled_at))
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_key text not null,
  locale text not null default 'vi' check (locale in ('vi','ja')),
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  disabled_at timestamptz,
  unique (user_id,id)
);

-- Nâng cấp an toàn nếu bảng push_subscriptions được tạo từ phiên bản schema cũ.
alter table public.push_subscriptions
  add column if not exists locale text not null default 'vi' check (locale in ('vi','ja'));
alter table public.push_subscriptions
  add column if not exists user_agent text;
alter table public.push_subscriptions
  add column if not exists updated_at timestamptz not null default now();
alter table public.push_subscriptions
  drop constraint if exists push_subscriptions_endpoint_key;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.push_subscriptions'::regclass
      and conname = 'push_subscriptions_user_endpoint_key'
  ) then
    alter table public.push_subscriptions
      add constraint push_subscriptions_user_endpoint_key unique (user_id,endpoint);
  end if;
end $$;

-- Tại một thời điểm, một endpoint trình duyệt chỉ thuộc tối đa một đăng ký đang hoạt động.
create unique index if not exists push_subscriptions_active_endpoint
  on public.push_subscriptions(endpoint) where disabled_at is null;

-- Hai khóa ngoại ghép bảo đảm lượt nhắc và thiết bị thuộc cùng tài khoản.
create table if not exists public.push_deliveries (
  user_id uuid not null,
  occurrence_id uuid not null,
  subscription_id uuid not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_attempt_at timestamptz,
  sent_at timestamptz,
  last_error text,
  primary key (occurrence_id,subscription_id),
  foreign key (user_id,occurrence_id) references public.reminder_occurrences(user_id,id) on delete cascade,
  foreign key (user_id,subscription_id) references public.push_subscriptions(user_id,id) on delete cascade,
  check ((status = 'sent') = (sent_at is not null))
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (btrim(title) <> ''),
  due_at timestamptz not null,
  subject_name text,
  note text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id,id)
);

create table if not exists public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  event_type text not null,
  points_delta smallint not null,
  occurrence_id uuid,
  task_id uuid,
  created_at timestamptz not null default now(),
  foreign key (user_id,occurrence_id) references public.reminder_occurrences(user_id,id) on delete cascade,
  foreign key (user_id,task_id) references public.tasks(user_id,id) on delete cascade,
  unique (occurrence_id),
  check (
    (event_type = 'reminder_confirmed' and occurrence_id is not null and task_id is null and points_delta = 10)
    or (event_type = 'task_completed' and task_id is not null and occurrence_id is null and points_delta = 20)
    or (event_type = 'task_reopened' and task_id is not null and occurrence_id is null and points_delta = -20)
  )
);

create table if not exists public.user_badges (
  user_id uuid not null references auth.users on delete cascade,
  badge_code text not null check (badge_code in ('check_streak_7','early_tasks_5')),
  earned_at timestamptz not null default now(),
  primary key (user_id,badge_code)
);

create index if not exists xp_events_week on public.xp_events(user_id,created_at);
create index if not exists occurrences_due on public.reminder_occurrences(scheduled_at) where cancelled_at is null;
create index if not exists occurrences_user_schedule on public.reminder_occurrences(user_id,scheduled_at) where cancelled_at is null;
create index if not exists tasks_user_due on public.tasks(user_id,due_at) where deleted_at is null;

-- Thiết lập lại RLS và phân quyền cột tối thiểu cho phía trình duyệt.
do $$
declare
  t text;
begin
  foreach t in array array['reminder_rules','reminder_occurrences','push_subscriptions',
      'push_deliveries','tasks','xp_events','user_badges'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant all on public.%I to service_role',t);
    execute format('drop policy if exists read_own on public.%I',t);
    execute format('drop policy if exists insert_own on public.%I',t);
    execute format('drop policy if exists update_own on public.%I',t);
  end loop;

  foreach t in array array['reminder_rules','reminder_occurrences','tasks','xp_events','user_badges'] loop
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy read_own on public.%I for select to authenticated using (user_id = (select auth.uid()))',t);
  end loop;

  foreach t in array array['reminder_rules','tasks'] loop
    execute format('create policy insert_own on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',t);
    execute format('create policy update_own on public.%I for update to authenticated using (user_id = (select auth.uid()) and deleted_at is null) with check (user_id = (select auth.uid()))',t);
  end loop;
end $$;

grant insert(channel,repeat_mode,weekdays,remind_at,enabled),
      update(channel,repeat_mode,weekdays,remind_at,enabled) on public.reminder_rules to authenticated;
grant insert(title,due_at,subject_name,note),
      update(title,due_at,subject_name,note) on public.tasks to authenticated;

-- Tính thời điểm nhắc kế tiếp theo giờ Việt Nam (Asia/Ho_Chi_Minh) với thứ ISO 1..7 (Thứ Hai..Chủ Nhật).
alter table public.reminder_rules add column if not exists content text check(length(content)<=300),
  add column if not exists study_weeks date[], add column if not exists starts_on date, add column if not exists ends_on date;
alter table public.reminder_rules drop constraint if exists reminder_date_range;
alter table public.reminder_rules add constraint reminder_date_range check(ends_on is null or starts_on is not null and starts_on<=ends_on);
grant insert(study_weeks,content,starts_on,ends_on), update(content,starts_on,ends_on) on public.reminder_rules to authenticated;
alter table public.reminder_occurrences add column if not exists content text;
alter table public.reminder_rules add column if not exists channels text[];
alter table public.reminder_occurrences add column if not exists channels text[];
grant insert(channels),update(channels) on public.reminder_rules to authenticated;

create or replace function public.channel_set(names text[]) returns text[]
language sql immutable set search_path='' as $$ select array(select distinct n from unnest(names) n order by n) $$;
alter table public.reminder_rules drop constraint if exists rule_channels_valid;
alter table public.reminder_rules add constraint rule_channels_valid check(channels is null or
  (cardinality(channels)>0 and cardinality(channels)=cardinality(public.channel_set(channels))
   and channel=channels[1] and array_position(channels,null) is null and array_position(channels,'') is null));

create or replace function public.validate_task_dates() returns trigger language plpgsql set search_path='' as $$ begin
  if new.due_at <= now() and (tg_op='INSERT' or new.due_at is distinct from old.due_at) then
    raise exception 'past_deadline' using errcode='23514';
  end if;
  return new;
end $$;
drop trigger if exists validate_task_dates on public.tasks;
create trigger validate_task_dates before insert or update of due_at on public.tasks
for each row execute function public.validate_task_dates();

create or replace function public.compute_next_occurrence(
  p_repeat_mode text,
  p_weekdays smallint[],
  p_remind_at time,
  p_after timestamptz default now()
) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  v_base_date date := (p_after at time zone 'Asia/Ho_Chi_Minh')::date;
  v_offset integer;
  v_candidate_date date;
  v_isodow smallint;
  v_candidate_ts timestamptz;
begin
  for v_offset in 0..7 loop
    v_candidate_date := v_base_date + v_offset;
    v_isodow := extract(isodow from v_candidate_date)::smallint;
    if p_repeat_mode = 'daily' or v_isodow = any(p_weekdays) then
      v_candidate_ts := ((v_candidate_date + p_remind_at) at time zone 'Asia/Ho_Chi_Minh');
      if v_candidate_ts > p_after then
        return v_candidate_ts;
      end if;
    end if;
  end loop;
  return null;
end $$;

create or replace function public.next_rule_time(mode text, days smallint[], reminder time, cursor_at timestamptz, starts date, ends date)
returns timestamptz language sql stable set search_path='' as $$
  select t from public.compute_next_occurrence(mode,days,reminder,
    greatest(cursor_at,(starts::timestamp at time zone 'Asia/Ho_Chi_Minh')-interval '1 microsecond')) t
  where ends is null or (t at time zone 'Asia/Ho_Chi_Minh')::date<=ends
$$;
revoke all on function public.next_rule_time(text,smallint[],time,timestamptz,date,date) from public,anon,authenticated;

-- Với lịch học, chỉ xét những tuần có lớp, kể cả khi tuần kế tiếp cách xa hiện tại.
create or replace function public.next_rule_time(mode text, days smallint[], reminder time, cursor_at timestamptz, starts date, ends date, weeks date[])
returns timestamptz language plpgsql stable set search_path='' as $$
begin
  if weeks is null then
    return public.next_rule_time(mode,days,reminder,cursor_at,starts,ends);
  end if;
  return (
    select min(slot) from unnest(weeks) w
    cross join generate_series(0,6) d
    cross join lateral (select ((w+d)+reminder) at time zone 'Asia/Ho_Chi_Minh' as slot) t
    where slot>cursor_at and (starts is null or w+d>=starts) and (ends is null or w+d<=ends)
      and (mode='daily' or extract(isodow from w+d)::int=any(days))
  );
end $$;
revoke all on function public.next_rule_time(text,smallint[],time,timestamptz,date,date,date[]) from public,anon,authenticated;

-- Khi tạo, sửa hoặc xóa mềm lịch nhắc: hủy các lượt tương lai chưa xác nhận và sinh ngay lượt nhắc kế tiếp.
create or replace function public.sync_rule_occurrences() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_next timestamptz;
begin
  if tg_op = 'UPDATE' and new is distinct from old then
    update public.reminder_occurrences
      set cancelled_at = now()
      where rule_id = new.id
        and (new.deleted_at is not null or scheduled_at > now()
          or (new.remind_at is distinct from old.remind_at
            and scheduled_at >= (date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')))
        and cancelled_at is null
        and confirmed_at is null;
  end if;

  if new.deleted_at is null and new.enabled then
    v_next := public.next_rule_time(new.repeat_mode,new.weekdays,new.remind_at,now(),new.starts_on,new.ends_on,new.study_weeks);
    if v_next is not null then
      insert into public.reminder_occurrences(user_id,rule_id,scheduled_at,channel,content,channels)
      values (new.user_id,new.id,v_next,new.channel,new.content,new.channels)
      on conflict (rule_id,scheduled_at) do update
        set cancelled_at = null,
            channel = excluded.channel, content=excluded.content,channels=excluded.channels
        where public.reminder_occurrences.confirmed_at is null;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists rule_changed on public.reminder_rules;
drop function if exists public.cancel_future_reminders();

create trigger rule_changed
  after insert or update on public.reminder_rules
  for each row execute function public.sync_rule_occurrences();

-- Bổ sung trước các lượt nhắc trong khoảng p_horizon cho toàn hệ thống (dùng bởi tác vụ định kỳ phía máy chủ).
create or replace function public.enqueue_upcoming_occurrences(
  p_horizon interval default interval '36 hours'
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_cursor timestamptz;
  v_limit timestamptz := now() + p_horizon;
  v_next timestamptz;
  v_inserted integer := 0;
  v_rows integer;
begin
  for r in
    select id, user_id, channel, repeat_mode, weekdays, remind_at, starts_on, ends_on, study_weeks, content, channels
    from public.reminder_rules
    where deleted_at is null and enabled
    for share
  loop
    select greatest(
      now() - interval '1 minute',
      coalesce(max(scheduled_at), now() - interval '1 minute')
    ) into v_cursor
    from public.reminder_occurrences
    where rule_id = r.id and cancelled_at is null;

    loop
      v_next := public.next_rule_time(r.repeat_mode,r.weekdays,r.remind_at,v_cursor,r.starts_on,r.ends_on,r.study_weeks);
      exit when v_next is null or v_next > v_limit;
      insert into public.reminder_occurrences(user_id,rule_id,scheduled_at,channel,content,channels)
      values (r.user_id,r.id,v_next,r.channel,r.content,r.channels)
      on conflict (rule_id,scheduled_at) do update
        set cancelled_at=null, channel=excluded.channel, content=excluded.content,channels=excluded.channels
        where public.reminder_occurrences.cancelled_at is not null
          and public.reminder_occurrences.confirmed_at is null;
      get diagnostics v_rows = row_count;
      v_inserted := v_inserted + v_rows;
      v_cursor := v_next;
    end loop;
  end loop;
  return v_inserted;
end $$;

-- Đảm bảo tài khoản đang đăng nhập luôn có lượt nhắc kế tiếp (hữu ích cả khi chạy local chưa bật Cron).
create or replace function public.refresh_my_occurrences() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r record;
  v_next timestamptz;
begin
  if uid is null then raise exception 'Cần đăng nhập'; end if;
  for r in
    select id, channel, repeat_mode, weekdays, remind_at, starts_on, ends_on, study_weeks, content, channels
    from public.reminder_rules
    where user_id = uid and deleted_at is null and enabled
  loop
    if not exists (
      select 1 from public.reminder_occurrences
      where user_id = uid and rule_id = r.id and cancelled_at is null and scheduled_at > now()
    ) then
      v_next := public.next_rule_time(r.repeat_mode,r.weekdays,r.remind_at,now(),r.starts_on,r.ends_on,r.study_weeks);
      if v_next is not null then
        insert into public.reminder_occurrences(user_id,rule_id,scheduled_at,channel,content,channels)
        values (uid,r.id,v_next,r.channel,r.content,r.channels)
        on conflict (rule_id,scheduled_at) do update
        set cancelled_at=null, channel=excluded.channel, content=excluded.content,channels=excluded.channels
        where public.reminder_occurrences.cancelled_at is not null
          and public.reminder_occurrences.confirmed_at is null;
      end if;
    end if;
  end loop;
end $$;

-- Xóa mềm lịch nhắc của người dùng hiện tại; trigger rule_changed sẽ tự hủy các lượt nhắc tương lai.
create or replace function public.delete_reminder_rule(p_rule_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Cần đăng nhập'; end if;
  update public.reminder_rules
    set deleted_at = now(),
        enabled = false
    where user_id = uid and id = p_rule_id and deleted_at is null;
end $$;

-- Xóa mềm nhiệm vụ của người dùng hiện tại.
create or replace function public.delete_task(p_task_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Cần đăng nhập'; end if;
  update public.tasks
    set deleted_at = now()
    where user_id = uid and id = p_task_id and deleted_at is null;
end $$;

-- Đăng ký hoặc kích hoạt lại Web Push cho thiết bị hiện tại; nếu endpoint từng gắn với tài khoản khác trên cùng trình duyệt thì vô hiệu hóa bản cũ trước.
create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth_key text,
  p_locale text default 'vi',
  p_user_agent text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_id uuid;
  v_locale text := case when p_locale = 'ja' then 'ja' else 'vi' end;
begin
  if uid is null then raise exception 'Cần đăng nhập'; end if;
  if coalesce(btrim(p_endpoint),'') = '' or coalesce(btrim(p_p256dh),'') = '' or coalesce(btrim(p_auth_key),'') = '' then
    raise exception 'Thiếu thông tin đăng ký thiết bị';
  end if;

  if p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' then
    raise exception 'Endpoint Web Push không được hỗ trợ';
  end if;
  update public.push_subscriptions
    set disabled_at = now(),
        updated_at = now()
    where endpoint = p_endpoint
      and user_id <> uid
      and disabled_at is null;

  insert into public.push_subscriptions(user_id,endpoint,p256dh,auth_key,locale,user_agent,updated_at,disabled_at)
  values (uid,p_endpoint,p_p256dh,p_auth_key,v_locale,p_user_agent,now(),null)
  on conflict (user_id,endpoint) do update
    set p256dh = excluded.p256dh,
        auth_key = excluded.auth_key,
        locale = excluded.locale,
        user_agent = coalesce(excluded.user_agent,public.push_subscriptions.user_agent),
        updated_at = now(),
        disabled_at = null
  returning id into v_id;

  return v_id;
end $$;

-- Chỉ tắt nhận thông báo trên đúng thiết bị hiện tại, giữ nguyên lịch nhắc và các thiết bị khác.
create or replace function public.disable_push_subscription(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Cần đăng nhập'; end if;
  update public.push_subscriptions
    set disabled_at = now(),
        updated_at = now()
    where user_id = uid
      and endpoint = p_endpoint
      and disabled_at is null;
end $$;

create or replace function public.get_push_subscription_status(p_endpoint text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or coalesce(btrim(p_endpoint),'') = '' then
    return false;
  end if;
  return exists (
    select 1 from public.push_subscriptions
    where user_id = uid and endpoint = p_endpoint and disabled_at is null
  );
end $$;

create or replace function public.set_push_subscription_locale(p_endpoint text, p_locale text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_locale text := case when p_locale = 'ja' then 'ja' else 'vi' end;
begin
  if uid is null or coalesce(btrim(p_endpoint),'') = '' then return; end if;
  update public.push_subscriptions
    set locale = v_locale,
        updated_at = now()
    where user_id = uid and endpoint = p_endpoint and disabled_at is null;
end $$;

drop function if exists public.confirm_reminder(uuid);

-- Khóa theo người dùng để hai lần bấm đồng thời chỉ cộng +10 EXP đúng một lần và xét đủ điều kiện trao huy hiệu.
create function public.confirm_reminder(p_occurrence_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_occ record;
  v_rule record;
  v_now timestamptz := now();
  v_next timestamptz;
  v_badge_rows integer := 0;
begin
  if uid is null then raise exception 'Cần đăng nhập'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));

  select id, rule_id, scheduled_at, confirmed_at, cancelled_at
    into v_occ
    from public.reminder_occurrences
    where user_id = uid and id = p_occurrence_id;

  if not found or v_occ.cancelled_at is not null then
    raise exception 'Không tìm thấy lượt nhắc hợp lệ';
  end if;

  if v_occ.confirmed_at is not null then
    return jsonb_build_object(
      'alreadyConfirmed', true,
      'confirmedAt', v_occ.confirmed_at,
      'pointsDelta', 0,
      'badgeEarned', false
    );
  end if;

  if v_occ.scheduled_at > v_now then
    raise exception 'Chưa đến giờ xác nhận lượt nhắc này';
  end if;

  update public.reminder_occurrences
    set confirmed_at = v_now
    where user_id = uid and id = p_occurrence_id and confirmed_at is null;

  insert into public.xp_events(user_id,event_type,points_delta,occurrence_id)
    values (uid,'reminder_confirmed',10,p_occurrence_id);

  -- Mỗi ngày phải có lượt nhắc và tất cả lượt còn hiệu lực đều được xác nhận ngay trong ngày đó theo giờ Việt Nam.
  with days as (
    select (scheduled_at at time zone 'Asia/Ho_Chi_Minh')::date as day
    from public.reminder_occurrences
    where user_id = uid and cancelled_at is null and scheduled_at < (((v_now at time zone 'Asia/Ho_Chi_Minh')::date + 1) at time zone 'Asia/Ho_Chi_Minh')
    group by 1
    having bool_and(confirmed_at is not null and
      (confirmed_at at time zone 'Asia/Ho_Chi_Minh')::date =
      (scheduled_at at time zone 'Asia/Ho_Chi_Minh')::date)
  ), streaks as (
    select day - (row_number() over (order by day))::integer as start_group from days
  )
  insert into public.user_badges(user_id,badge_code)
    select uid,'check_streak_7' where exists
      (select 1 from streaks group by start_group having count(*) >= 7)
    on conflict do nothing;
  get diagnostics v_badge_rows = row_count;

  -- Sinh sẵn lượt nhắc kế tiếp cho lịch tương ứng nếu lịch vẫn đang bật.
  select id, channel, repeat_mode, weekdays, remind_at, starts_on, ends_on, study_weeks, content, channels
    into v_rule
    from public.reminder_rules
    where user_id = uid and id = v_occ.rule_id and deleted_at is null and enabled for share;

  if found then
    v_next := public.next_rule_time(
      v_rule.repeat_mode,
      v_rule.weekdays,
      v_rule.remind_at,
      greatest(v_occ.scheduled_at, v_now), v_rule.starts_on, v_rule.ends_on, v_rule.study_weeks
    );
    if v_next is not null then
      insert into public.reminder_occurrences(user_id,rule_id,scheduled_at,channel,content,channels)
      values (uid,v_rule.id,v_next,v_rule.channel,v_rule.content,v_rule.channels)
      on conflict (rule_id,scheduled_at) do update
        set cancelled_at=null, channel=excluded.channel, content=excluded.content,channels=excluded.channels
        where public.reminder_occurrences.cancelled_at is not null
          and public.reminder_occurrences.confirmed_at is null;
    end if;
  end if;

  return jsonb_build_object(
    'alreadyConfirmed', false,
    'confirmedAt', v_now,
    'pointsDelta', 10,
    'badgeEarned', v_badge_rows > 0
  );
end $$;

drop function if exists public.set_task_completed(uuid,boolean);

create function public.set_task_completed(p_task_id uuid, p_completed boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_task record;
  v_now timestamptz := now();
  v_delta integer := case when p_completed then 20 else -20 end;
  v_badge_rows integer := 0;
begin
  if uid is null then raise exception 'Cần đăng nhập'; end if;
  if p_completed is null then raise exception 'Thiếu trạng thái nhiệm vụ'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));

  select id, completed_at
    into v_task
    from public.tasks
    where user_id = uid and id = p_task_id and deleted_at is null;

  if not found then
    raise exception 'Không tìm thấy nhiệm vụ';
  end if;

  if (v_task.completed_at is not null) = p_completed then
    return jsonb_build_object(
      'changed', false,
      'completedAt', v_task.completed_at,
      'pointsDelta', 0,
      'badgeEarned', false
    );
  end if;

  update public.tasks
    set completed_at = case when p_completed then v_now else null end
    where user_id = uid and id = p_task_id and deleted_at is null;

  insert into public.xp_events(user_id,event_type,points_delta,task_id)
    values (
      uid,
      case when p_completed then 'task_completed' else 'task_reopened' end,
      v_delta,
      p_task_id
    );

  if p_completed and (
    select count(*) from public.tasks
    where user_id = uid and deleted_at is null and completed_at < due_at
  ) >= 5 then
    insert into public.user_badges(user_id,badge_code)
      values (uid,'early_tasks_5')
      on conflict do nothing;
    get diagnostics v_badge_rows = row_count;
  end if;

  return jsonb_build_object(
    'changed', true,
    'completedAt', case when p_completed then v_now else null end,
    'pointsDelta', v_delta,
    'badgeEarned', v_badge_rows > 0
  );
end $$;

-- Chỉ nhận các cặp thiết bị/lượt nhắc chưa gửi. Một lần nhận quyền có hiệu lực 5 phút.

alter table public.tasks add column if not exists important boolean not null default false,
  add column if not exists remind_minutes smallint check(remind_minutes in (15,60,1440)),
  add column if not exists notify_at timestamptz;

alter table public.tasks alter column due_at drop not null;
alter table public.tasks drop constraint if exists tasks_notify_by_deadline;
alter table public.tasks add constraint tasks_notify_by_deadline check (notify_at <= due_at);

create or replace function public.update_task_notify_at() returns trigger language plpgsql
set search_path='' as $$ begin
  if new.remind_minutes is not null then
    new.notify_at := new.due_at - make_interval(mins => new.remind_minutes::integer);
  end if;
  return new;
end $$;
drop trigger if exists task_notify_at on public.tasks;
create trigger task_notify_at before insert or update of due_at,remind_minutes on public.tasks
for each row execute function public.update_task_notify_at();
grant insert(important,remind_minutes,notify_at),update(important,remind_minutes,notify_at) on public.tasks to authenticated;
create index if not exists tasks_notify_at on public.tasks(notify_at)
  where completed_at is null and deleted_at is null and notify_at is not null;

-- Giữ lịch sử từng thiết bị và từng mốc nhắc khi người dùng đổi hạn.
create table if not exists public.task_push_deliveries (
  user_id uuid not null, task_id uuid not null, subscription_id uuid not null, notify_at timestamptz not null,
  status text not null check(status in ('pending','sending','sent','failed')),
  attempt_count integer not null, last_attempt_at timestamptz, sent_at timestamptz, last_error text,
  primary key(task_id,subscription_id,notify_at),
  foreign key(user_id,task_id) references public.tasks(user_id,id) on delete cascade,
  foreign key(user_id,subscription_id) references public.push_subscriptions(user_id,id) on delete cascade
);
alter table public.task_push_deliveries enable row level security;
revoke all on public.task_push_deliveries from public,anon,authenticated;
grant all on public.task_push_deliveries to service_role;

-- Giữ nguyên nội dung cũ, áp dụng giới hạn cho bản ghi mới và các lần cập nhật.
alter table public.tasks drop constraint if exists task_text_limits;
alter table public.tasks add constraint task_text_limits check
  (length(title)<=180 and length(subject_name)<=120 and length(note)<=600) not valid;
alter table public.push_subscriptions drop constraint if exists subscription_agent_limit;
alter table public.push_subscriptions add constraint subscription_agent_limit check(length(user_agent)<=512) not valid;

create or replace function public.sorted_days(days smallint[]) returns smallint[]
language sql immutable set search_path='' as $$ select array(select distinct d from unnest(days) d order by d) $$;
-- Tắt bản sao, giữ lượt và EXP lịch sử của từng lịch.
with ranked as (
  select rule.id,
    row_number() over (
      partition by rule.user_id, public.channel_set(coalesce(rule.channels,array[rule.channel])), rule.repeat_mode, rule.remind_at,
        rule.study_weeks, public.sorted_days(rule.weekdays), coalesce(rule.content, ''),
        coalesce(rule.starts_on, '-infinity'::date), coalesce(rule.ends_on, 'infinity'::date)
      order by rule.created_at, rule.id
    ) as position_in_group
  from public.reminder_rules as rule
  where rule.enabled and rule.deleted_at is null
)
update public.reminder_rules as rule
set enabled = false
from ranked
where rule.id = ranked.id and ranked.position_in_group > 1;
drop index if exists public.active_rule_config;
create unique index active_rule_config on public.reminder_rules
  (user_id,public.channel_set(coalesce(channels,array[channel])),repeat_mode,remind_at,coalesce(study_weeks,array[]::date[]),public.sorted_days(weekdays),coalesce(content,''),coalesce(starts_on,'-infinity'::date),coalesce(ends_on,'infinity'::date)) where enabled and deleted_at is null;

drop function if exists public.claim_push_deliveries();
create function public.claim_push_deliveries()
returns table(id uuid, user_id uuid, channel text, content text, scheduled_at timestamptz,
  subscription_id uuid, endpoint text, p256dh text, auth_key text, locale text, attempt integer)
language sql security definer set search_path = '' as $$
  with candidates as (
    select o.id, o.user_id, s.id as sub_id
    from public.reminder_occurrences o
    join public.push_subscriptions s on s.user_id=o.user_id and s.disabled_at is null
    left join public.push_deliveries d on d.occurrence_id=o.id and d.subscription_id=s.id
    where o.cancelled_at is null and o.confirmed_at is null
      and o.scheduled_at between now()-interval '2 hours' and now()
      and (d.status is null or (d.attempt_count < 5 and ((d.status='pending' or (d.status='failed' and d.last_attempt_at < now()-interval '1 minute'))
        or (d.status='sending' and d.last_attempt_at < now()-interval '5 minutes'))))
    order by coalesce(d.attempt_count,0), o.scheduled_at, o.id, s.id limit 20
    for update of o skip locked
  ), claimed as (
    insert into public.push_deliveries as d
      (occurrence_id,user_id,subscription_id,status,attempt_count,last_attempt_at)
    select c.id,c.user_id,c.sub_id,'sending',1,now() from candidates c
    on conflict (occurrence_id,subscription_id) do update set
      status='sending',attempt_count=d.attempt_count+1,last_attempt_at=now()
    where d.attempt_count < 5 and (d.status in ('pending','failed') or
      (d.status='sending' and d.last_attempt_at < now()-interval '5 minutes'))
    returning d.occurrence_id,d.subscription_id,d.attempt_count
  )
  select o.id,o.user_id,coalesce(array_to_string(o.channels,' · '),o.channel),o.content,o.scheduled_at,s.id,s.endpoint,s.p256dh,s.auth_key,s.locale,c.attempt_count
  from claimed c join public.reminder_occurrences o on o.id=c.occurrence_id
  join public.push_subscriptions s on s.id=c.subscription_id;
$$;
revoke all on function public.claim_push_deliveries() from public, anon, authenticated;
grant execute on function public.claim_push_deliveries() to service_role;
create or replace function public.claim_task_deliveries()
returns table(id uuid, user_id uuid, title text, scheduled_at timestamptz,
  subscription_id uuid, endpoint text, p256dh text, auth_key text, locale text, attempt integer)
language sql security definer set search_path = '' as $$
  with candidates as (
    select o.id, o.user_id, s.id as sub_id, o.notify_at
    from public.tasks o
    join public.push_subscriptions s on s.user_id=o.user_id and s.disabled_at is null
    left join public.task_push_deliveries d on d.task_id=o.id and d.subscription_id=s.id and d.notify_at=o.notify_at
    where o.deleted_at is null and o.completed_at is null and (o.due_at is null or o.due_at > now() or o.notify_at = o.due_at)
      and o.notify_at between now()-interval '2 hours' and now()
      and (d.status is null or (d.attempt_count < 5 and ((d.status='pending' or (d.status='failed' and d.last_attempt_at < now()-interval '1 minute'))
        or (d.status='sending' and d.last_attempt_at < now()-interval '5 minutes'))))
    order by coalesce(d.attempt_count,0), o.notify_at, o.id, s.id limit 20
    for update of o skip locked
  ), claimed as (
    insert into public.task_push_deliveries as d
      (task_id,user_id,subscription_id,notify_at,status,attempt_count,last_attempt_at)
    select c.id,c.user_id,c.sub_id,c.notify_at,'sending',1,now() from candidates c
    on conflict (task_id,subscription_id,notify_at) do update set
      status='sending',attempt_count=d.attempt_count+1,last_attempt_at=now()
    where d.attempt_count < 5 and (d.status in ('pending','failed') or
      (d.status='sending' and d.last_attempt_at < now()-interval '5 minutes'))
    returning d.task_id,d.subscription_id,d.attempt_count
  )
  select o.id,o.user_id,o.title,o.notify_at,s.id,s.endpoint,s.p256dh,s.auth_key,s.locale,c.attempt_count
  from claimed c join public.tasks o on o.id=c.task_id
  join public.push_subscriptions s on s.id=c.subscription_id;
$$;
revoke all on function public.claim_task_deliveries() from public, anon, authenticated;
grant execute on function public.claim_task_deliveries() to service_role;

revoke all on function public.compute_next_occurrence(text,smallint[],time,timestamptz) from public, anon, authenticated;
revoke all on function public.sync_rule_occurrences() from public, anon, authenticated;
revoke all on function public.enqueue_upcoming_occurrences(interval) from public, anon, authenticated;
grant execute on function public.enqueue_upcoming_occurrences(interval) to service_role;

revoke all on function
  public.refresh_my_occurrences(),
  public.delete_reminder_rule(uuid),
  public.delete_task(uuid),
  public.upsert_push_subscription(text,text,text,text,text),
  public.disable_push_subscription(text),
  public.get_push_subscription_status(text),
  public.set_push_subscription_locale(text,text),
  public.confirm_reminder(uuid),
  public.set_task_completed(uuid,boolean)
from public, anon, authenticated;

grant execute on function
  public.refresh_my_occurrences(),
  public.delete_reminder_rule(uuid),
  public.delete_task(uuid),
  public.upsert_push_subscription(text,text,text,text,text),
  public.disable_push_subscription(text),
  public.get_push_subscription_status(text),
  public.set_push_subscription_locale(text,text),
  public.confirm_reminder(uuid),
  public.set_task_completed(uuid,boolean)
to authenticated;

-- Tạo sẵn lượt nhắc kế tiếp cho các lịch đã có từ trước (nếu có).
select public.enqueue_upcoming_occurrences();


-- Cho phép tên kênh tự nhập cả trên lịch gốc và bản chụp của từng lượt nhắc.
alter table public.reminder_rules drop constraint if exists reminder_rules_channel_check;
alter table public.reminder_rules add constraint reminder_rules_channel_check
  check(channel=btrim(channel) and length(channel) between 1 and 80);
alter table public.reminder_occurrences drop constraint if exists reminder_occurrences_channel_check;
alter table public.reminder_occurrences add constraint reminder_occurrences_channel_check
  check(channel=btrim(channel) and length(channel) between 1 and 80);

-- Mở rộng một lịch thành nhiều kênh trong cùng giao dịch; lỗi trùng lịch sẽ hoàn tác cả nhóm.
drop function if exists public.edit_reminder_channels(uuid,text[],text,smallint[],time);

create or replace function public.edit_reminder_schedule(p_id uuid, p_channels text[], p_mode text,
  p_days smallint[], p_time time,p_content text,p_start date,p_end date) returns setof public.reminder_rules
language plpgsql security invoker set search_path='' as $$
declare original public.reminder_rules;
begin
  if coalesce(cardinality(p_channels),0)=0 then raise exception 'Thiếu kênh'; end if;
  update public.reminder_rules set channels=p_channels,channel=p_channels[1], repeat_mode=p_mode, weekdays=p_days,
    content=p_content,starts_on=p_start,ends_on=p_end,remind_at=p_time, enabled=true where id=p_id and user_id=auth.uid() and deleted_at is null
    returning * into strict original;
  return next original;
end $$;
revoke all on function public.edit_reminder_schedule(uuid,text[],text,smallint[],time,text,date,date) from public,anon;
grant execute on function public.edit_reminder_schedule(uuid,text[],text,smallint[],time,text,date,date) to authenticated;

create table if not exists public.user_channels (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (name = btrim(name) and length(name) between 1 and 80),
  name_key text generated always as (lower(name)) stored,
  primary key (user_id,name_key)
);
alter table public.user_channels enable row level security;
revoke all on public.user_channels from public,anon,authenticated;
grant select,insert(name) on public.user_channels to authenticated;
drop policy if exists read_own on public.user_channels;
drop policy if exists insert_own on public.user_channels;
create policy read_own on public.user_channels for select to authenticated using (user_id=(select auth.uid()));
create policy insert_own on public.user_channels for insert to authenticated with check (user_id=(select auth.uid()));

-- Tận dụng những tên kênh người dùng đã lưu trước khi có danh sách riêng.
insert into public.user_channels(user_id,name)
select user_id,channel from public.reminder_rules where lower(channel) not in ('teams','slack')
order by created_at,id on conflict do nothing;

create or replace function public.remember_channel(p_name text) returns text
language plpgsql security invoker set search_path='' as $$
declare canonical text;
begin
  insert into public.user_channels(name) values(btrim(p_name)) on conflict do nothing;
  select name into strict canonical from public.user_channels
    where user_id=auth.uid() and name_key=lower(btrim(p_name));
  return canonical;
end $$;
revoke all on function public.remember_channel(text) from public,anon;
grant execute on function public.remember_channel(text) to authenticated;

-- Chỉ gộp các kênh cũ được tạo cùng giao dịch và còn chung cấu hình.
do $$
declare batch record;
begin
  for batch in
    select array_agg(id order by channel,id) ids, array_agg(channel order by channel,id) names
    from public.reminder_rules
    where channels is null and enabled and deleted_at is null
    group by user_id,created_at,repeat_mode,public.sorted_days(weekdays),remind_at,content,starts_on,ends_on
    having count(*)>1
  loop
    update public.reminder_rules set deleted_at=now(),enabled=false where id=any(batch.ids[2:]);
    update public.reminder_rules set channels=batch.names where id=batch.ids[1];
  end loop;
end $$;
update public.reminder_occurrences o set cancelled_at=now()
from public.reminder_rules r
where o.rule_id=r.id and r.deleted_at is not null and o.confirmed_at is null and o.cancelled_at is null;

commit;
