export function sumAttendanceRecordHours(records) {
  if (!Array.isArray(records) || records.length === 0) return 0;
  return records.reduce((sum, r) => sum + (Number(r.hours) || Number(r.periods) || 1), 0);
}

export function getInvitationAbsenceStats(student = {}) {
  const days =
    [student.absences, student.absent, student.totalAbsences, student.absentAtResolution]
      .map((v) => Number(v))
      .find((n) => Number.isFinite(n) && n > 0) || 0;

  const recordsHours = sumAttendanceRecordHours(
    student.cycleRecords || student.records || student.clearedAttendanceRecords
  );

  const hours =
    [
      student.totalHours,
      (Number(student.absentHours) || 0) + (Number(student.leaveHours) || 0),
      student.absentHours,
      student.hours,
      student.hoursAtResolution,
      student.lifetimeTotalHours,
      student.totalAbsentHours,
      recordsHours,
    ]
      .map((v) => Number(v))
      .find((n) => Number.isFinite(n) && n > 0) || 0;

  return { days, hours };
}
