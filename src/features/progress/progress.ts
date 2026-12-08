import { computeActiveStreakDays } from './streak'
import { getVietnamWeekStartMs, toVietnamParts } from '../../lib/i18n/format'
import { supabase } from '../../lib/supabase'

export type BadgeCode = 'check_streak_7' | 'early_tasks_5'

export interface WeeklyProgressBucket {
  weeksAgo: number
  weekStartMs: number
  xp: number
  level: number
}

export interface BadgeProgress {
  code: BadgeCode
  earned: boolean
  earnedAt: string | null
  current: number
  target: number
}

export interface ProgressSnapshot {
  currentWeekXp: number
  currentWeekLevel: number
  xpInCurrentLevel: number
  xpNeededForNextLevel: number
  weeklyHistory: WeeklyProgressBucket[]
  badges: {
    streak7: BadgeProgress
    early5: BadgeProgress
  }
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
export const XP_PER_LEVEL = 100

// Quy tắc cấp độ tuần của Team A: bắt đầu từ Cấp 1, tăng 1 cấp mỗi 100 EXP trong tuần.
export function calculateWeeklyLevel(weekXp: number) {
  const safeXp = Math.max(0, weekXp)
  return Math.floor(safeXp / XP_PER_LEVEL) + 1
}

export async function fetchProgressSnapshot(userId: string): Promise<ProgressSnapshot> {
  const now = new Date()
  const currentWeekStartMs = getVietnamWeekStartMs(now)
  const oldestWeekStartMs = currentWeekStartMs - 3 * WEEK_MS
  const oldestIso = new Date(oldestWeekStartMs).toISOString()
  const todaySerial = toVietnamParts(now).daySerial
  const tomorrow = new Date((todaySerial + 1) * 86400000 - 7 * 3600000).toISOString()
  // Chỉ cần cửa sổ 14 ngày gần nhất để tính chuỗi 7 ngày liên tiếp đang hoạt động mà không tải toàn bộ lịch sử.
  const streakWindowStart = new Date((todaySerial - 14) * 86400000 - 7 * 3600000).toISOString()

  const [xpRes, badgesRes, tasksRes, occRes] = await Promise.all([
    supabase
      .from('xp_events')
      .select('points_delta,created_at')
      .eq('user_id', userId)
      .gte('created_at', oldestIso),
    supabase.from('user_badges').select('badge_code,earned_at').eq('user_id', userId),
    supabase
      .from('tasks')
      .select('due_at,completed_at')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .not('completed_at', 'is', null)
      .not('due_at', 'is', null),
    supabase
      .from('reminder_occurrences')
      .select('scheduled_at,confirmed_at')
      .eq('user_id', userId)
      .is('cancelled_at', null)
      .gte('scheduled_at', streakWindowStart)
      .lt('scheduled_at', tomorrow),
  ])

  if (xpRes.error) throw xpRes.error
  if (badgesRes.error) throw badgesRes.error
  if (tasksRes.error) throw tasksRes.error
  if (occRes.error) throw occRes.error

  // Gom tổng EXP cho tuần hiện tại và 3 tuần liền trước (xếp từ cũ đến mới để vẽ biểu đồ).
  const rawSums = new Map<number, number>()
  for (let weeksAgo = 3; weeksAgo >= 0; weeksAgo -= 1) {
    rawSums.set(currentWeekStartMs - weeksAgo * WEEK_MS, 0)
  }

  for (const row of xpRes.data ?? []) {
    const bucketStart = getVietnamWeekStartMs(row.created_at as string)
    if (rawSums.has(bucketStart)) {
      rawSums.set(bucketStart, (rawSums.get(bucketStart) ?? 0) + Number(row.points_delta))
    }
  }

  const weeklyHistory: WeeklyProgressBucket[] = [3, 2, 1, 0].map(weeksAgo => {
    const weekStartMs = currentWeekStartMs - weeksAgo * WEEK_MS
    const xp = Math.max(0, rawSums.get(weekStartMs) ?? 0)
    return {
      weeksAgo,
      weekStartMs,
      xp,
      level: calculateWeeklyLevel(xp),
    }
  })

  const currentBucket = weeklyHistory[weeklyHistory.length - 1]
  const xpInCurrentLevel = currentBucket.xp % XP_PER_LEVEL
  const xpNeededForNextLevel = XP_PER_LEVEL - xpInCurrentLevel

  const earnedMap = new Map<string, string>()
  for (const row of badgesRes.data ?? []) {
    earnedMap.set(String(row.badge_code), String(row.earned_at))
  }

  const earlyTasksCount = (tasksRes.data ?? []).filter(
    row =>
      row.completed_at !== null &&
      row.due_at !== null &&
      new Date(String(row.completed_at)).getTime() < new Date(String(row.due_at)).getTime(),
  ).length

  const activeStreak = computeActiveStreakDays(
    (occRes.data ?? []) as Array<{ scheduled_at: string; confirmed_at: string | null }>,
    now,
  )

  const streakEarned = earnedMap.has('check_streak_7')
  const earlyEarned = earnedMap.has('early_tasks_5')

  return {
    currentWeekXp: currentBucket.xp,
    currentWeekLevel: currentBucket.level,
    xpInCurrentLevel,
    xpNeededForNextLevel,
    weeklyHistory,
    badges: {
      streak7: {
        code: 'check_streak_7',
        earned: streakEarned,
        earnedAt: earnedMap.get('check_streak_7') ?? null,
        current: streakEarned ? 7 : Math.min(7, activeStreak),
        target: 7,
      },
      early5: {
        code: 'early_tasks_5',
        earned: earlyEarned,
        earnedAt: earnedMap.get('early_tasks_5') ?? null,
        current: earlyEarned ? 5 : Math.min(5, earlyTasksCount),
        target: 5,
      },
    },
  }
}
