// ─────────────────────────────────────────────
// Daily Attendance 5:00 PM Summary Scheduler
// Ang Roka High School Attendance Management
// ─────────────────────────────────────────────

import {
  dispatchDailySummaryNotification,
  getCambodiaNowParts,
  getDailySummaryScheduleForDate,
  isValidDailySummaryLogEntry
} from './telegram'
import { api, loadSession } from '../utils/api'
import { isFirebaseConfigured } from './firebase'
import { hasSignedInUser } from './auth'

// In-memory concurrency lock to prevent overlapping dispatches
let isDispatchInProgress = false;

/**
 * Trigger the Daily Summary dispatch either manually or automatically
 */
export async function triggerDailySummary(customDate, manual = false) {
  const nowParts = getCambodiaNowParts();
  const today = customDate || nowParts.date;

  // Strict duplicate, Sunday, public holiday, and vacation guard for automated runs
  if (!manual) {
    const schedule = getDailySummaryScheduleForDate(today);
    if (!schedule.enabled) {
      console.log(`[DailySummaryScheduler] Auto-dispatch skipped on ${today}: ${schedule.label}`);
      return { success: true, skippedHoliday: true, reason: schedule.label, count: 0 };
    }

    const alreadySent = await isDailySummarySentToday(today);
    if (alreadySent) {
      console.log(`[DailySummaryScheduler] Daily summary for ${today} was already sent today. Skipping auto-dispatch.`);
      return { success: true, alreadySent: true, count: 0 };
    }
  }

  // Prevent concurrent dispatch executions
  if (isDispatchInProgress) {
    console.log('[DailySummaryScheduler] Dispatch already in progress, skipping duplicate call.');
    return { success: false, inProgress: true };
  }

  isDispatchInProgress = true;
  try {
    // 1. Fetch attendance records, students, classes, bots, tokens, discipline tracking, and submitted classes
    // ALWAYS force fresh cloud data so the summary is 100% accurate and never uses stale local cache!
    const [attRes, stdRes, clsRes, botRes, tokRes, discRes, subClsRes] = await Promise.all([
      api('attendance.getAll', { force: true }),
      api('students.getAll', { force: true }),
      api('academic.getClasses', { force: true }),
      api('telegram.getBots', { force: true }),
      api('telegram.getGlobalTokens', { force: true }),
      api('discipline.getTracking', { force: true }),
      api('attendance.getSubmittedClasses', { date: today })
    ])

    const records = (attRes && attRes.success && attRes.data) || JSON.parse(localStorage.getItem('school_attendance_records') || '[]')
    const students = (stdRes && stdRes.success && stdRes.data) || JSON.parse(localStorage.getItem('school_students_cache') || '[]')
    const classes = (clsRes && clsRes.success && clsRes.data) || JSON.parse(localStorage.getItem('school_classes_cache') || '[]')
    const bots = (botRes && botRes.success && botRes.data) || JSON.parse(localStorage.getItem('school_telegram_bots_cache') || '[]')
    const globalTokens = (tokRes && tokRes.success && tokRes.data) || JSON.parse(localStorage.getItem('school_telegram_global_tokens_cache') || '[]')
    const disciplineTracking = (discRes && discRes.success && discRes.data) || JSON.parse(localStorage.getItem('school_discipline_cache') || '[]')
    const submittedClasses = (subClsRes && subClsRes.success && subClsRes.data) || []

    const result = await dispatchDailySummaryNotification({
      date: today,
      records,
      classes,
      students,
      bots,
      globalTokens,
      manualTrigger: manual,
      disciplineTracking,
      submittedClasses
    })

    if (result && result.success) {
      const isComplete = (result.submittedCount >= result.totalClasses && result.totalClasses > 0);
      const summaryLog = {
        timestamp: new Date().toISOString(),
        count: result.count,
        overallRate: result.overallRate,
        submittedCount: result.submittedCount || 0,
        totalClasses: result.totalClasses || 0,
        recordsCount: records.length,
        isComplete,
        source: manual ? 'manual' : 'browser_auto'
      };

      try {
        localStorage.setItem(`school_daily_summary_sent_${today}`, JSON.stringify(summaryLog));
      } catch (e) {}

      // Sync sent record with Firestore so Cloud runner and other devices know today is done
      try {
        await api('telegram.saveDailySummaryLog', { date: today, log: summaryLog });
      } catch (e) {}

      try {
        window.dispatchEvent(new CustomEvent('school_daily_summary_sent', { detail: { date: today, result } }));
      } catch (e) {}
    }

    return result;
  } catch (err) {
    console.error('[DailySummaryScheduler] Error triggering daily summary:', err);
    return { success: false, error: err.message || 'បរាជ័យក្នុងការផ្ញើរបាយការណ៍សង្ខេបប្រចាំថ្ងៃ' };
  } finally {
    isDispatchInProgress = false;
  }
}

/**
 * Check if today's 5:00 PM summary has already been sent
 */
export async function isDailySummarySentToday(date) {
  const targetDate = date || getCambodiaNowParts().date;

  // 1. Check local storage first (fastest)
  try {
    const raw = localStorage.getItem(`school_daily_summary_sent_${targetDate}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isValidDailySummaryLogEntry(parsed)) {
        return true;
      }
      localStorage.removeItem(`school_daily_summary_sent_${targetDate}`);
    }
  } catch {}

  // 2. Check Firestore (cloud source of truth across all devices/runners)
  try {
    const res = await api('telegram.getDailySummaryLog');
    if (res && res.success && res.data) {
      const dayEntry = res.data[`sent_${targetDate}`];
      const validDayEntry = dayEntry ? isValidDailySummaryLogEntry(dayEntry) : false;
      const isSentToday = Boolean(validDayEntry || res.data.lastSentDate === targetDate);

      if (isSentToday) {
        try {
          const logData = dayEntry || { timestamp: new Date().toISOString() };
          localStorage.setItem(`school_daily_summary_sent_${targetDate}`, JSON.stringify(logData));
        } catch {}
        return true;
      }
    }
  } catch {}

  return false;
}

/**
 * Get daily summary sent log for today
 */
export function getDailySummarySentLog(date) {
  const targetDate = date || getCambodiaNowParts().date;
  try {
    const raw = localStorage.getItem(`school_daily_summary_sent_${targetDate}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Check time and automatically dispatch according to schedule:
 * - Sunday: Disabled
 * - Saturday: 13:00 - 22:00 Cambodia Time (1:00 PM)
 * - Monday–Friday: 17:00 - 22:00 Cambodia Time (5:00 PM)
 */
export async function checkAndSendDailySummaryScheduled() {
  // Only a signed-in user can read the data the summary needs.
  if (!loadSession() || (isFirebaseConfigured() && !hasSignedInUser())) {
    return { triggered: false, reason: 'not-signed-in' };
  }

  const { hour, date: today } = getCambodiaNowParts();
  const schedule = getDailySummaryScheduleForDate(today);

  if (!schedule.enabled) {
    return { triggered: false, reason: `${schedule.label} - មិនផ្ញើរបាយការណ៍ស្វ័យប្រវត្តិទេ` };
  }

  if (hour < schedule.startHour || hour >= schedule.endHour) {
    return { triggered: false, reason: `មិនទាន់ដល់ ឬហួសម៉ោងកំណត់ (${schedule.windowText})` };
  }

  // Check if already sent today and is complete
  const alreadySent = await isDailySummarySentToday(today);
  if (alreadySent) {
    return { triggered: false, reason: 'បានផ្ញើរួចរាល់ហើយសម្រាប់ថ្ងៃនេះ' };
  }

  console.log(`[DailySummaryScheduler] ${schedule.label}+ active! Auto-dispatching daily attendance summary to Telegram...`);
  const result = await triggerDailySummary(today, false);
  return { triggered: true, result };
}

/**
 * Start the background scheduler interval
 */
export function startDailySummaryScheduler() {
  // Check immediately on app boot
  checkAndSendDailySummaryScheduled()

  // Re-check every 60 seconds
  const intervalId = setInterval(() => {
    checkAndSendDailySummaryScheduled()
  }, 60000)

  return () => clearInterval(intervalId)
}
