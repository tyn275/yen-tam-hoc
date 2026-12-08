import { toVietnamParts } from '../../lib/i18n/format.ts'

// Tính chuỗi ngày liên tiếp có lượt nhắc đến hạn và xác nhận đủ ngay trong ngày theo giờ Việt Nam.
export function computeActiveStreakDays(
  occurrences: Array<{ scheduled_at: string; confirmed_at: string | null }>,
  now = new Date(),
) {
  const byDay = new Map<number, boolean>()
  for (const occ of occurrences) {
    const schedParts = toVietnamParts(occ.scheduled_at)
    const confirmedOnSameDay =
      occ.confirmed_at !== null &&
      toVietnamParts(occ.confirmed_at).daySerial === schedParts.daySerial
    const prev = byDay.get(schedParts.daySerial)
    byDay.set(schedParts.daySerial, prev === undefined ? confirmedOnSameDay : prev && confirmedOnSameDay)
  }

  const qualifiedDays = [...byDay.entries()]
    .filter(([, allConfirmed]) => allConfirmed)
    .map(([daySerial]) => daySerial)
    .sort((a, b) => a - b)

  if (!qualifiedDays.length) return 0

  const todaySerial = toVietnamParts(now).daySerial
  // Nếu hôm nay chưa xong các lượt nhắc trong ngày, chuỗi đang hoạt động có thể tính nối tiếp từ hôm qua.
  let streak = 0
  let cursor = qualifiedDays[qualifiedDays.length - 1]
  if (cursor < todaySerial - 1) {
    return 0
  }

  const qualifiedSet = new Set(qualifiedDays)
  while (qualifiedSet.has(cursor)) {
    streak += 1
    cursor -= 1
  }
  return streak
}

