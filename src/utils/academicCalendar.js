// ─────────────────────────────────────────────
// Academic Calendar & School Holiday Engine for Cambodian Schools
// 1. ថ្ងៃបុណ្យជាតិផ្លូវការតាមប្រតិទិនកម្ពុជា (Khmer Public Holidays via khmer-chhankitek-calendar)
// 2. វិស្សមកាលតូច (Small Vacation): 07 April to 19 April (Khmer New Year)
// 3. វិស្សមកាលធំ (Big Vacation): 01 September to 31 October (Reopens 01 November)
// 4. សម្រាកចុងសប្តាហ៍ (Weekend): Sunday (whole day) & Saturday Afternoon (>= 12:00 PM)
// ─────────────────────────────────────────────

import { toKhmerLunarDate } from 'khmer-chhankitek-calendar';

const CAMBODIA_TZ = 'Asia/Phnom_Penh';

/**
 * Resolve calendar components (year, month, day, dayOfWeek, currentMinutes, dateStr)
 * in Cambodia Time (Asia/Phnom_Penh), regardless of host timezone.
 */
export function resolveCambodiaDateParts(dateOrStr = new Date()) {
  if (typeof dateOrStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateOrStr.trim())) {
    const [y, m, d] = dateOrStr.trim().split('-').map(Number);
    const localNoon = new Date(y, m - 1, d, 12, 0, 0);
    return {
      year: y,
      month: m,
      day: d,
      dayOfWeek: localNoon.getDay(),
      currentMinutes: 12 * 60,
      dateStr: dateOrStr.trim()
    };
  }

  const target = dateOrStr instanceof Date ? dateOrStr : new Date(dateOrStr);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMBODIA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(target);

  const weekdayStr = new Intl.DateTimeFormat('en-US', {
    timeZone: CAMBODIA_TZ,
    weekday: 'short'
  }).format(target);
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  const get = (type) => parts.find(p => p.type === type)?.value || '0';
  const year = parseInt(get('year'), 10);
  const month = parseInt(get('month'), 10);
  const day = parseInt(get('day'), 10);
  const hourStr = get('hour') === '24' ? '00' : get('hour');
  const hour = parseInt(hourStr, 10) || 0;
  const minute = parseInt(get('minute'), 10) || 0;
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const dayOfWeek = weekdayMap[weekdayStr] ?? new Date(year, month - 1, day, 12, 0, 0).getDay();

  return {
    year,
    month,
    day,
    dayOfWeek,
    currentMinutes: hour * 60 + minute,
    dateStr
  };
}

/**
 * Check if a date is an official Cambodian legal public holiday (type === 'public').
 * Constructs a local-noon Date from Cambodia YYYY-MM-DD so library lookups work in any timezone.
 */
export function getCambodiaPublicHoliday(dateOrStr = new Date()) {
  try {
    const { year, month, day, dateStr } = resolveCambodiaDateParts(dateOrStr);
    const localNoon = new Date(year, month - 1, day, 12, 0, 0);
    const lunar = toKhmerLunarDate(localNoon);
    const publicHolidays = (lunar?.holidays || []).filter(h => h && h.type === 'public');
    if (publicHolidays.length === 0) return null;

    const uniqueNamesKm = [...new Set(publicHolidays.map(h => h.nameKm).filter(Boolean))];
    const uniqueNamesEn = [...new Set(publicHolidays.map(h => h.nameEn).filter(Boolean))];
    return {
      isHoliday: true,
      date: dateStr,
      nameKm: uniqueNamesKm.join(' / '),
      nameEn: uniqueNamesEn.join(' / '),
      holidays: publicHolidays
    };
  } catch (err) {
    console.warn('[AcademicCalendar] Failed to compute Khmer holiday:', err?.message || err);
    return null;
  }
}

/**
 * Check Cambodian legal public holidays AND official school vacations (Small & Big Vacation).
 * Option 2: Skips automated Telegram summary on legal public holidays and school vacations.
 */
export function getCambodiaHolidayOrVacation(dateOrStr = new Date()) {
  const { month, day, dateStr } = resolveCambodiaDateParts(dateOrStr);

  // 1. Official Cambodian Legal Public Holidays (covers Khmer New Year, Pchum Ben, Water Festival, etc.)
  const publicHoliday = getCambodiaPublicHoliday(dateStr);
  if (publicHoliday) {
    return {
      isOff: true,
      type: 'PUBLIC_HOLIDAY',
      title: publicHoliday.nameKm,
      reason: `ថ្ងៃបុណ្យជាតិ៖ ${publicHoliday.nameKm}`,
      date: dateStr
    };
  }

  // 2. វិស្សមកាលតូច (Small Vacation): April 7 to April 19
  if (month === 4 && day >= 7 && day <= 19) {
    return {
      isOff: true,
      type: 'SMALL_VACATION',
      title: 'វិស្សមកាលតូច',
      reason: 'វិស្សមកាលតូច (០៧ – ១៩ មេសា)',
      date: dateStr
    };
  }

  // 3. វិស្សមកាលធំ (Big Vacation): September 1 to October 31
  if (month === 9 || month === 10) {
    return {
      isOff: true,
      type: 'BIG_VACATION',
      title: 'វិស្សមកាលធំ',
      reason: 'វិស្សមកាលធំ (០១ កញ្ញា – ៣១ តុលា)',
      date: dateStr
    };
  }

  return {
    isOff: false,
    type: null,
    title: null,
    reason: null,
    date: dateStr
  };
}

export function getSchoolStatus(date = new Date()) {
  const { month, day, dayOfWeek, currentMinutes, dateStr } = resolveCambodiaDateParts(date);

  // 1. វិស្សមកាលធំ (Big Vacation): September 1 to October 31 (reopens Nov 1)
  if (month === 9 || month === 10) {
    return {
      isOpen: false,
      type: 'BIG_VACATION',
      icon: '',
      badgeText: 'វិស្សមកាលធំ',
      title: 'វិស្សមកាលធំ',
      description: 'សាលារៀនកំពុងស្ថិតក្នុងវិស្សមកាលធំ (០១ កញ្ញា – ៣១ តុលា)។ ចូលរៀនវិញនៅថ្ងៃទី ០១ ខែវិច្ឆិកា។',
      reopenDate: 'ថ្ងៃទី ០១ ខែវិច្ឆិកា',
      canTakeAttendance: false
    };
  }

  // 2. វិស្សមកាលតូច (Small Vacation): April 7 to April 19 (Khmer New Year period)
  if (month === 4 && day >= 7 && day <= 19) {
    return {
      isOpen: false,
      type: 'SMALL_VACATION',
      icon: '',
      badgeText: 'វិស្សមកាលតូច',
      title: 'វិស្សមកាលតូច',
      description: 'សាលារៀនកំពុងស្ថិតក្នុងវិស្សមកាលតូច (០៧ មេសា – ១៩ មេសា)។ ចូលរៀនវិញនៅថ្ងៃទី ២០ ខែមេសា។',
      reopenDate: 'ថ្ងៃទី ២០ ខែមេសា',
      canTakeAttendance: false
    };
  }

  // 3. ថ្ងៃបុណ្យជាតិផ្លូវការ (Cambodian Legal Public Holidays)
  const publicHoliday = getCambodiaPublicHoliday(dateStr);
  if (publicHoliday) {
    return {
      isOpen: false,
      type: 'PUBLIC_HOLIDAY',
      icon: '',
      badgeText: 'ថ្ងៃបុណ្យជាតិ',
      title: `ថ្ងៃឈប់សម្រាក៖ ${publicHoliday.nameKm}`,
      description: `ថ្ងៃនេះជាថ្ងៃបុណ្យឈប់សម្រាកផ្លូវការ (${publicHoliday.nameKm})។ សាលារៀនមិនបើកបង្រៀនទេ។`,
      reopenDate: 'ថ្ងៃសិក្សាបន្ទាប់',
      canTakeAttendance: false
    };
  }

  // 4. សម្រាកថ្ងៃអាទិត្យ (Sunday - Whole day)
  if (dayOfWeek === 0) {
    return {
      isOpen: false,
      type: 'SUNDAY_OFF',
      icon: '',
      badgeText: 'សម្រាកចុងសប្តាហ៍',
      title: 'ថ្ងៃអាទិត្យជាថ្ងៃឈប់សម្រាក',
      description: 'សាលារៀនមិនបើកបង្រៀនថ្ងៃអាទិត្យទេ។',
      reopenDate: 'ព្រឹកថ្ងៃច័ន្ទ',
      canTakeAttendance: false
    };
  }

  // 5. សម្រាករសៀលថ្ងៃសៅរ៍ (Saturday Afternoon - from 12:00 PM / 720 minutes)
  if (dayOfWeek === 6 && currentMinutes >= 720) {
    return {
      isOpen: false,
      type: 'SATURDAY_AFTERNOON_OFF',
      icon: '',
      badgeText: 'សម្រាករសៀលថ្ងៃសៅរ៍',
      title: 'រសៀលថ្ងៃសៅរ៍ ឈប់សម្រាក',
      description: 'រសៀលថ្ងៃសៅរ៍គ្មានម៉ោងសិក្សាឡើយ (រៀនតែវេនព្រឹក)។',
      reopenDate: 'ព្រឹកថ្ងៃច័ន្ទ',
      canTakeAttendance: false
    };
  }

  // 6. Regular School Session (សាលារៀនបើកដំណើរការធម្មតា)
  return {
    isOpen: true,
    type: 'REGULAR_DAY',
    icon: '',
    badgeText: 'ថ្ងៃសិក្សាធម្មតា',
    title: 'ថ្ងៃសិក្សាធម្មតា',
    description: '',
    canTakeAttendance: true
  };
}
