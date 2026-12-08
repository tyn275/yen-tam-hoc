export interface ParsedTimetableRule {
  content: string;
  remindAt: string;
  classTime: string;
  weekdays: number[];
}

export interface TimetableParseResult {
  rules: ParsedTimetableRule[];
  skippedCourses: string[];
}

const COURSE_HEADER_RE =
  /(\d{5,7})\s*-\s*([A-Z]{2,5}\d{3,5}[A-Z]?)\s*\(([^)]+)\)/g;
const SLOT_RE =
  /(?:Sáng|Chiều|Tối)?\s*(T[2-7]|CN)\b[^[]*?\[(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})\]/gi;

const WEEKDAY_MAP: Record<string, number> = {
  T2: 1,
  T3: 2,
  T4: 3,
  T5: 4,
  T6: 5,
  T7: 6,
  CN: 7,
};

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function subtractMinutes(
  hhmm: string,
  isoWeekday: number,
  offsetMinutes: number,
) {
  const [hh, mm] = hhmm.split(":").map(Number);
  let total = hh * 60 + mm - offsetMinutes;
  let nextWeekday = isoWeekday;
  if (total < 0) {
    total += 24 * 60;
    nextWeekday = isoWeekday === 1 ? 7 : isoWeekday - 1;
  }
  const nextHour = Math.floor(total / 60) % 24;
  const nextMinute = total % 60;
  return {
    remindAt: `${pad2(nextHour)}:${pad2(nextMinute)}`,
    weekday: nextWeekday,
  };
}

// Tách tên môn học đứng ngay trước mốc "<Mã lớp> - <Mã HP> (<Loại>)", loại bỏ STT và dữ liệu thừa của dòng trước.
function extractCourseName(segment: string, isFirst: boolean): string {
  let text = segment.trim();
  const rowMarker = /(?:^|\s)-\s*\d+\s+/g;
  let lastMarkerEnd = -1;
  for (const match of text.matchAll(rowMarker)) {
    lastMarkerEnd = (match.index ?? 0) + match[0].length;
  }
  if (lastMarkerEnd >= 0) {
    text = text.slice(lastMarkerEnd).trim();
  } else if (isFirst) {
    text = text
      .replace(/^.*?(?:Trạng thái|Ghi chú|Mã lớp|STT)\s+/i, "")
      .replace(/^\d+\s+/, "")
      .trim();
  }
  return text;
}

// Phân tích văn bản thời khóa biểu copy từ QLĐT (cả bản máy tính lẫn bản nhiều dòng trên điện thoại).
export function parseQldtTimetable(
  rawText: string,
  remindBeforeMinutes = 15,
): TimetableParseResult {
  const normalized = rawText.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return { rules: [], skippedCourses: [] };
  }

  const headers = [...normalized.matchAll(COURSE_HEADER_RE)];
  if (headers.length === 0) {
    return { rules: [], skippedCourses: [] };
  }

  const grouped = new Map<string, ParsedTimetableRule>();
  const skippedCourses: string[] = [];

  for (let i = 0; i < headers.length; i += 1) {
    const header = headers[i];
    const headerStart = header.index ?? 0;
    const headerEnd = headerStart + header[0].length;
    const prevEnd =
      i === 0 ? 0 : (headers[i - 1].index ?? 0) + headers[i - 1][0].length;
    const nextStart =
      i + 1 < headers.length
        ? (headers[i + 1].index ?? normalized.length)
        : normalized.length;

    const courseName = extractCourseName(
      normalized.slice(prevEnd, headerStart),
      i === 0,
    );
    const classType = header[3].trim();
    const baseName = courseName || header[2].trim();
    const rawContent = classType ? `${baseName} (${classType})` : baseName;
    // Giới hạn 300 ký tự khớp ràng buộc length(content) <= 300 trong schema.sql.
    const content = rawContent.slice(0, 300);

    // Cắt bỏ phần "Thay đổi:" để không bắt nhầm ngày giờ học bù/nghỉ thành lịch hằng tuần.
    const body =
      normalized.slice(headerEnd, nextStart).split(/\bThay đổi\s*:/i)[0] ?? "";
    const slots = [...body.matchAll(SLOT_RE)];

    if (slots.length === 0) {
      skippedCourses.push(content);
      continue;
    }

    for (const slot of slots) {
      const dayToken = slot[1].toUpperCase();
      const startTime = slot[2];
      const isoWeekday = WEEKDAY_MAP[dayToken];
      if (!isoWeekday) continue;

      const shifted = subtractMinutes(
        startTime,
        isoWeekday,
        remindBeforeMinutes,
      );
      const groupKey = `${content}__${shifted.remindAt}`;
      const existing = grouped.get(groupKey);
      if (existing) {
        if (!existing.weekdays.includes(shifted.weekday)) {
          existing.weekdays = [...existing.weekdays, shifted.weekday].sort(
            (a, b) => a - b,
          );
        }
      } else {
        grouped.set(groupKey, {
          content,
          remindAt: shifted.remindAt,
          classTime: startTime,
          weekdays: [shifted.weekday],
        });
      }
    }
  }

  return {
    rules: [...grouped.values()],
    skippedCourses,
  };
}
