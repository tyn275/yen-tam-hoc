import { toVietnamParts } from '../../lib/i18n/format'
import { supabase } from '../../lib/supabase'

export type Channel = string
export type RepeatMode = 'daily' | 'weekly'

export interface ReminderRule {
  id: string
  content: string | null
  study_weeks?: string[] | null
  starts_on: string | null
  ends_on: string | null
  channel: Channel
  channels: Channel[] | null
  repeat_mode: RepeatMode
  remind_at: string
  weekdays: number[]
  enabled: boolean
}

export interface ReminderOccurrence {
  id: string
  rule_id: string
  channel: Channel
  channels: Channel[] | null
  content: string | null
  scheduled_at: string
  confirmed_at: string | null
  cancelled_at: string | null
}

export interface ConfirmReminderResult {
  alreadyConfirmed: boolean
  confirmedAt: string
  pointsDelta: number
  badgeEarned: boolean
}

const RULE_COLUMNS = 'id,channel,channels,content,starts_on,ends_on,study_weeks,repeat_mode,remind_at,weekdays,enabled'
const OCCURRENCE_COLUMNS = 'id,rule_id,channel,channels,content,scheduled_at,confirmed_at,cancelled_at'
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000

export async function refreshMyOccurrences() {
  const { error } = await supabase.rpc('refresh_my_occurrences')
  // Bỏ qua lỗi không tìm thấy hàm nếu database từ xa chưa chạy bản schema mới nhất.
  if (error && error.code !== 'PGRST202') {
    throw error
  }
}

export async function listReminderRules(userId: string) {
  const { data, error } = await supabase
    .from('reminder_rules')
    .select(RULE_COLUMNS)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .order('remind_at')
  if (error) throw error
  return (data ?? []) as ReminderRule[]
}

export async function createReminderRules(
  channels: Channel[],
  mode: RepeatMode,
  weekdays: number[],
  times: string[],
  details: Pick<ReminderRule, "content" | "starts_on" | "ends_on">,
) {
  // Gửi các mốc giờ trong cùng một lệnh insert để lưu nguyên vẹn nhóm lịch.
  const rows = times.map(time => ({
    ...details, channel: channels[0], channels,
    repeat_mode: mode,
    weekdays: mode === 'weekly' ? [...weekdays].sort((a, b) => a - b) : [],
    remind_at: time,
    enabled: true,
  }))
  const { data, error } = await supabase.from('reminder_rules').insert(rows).select(RULE_COLUMNS)
  if (error) throw error
  return (data ?? []) as ReminderRule[]
}

export async function importTimetableRules(
  items: Array<{ studyWeeks: string[] | null; endsOn: string | null; content: string; remindAt: string; weekdays: number[] }>,
  startsOn: string,
) {
  if (items.length === 0) return [] as ReminderRule[]
  const rows = items.map(item => ({
    channel: 'Teams',
    channels: ['Teams'],
    content: item.content,
    starts_on: startsOn,
    ends_on: item.endsOn,
    study_weeks: item.studyWeeks,
    repeat_mode: 'weekly' as const,
    weekdays: [...item.weekdays].sort((a, b) => a - b),
    remind_at: item.remindAt,
    enabled: true,
  }))
  const { data, error } = await supabase.from('reminder_rules').insert(rows).select(RULE_COLUMNS)
  if (error) throw error
  return (data ?? []) as ReminderRule[]
}

export async function updateReminderRules(ruleId: string, channels: string[], mode: RepeatMode,
  weekdays: number[], remindAt: string, details: Pick<ReminderRule, "content" | "starts_on" | "ends_on">) {
  const { data, error } = await supabase.rpc('edit_reminder_schedule', {
    p_content: details.content, p_start: details.starts_on, p_end: details.ends_on,
    p_id: ruleId, p_channels: channels, p_mode: mode,
    p_days: mode === 'weekly' ? [...weekdays].sort((a,b) => a-b) : [], p_time: remindAt,
  })
  if (error) throw error
  return data as ReminderRule[]
}

export async function deleteReminderRule(ruleId: string) {
  const { error } = await supabase.rpc('delete_reminder_rule', { p_rule_id: ruleId })
  if (error) throw error
}

export async function listRelevantOccurrences(userId: string) {
  const nowIso = new Date().toISOString()
  const lookbackIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()

  const [dueRes, upcomingRes] = await Promise.all([
    supabase
      .from('reminder_occurrences')
      .select(OCCURRENCE_COLUMNS)
      .eq('user_id', userId)
      .is('cancelled_at', null)
      .is('confirmed_at', null)
      .lte('scheduled_at', nowIso)
      .gte('scheduled_at', lookbackIso)
      .order('scheduled_at', { ascending: false })
      .limit(10),
    supabase
      .from('reminder_occurrences')
      .select(OCCURRENCE_COLUMNS)
      .eq('user_id', userId)
      .is('cancelled_at', null)
      .gt('scheduled_at', nowIso)
      .order('scheduled_at', { ascending: true })
      .limit(5),
  ])

  if (dueRes.error) throw dueRes.error
  if (upcomingRes.error) throw upcomingRes.error

  return {
    dueOccurrences: (dueRes.data ?? []) as ReminderOccurrence[],
    upcomingOccurrences: (upcomingRes.data ?? []) as ReminderOccurrence[],
  }
}

export async function getOccurrenceById(userId: string, occurrenceId: string) {
  const { data, error } = await supabase
    .from('reminder_occurrences')
    .select(OCCURRENCE_COLUMNS)
    .eq('user_id', userId)
    .eq('id', occurrenceId)
    .maybeSingle()
  if (error) throw error
  return (data as ReminderOccurrence | null) ?? null
}

export async function confirmReminderOccurrence(
  occurrenceId: string,
): Promise<ConfirmReminderResult> {
  const { data, error } = await supabase.rpc('confirm_reminder', {
    p_occurrence_id: occurrenceId,
  })
  if (error) throw error

  if (data && typeof data === 'object' && 'confirmedAt' in data) {
    const payload = data as Record<string, unknown>
    return {
      alreadyConfirmed: Boolean(payload.alreadyConfirmed),
      confirmedAt: String(payload.confirmedAt),
      pointsDelta: Number(payload.pointsDelta ?? 0),
      badgeEarned: Boolean(payload.badgeEarned),
    }
  }

  return {
    alreadyConfirmed: false,
    confirmedAt: new Date().toISOString(),
    pointsDelta: 10,
    badgeEarned: false,
  }
}

function parseIsoDateSerial(isoDate: string | null): number | null {
  if (!isoDate) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return null
  const utcMs = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(utcMs) ? null : Math.floor(utcMs / 86400000)
}

// Tính mốc nhắc kế tiếp từ danh sách rule phía trình duyệt làm phương án dự phòng khi chưa có bản ghi occurrence.
export function computeClientNextReminder(
  rules: ReminderRule[],
  now = new Date(),
): { scheduledAt: string; channel: Channel } | null {
  const activeRules = rules.filter(rule => rule.enabled)
  if (!activeRules.length) return null

  const base = toVietnamParts(now)
  let bestMs = Number.POSITIVE_INFINITY
  let bestChannel: Channel = 'Teams'

  for (const rule of activeRules) {
    const [hh, mm] = rule.remind_at.slice(0, 5).split(':').map(Number)
    const startSerial = parseIsoDateSerial(rule.starts_on)
    const endSerial = parseIsoDateSerial(rule.ends_on)
    const start = startSerial !== null ? Math.max(0, startSerial - base.daySerial) : 0
    for (let offset = start; offset <= (rule.study_weeks && endSerial !== null ? endSerial - base.daySerial : start + 7); offset += 1) {
      const candidateUtcMs =
        Date.UTC(base.year, base.month - 1, base.day + offset, hh, mm, 0, 0) - VIETNAM_OFFSET_MS
      if (candidateUtcMs <= now.getTime()) continue
      const candidateParts = toVietnamParts(new Date(candidateUtcMs))
      if (endSerial !== null && candidateParts.daySerial > endSerial) break
      if (rule.study_weeks) {
        const monday = new Date((candidateParts.daySerial - candidateParts.isoWeekday + 1) * 86400000).toISOString().slice(0,10)
        if (!rule.study_weeks.includes(monday)) continue
      }
      const matchesDay =
        rule.repeat_mode === 'daily' || rule.weekdays.includes(candidateParts.isoWeekday)
      if (matchesDay && candidateUtcMs < bestMs) {
        bestMs = candidateUtcMs
        bestChannel = (rule.channels ?? [rule.channel]).join(' · ')
        break
      }
    }
  }

  if (!Number.isFinite(bestMs)) return null
  return {
    scheduledAt: new Date(bestMs).toISOString(),
    channel: bestChannel,
  }
}

export async function listSavedChannels(userId: string): Promise<string[]> {
  const { data,error } = await supabase.from('user_channels').select('name').eq('user_id',userId).order('name')
  if (error) throw error
  return data.map(row => row.name)
}

export async function rememberChannel(name: string): Promise<string> {
  const { data,error } = await supabase.rpc('remember_channel',{p_name:name})
  if (error) throw error
  return data
}
