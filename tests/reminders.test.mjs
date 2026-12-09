import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { trustedPushEndpoint, encryptWebPushPayload } from '../api/send-reminders.ts'
import { formatIsoDate, getVietnamWeekStartMs } from '../src/lib/i18n/format.ts'
import { computeActiveStreakDays } from '../src/features/progress/streak.ts'
import { parseQldtTimetable } from '../src/features/reminders/timetableParser.ts'

const schema = await readFile(new URL('../schema.sql',import.meta.url),'utf8')

test('Mốc tuần và chuỗi bảy ngày theo giờ Việt Nam', () => {
  assert.equal(formatIsoDate('2026-12-10', 'vi'), '10/12/2026')
  assert.equal(formatIsoDate('2026-12-10', 'ja'), '2026年12月10日')
  assert.equal(getVietnamWeekStartMs('2026-12-06T17:00:00Z'),Date.parse('2026-12-06T17:00:00Z'))
  const rows = Array.from({length:7},(_,i) => {
    const time = new Date(Date.UTC(2026,11,1+i,1)).toISOString()
    return { scheduled_at: time, confirmed_at: time }
  })
  rows.push({ scheduled_at:'2026-12-07T13:00:00Z', confirmed_at:null })
  assert.equal(computeActiveStreakDays(rows,new Date('2026-12-07T01:05Z')),6)
  rows.at(-1).confirmed_at=rows.at(-1).scheduled_at
  assert.equal(computeActiveStreakDays(rows,new Date('2026-12-07T13:05Z')),7)
})

test('SQL và máy chủ áp dụng cùng chính sách endpoint', () => {
  assert.equal(new RegExp(schema.match(/if p_endpoint !~ '([^']+)'/)[1]).source,trustedPushEndpoint.source)
  assert.ok(trustedPushEndpoint.test('https://web.push.apple.com/test'))
  assert.ok(!trustedPushEndpoint.test('https://web.push.apple.com.example.com/test'))
})

test('Giải mã được nội dung Web Push bằng khóa thiết bị', async () => {
  const {createECDH,randomBytes,hkdfSync,createDecipheriv} = await import('node:crypto')
  const ua=createECDH('prime256v1'); ua.generateKeys()
  const auth=randomBytes(16)
  const wire=Buffer.from(await encryptWebPushPayload('Nhắc hạn',ua.getPublicKey('base64url'),auth.toString('base64url')))
  const sender=wire.subarray(21,21+wire[20])
  const ikm=hkdfSync('sha256',ua.computeSecret(sender),auth,Buffer.concat([Buffer.from('WebPush: info\0'),ua.getPublicKey(),sender]),32)
  const derive=(label,length)=>hkdfSync('sha256',ikm,wire.subarray(0,16),Buffer.from('Content-Encoding: '+label+'\0'),length)
  const cipher=createDecipheriv('aes-128-gcm',derive('aes128gcm',16),derive('nonce',12))
  cipher.setAuthTag(wire.subarray(-16))
  assert.equal(Buffer.concat([cipher.update(wire.subarray(21+wire[20],-16)),cipher.final()]).toString(),'Nhắc hạn\x02')
})

test('Schema chạy lại được; nhắc hạn theo từng thiết bị, đổi hạn và hủy', async () => {
  const db=new PGlite()
  try {
    await db.exec("set time zone 'Asia/Ho_Chi_Minh'; create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$; insert into auth.users values(auth.uid());")
    await db.exec(schema)
    await db.exec(schema)
    const nextAcademic = cursor => db.query("select (public.next_rule_time('weekly','{2}'::smallint[],'12:15',$1,null,'2026-12-29',array['2026-12-07','2026-12-21','2026-12-28']::date[]) at time zone 'Asia/Ho_Chi_Minh')::date::text as day", [cursor])
    assert.equal((await nextAcademic('2026-12-08T12:16:00+07:00')).rows[0].day, '2026-12-22')
    assert.equal((await nextAcademic('2026-12-29T12:15:00+07:00')).rows[0].day, null)
    await db.exec("insert into reminder_rules(channel,repeat_mode,remind_at,weekdays) values('Teams','weekly','10:00','{3,1}')")
    await assert.rejects(db.exec("insert into reminder_rules(channel,repeat_mode,remind_at,weekdays) values('Teams','weekly','10:00','{1,3}')"),{code:'23505'})
    await db.exec("insert into reminder_rules(channel,channels,repeat_mode,remind_at) values('Teams',array['Teams','Slack'],'daily','21:00')")
    await assert.rejects(db.exec("insert into reminder_rules(channel,channels,repeat_mode,remind_at) values('Slack',array['Slack','Teams'],'daily','21:00')"),{code:'23505'})
    await db.exec("insert into reminder_rules(channel,channels,repeat_mode,remind_at) values('Teams',array['Teams','FB'],'daily','21:00')")
    await db.exec("select upsert_push_subscription('https://web.push.apple.com/test','a','b'); insert into tasks(title,due_at) values('Cũ',now()+interval '14 minutes');")
    // Tắt thiết bị khi đăng xuất và bật lại với phiên mới.
    await db.exec("select disable_push_subscription('https://web.push.apple.com/test')")
    assert.equal((await db.query("select get_push_subscription_status('https://web.push.apple.com/test') as enabled")).rows[0].enabled,false)
    await db.exec("select upsert_push_subscription('https://web.push.apple.com/test','a','b')")
    const edited = await db.query("select channels from edit_reminder_schedule((select id from reminder_rules limit 1),array['Slack','Nhóm ITSS'],'daily','{}','15:00',null,null,null)")
    assert.deepEqual(edited.rows[0].channels,['Slack','Nhóm ITSS'])
    await db.exec("select remember_channel('Nhóm A'); select remember_channel(' nhóm a ')")
    assert.deepEqual((await db.query("select name from user_channels where name_key=lower('Nhóm A')")).rows,[{name:'Nhóm A'}])
    await assert.rejects(db.exec("insert into tasks(title,due_at) values('Muộn',now()-interval '1 minute')"),{code:'23514'})
    await assert.rejects(db.exec("update tasks set due_at=now()-interval '1 minute'"),{code:'23514'})
    await db.exec("insert into reminder_rules(channel,repeat_mode,remind_at,starts_on,ends_on,content) values('Môn học','daily','00:00',current_date+4,current_date+4,'ITSS2')")
    const rangeRows = () => db.query("select content, (scheduled_at at time zone 'Asia/Ho_Chi_Minh')::date=current_date+4 as right_day from reminder_occurrences where channel='Môn học' and cancelled_at is null")
    await db.exec("select enqueue_upcoming_occurrences(interval '10 days')")
    assert.deepEqual((await rangeRows()).rows,[{content:'ITSS2',right_day:true}])
    await db.exec("update reminder_rules set starts_on=current_date+1,ends_on=current_date+1 where channel='Môn học'")
    assert.deepEqual((await rangeRows()).rows,[{content:'ITSS2',right_day:false}])
    await assert.rejects(db.exec("update reminder_rules set ends_on=current_date where channel='Môn học'"),{code:'23514'})
    // Một lịch bốn kênh dùng chung lượt nhắc, kể cả khi người dùng xác nhận lại.
    const grouped = await db.query("select id from edit_reminder_schedule($1,array['Teams','Slack','FB','Zalo'],'daily','{}','19:30','ITSS2',null,null)",[(await db.query("select id from reminder_rules where channel='Slack'")).rows[0].id])
    assert.equal(grouped.rows.length,1)
    const slots = await db.query("select id,channels,content from reminder_occurrences where rule_id=$1 and cancelled_at is null",[grouped.rows[0].id])
    assert.equal(slots.rows.length,1)
    assert.deepEqual(slots.rows[0].channels,['Teams','Slack','FB','Zalo'])
    assert.equal(slots.rows[0].content,'ITSS2')
    const occurrenceId = slots.rows[0].id
    await db.query("update reminder_occurrences set scheduled_at=now()-interval '1 minute' where id=$1",[occurrenceId])
    await db.exec("select upsert_push_subscription('https://web.push.apple.com/second','a','b')")
    const deliveries = () => db.query('select * from claim_push_deliveries() where id=$1',[occurrenceId])
    assert.equal((await deliveries()).rows.length,2)
    assert.equal((await deliveries()).rows.length,0)
    const confirm = () => db.query('select confirm_reminder($1) result',[occurrenceId])
    assert.equal((await confirm()).rows[0].result.pointsDelta,10)
    assert.equal((await confirm()).rows[0].result.pointsDelta,0)
    await db.exec("select disable_push_subscription('https://web.push.apple.com/second')")
    await db.query("update reminder_occurrences set scheduled_at=now()-interval '2 minutes' where rule_id=$1 and scheduled_at>now() and cancelled_at is null",[grouped.rows[0].id])
    await db.query('select delete_reminder_rule($1)',[grouped.rows[0].id])
    assert.deepEqual((await db.query('select id from reminder_occurrences where rule_id=$1 and cancelled_at is null',[grouped.rows[0].id])).rows,[{id:occurrenceId}])
    const claim=async()=> (await db.query('select * from claim_task_deliveries()')).rows
    assert.equal((await claim()).length,0)
    await db.exec("update tasks set important=true,remind_minutes=15")
    assert.equal((await claim()).length,1)
    assert.equal((await claim()).length,0)
    await db.exec("update task_push_deliveries set last_attempt_at=now()-interval '6 minutes'")
    assert.equal((await claim())[0].attempt,2)
    await db.exec("update task_push_deliveries set status='sent',sent_at=now(); update tasks set due_at=now()+interval '1 day'")
    assert.equal((await claim()).length,0)
    await db.exec("update tasks set due_at=now()+interval '13 minutes',completed_at=now()")
    assert.equal((await claim()).length,0)
    await db.exec("update tasks set completed_at=null")
    assert.equal((await claim()).length,1)
    await db.exec("update tasks set due_at=now()+interval '12 minutes',deleted_at=now()")
    assert.equal((await claim()).length,0)
  } finally {await db.close()}
})

test('Phân tích thời khóa biểu QLĐT trên cả máy tính và điện thoại', () => {
  const mobilePaste = `Công nghệ Web và dịch vụ trực tuyến
171147 - IT4409 (LT+BT)
Offline
Code: jl37ew7

Chiều T3, Tuần: 2-9,11-18

Tiết 3 - 6 [14:10 - 17:30]

D9-501

Kỳ AB
Thay đổi:
1. Buổi học ngày 27-10-2026, từ 14:10 đến 17:30 tại D9-501 chuyển sang ngày 03-11-2026 tại Teams: jl37ew7 từ 14:10 đến 17:30 (Lí do: Giảng viên gặp vấn đề về sức khoẻ)
0 
-
2 
Xây dựng chương trình dịch
171156 - IT3323 (LT)
Offline

Chiều T3, Tuần: 2-9,11-18

Tiết 1 - 2 [12:30 - 14:00]

D9-501

Kỳ AB
0 
-
3 
Thực hành Lập trình mạng
171155 - IT4062 (BT)
Offline

Chiều T4, Tuần: 2-9,11-18

Tiết 1 - 2 [12:30 - 14:00]

B1-202

Kỳ AB

Sáng T4, Tuần: 2-9,11-18

Tiết 5 - 6 [10:15 - 11:45]

B1-202

Kỳ AB
Thay đổi:
1. Buổi học ngày 07-10-2026, từ tiết 5 đến 6 tại B1-202 chuyển sang B1-202 từ tiết 7 đến 8 (Lí do: Con ốm)
0 
-
4 
TIẾNG NHẬT 7
171173 - JP2210 (BT)
Offline

Sáng T4, Tuần: 2-9,11-18

Tiết 3 - 4 [08:25 - 10:05]

D9-403

Kỳ AB

Sáng T6, Tuần: 2-9,11-18

Tiết 3 - 4 [08:25 - 10:05]

D9-403

Kỳ AB
0 
-
5 
Xây dựng chương trình dịch
171158 - IT3323 (BT)
Offline
Code: e016sy1

Chiều T5, Tuần: 6,7,8,9,11,12,13,14,15,16

Tiết 4 - 6 [15:05 - 17:30]

B1-202

Kỳ AB
Thay đổi:
1. Buổi học ngày 15-10-2026, từ tiết 10 đến 12 tại B1-202 nghỉ
0 
-
6 
Nghiên cứu tốt nghiệp 2
767798 - IT5022 (DA)
Offline
0 
HD 1: Nguyễn Đức Tiến
-
7 
Kỹ năng ITSS học bằng tiếng Nhật 2
171171 - IT3382 (BT)
Offline

Chiều T5, Tuần: 2-9,11-18

Tiết 1 - 2 [12:30 - 14:00]

C7-205

Kỳ AB`

  const unrestricted = parseQldtTimetable(mobilePaste, 15, false)
  assert.ok(unrestricted.rules.length > 0)
  assert.ok(unrestricted.rules.every(rule => rule.weeks.length === 0))
  const result = parseQldtTimetable(mobilePaste)
  assert.deepEqual(result.skippedCourses, ['Nghiên cứu tốt nghiệp 2 (DA)'])
  assert.deepEqual(result.rules[0].weeks, [2,3,4,5,6,7,8,9,11,12,13,14,15,16,17,18])
  assert.deepEqual(result.rules.map(({weeks, ...rule}) => rule), [
    {
      content: 'Công nghệ Web và dịch vụ trực tuyến (LT+BT)',
      remindAt: '13:55',
      classTime: '14:10',
      weekdays: [2],
    },
    {
      content: 'Xây dựng chương trình dịch (LT)',
      remindAt: '12:15',
      classTime: '12:30',
      weekdays: [2],
    },
    {
      content: 'Thực hành Lập trình mạng (BT)',
      remindAt: '12:15',
      classTime: '12:30',
      weekdays: [3],
    },
    {
      content: 'Thực hành Lập trình mạng (BT)',
      remindAt: '10:00',
      classTime: '10:15',
      weekdays: [3],
    },
    {
      content: 'TIẾNG NHẬT 7 (BT)',
      remindAt: '08:10',
      classTime: '08:25',
      weekdays: [3, 5],
    },
    {
      content: 'Xây dựng chương trình dịch (BT)',
      remindAt: '14:50',
      classTime: '15:05',
      weekdays: [4],
    },
    {
      content: 'Kỹ năng ITSS học bằng tiếng Nhật 2 (BT)',
      remindAt: '12:15',
      classTime: '12:30',
      weekdays: [4],
    },
  ])
})
