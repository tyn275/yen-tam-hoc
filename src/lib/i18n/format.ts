import type { Dictionary } from './vi'

export type Language = 'vi' | 'ja'

export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh'
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

// Chuyển mốc thời gian bất kỳ sang các thành phần ngày giờ theo múi giờ Việt Nam (UTC+7 cố định, không có DST).
export function toVietnamParts(input: Date | string | number) {
  const date = input instanceof Date ? input : new Date(input)
  const shifted = new Date(date.getTime() + VIETNAM_OFFSET_MS)
  const jsDay = shifted.getUTCDay()
  // Đổi Chủ nhật từ 0 sang 7 để khớp chuẩn thứ ISO 1..7 trong cơ sở dữ liệu.
  const isoWeekday = jsDay === 0 ? 7 : jsDay
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    isoWeekday,
    daySerial: Math.floor((date.getTime() + VIETNAM_OFFSET_MS) / DAY_MS),
  }
}

function pad2(value: number) {
  return String(value).padStart(2, '0')
}

export function formatWeekdayShort(isoWeekday: number, dict: Dictionary) {
  const index = Math.min(7, Math.max(1, isoWeekday)) - 1
  return dict.time.weekdaysShort[index]
}

export function formatTimeHm(input: Date | string | number) {
  const parts = toVietnamParts(input)
  return `${pad2(parts.hour)}:${pad2(parts.minute)}`
}

export function formatTodayHeading(language: Language, dict: Dictionary, now = new Date()) {
  const p = toVietnamParts(now)
  const wd = formatWeekdayShort(p.isoWeekday, dict)
  if (language === 'ja') {
    return `${p.year}年${p.month}月${p.day}日（${wd}）`
  }
  return `${wd}, ${p.day}/${p.month}/${p.year}`
}

// Định dạng chuỗi ngày YYYY-MM-DD đồng nhất giữa các thiết bị mà không phụ thuộc Intl của trình duyệt.
export function formatIsoDate(isoDate: string, language: Language) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return isoDate
  const [, year, month, day] = match
  if (language === 'ja') {
    return `${Number(year)}年${Number(month)}月${Number(day)}日`
  }
  return `${day}/${month}/${year}`
}

export function formatDateTimeSmart(
  input: Date | string | number,
  language: Language,
  dict: Dictionary,
  now = new Date(),
) {
  const target = toVietnamParts(input)
  const current = toVietnamParts(now)
  const diffDays = target.daySerial - current.daySerial
  const hm = `${pad2(target.hour)}:${pad2(target.minute)}`

  if (diffDays === 0) return `${dict.time.today} ${hm}`
  if (diffDays === 1) return `${dict.time.tomorrow} ${hm}`

  const wd = formatWeekdayShort(target.isoWeekday, dict)
  if (language === 'ja') {
    return `${target.month}月${target.day}日（${wd}）${hm}`
  }
  return `${wd}, ${pad2(target.day)}/${pad2(target.month)} · ${hm}`
}

// Đổi timestamptz thành chuỗi YYYY-MM-DDTHH:mm theo giờ Việt Nam cho ô input[type="datetime-local"].
export function toVietnamDateTimeLocalValue(input: Date | string | number) {
  const p = toVietnamParts(input)
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`
}

// Đổi giá trị từ ô input[type="datetime-local"] (hiểu là giờ Việt Nam) sang chuỗi ISO UTC để lưu timestamptz.
export function fromVietnamDateTimeLocalValue(localValue: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localValue.trim())
  if (!match) return null
  const [, y, m, d, hh, mm] = match
  const utcMs = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm)) - VIETNAM_OFFSET_MS
  if (Number.isNaN(utcMs)) return null
  return new Date(utcMs).toISOString()
}

// Trả về mốc Thứ Hai 00:00:00 (giờ Việt Nam) của tuần chứa mốc thời gian truyền vào.
export function getVietnamWeekStartMs(input: Date | string | number) {
  const p = toVietnamParts(input)
  const mondayMidnightShiftedMs =
    Date.UTC(p.year, p.month - 1, p.day - (p.isoWeekday - 1), 0, 0, 0, 0)
  return mondayMidnightShiftedMs - VIETNAM_OFFSET_MS
}
