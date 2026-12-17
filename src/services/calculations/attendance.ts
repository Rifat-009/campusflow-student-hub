import type {ClassSession, ExcusedPolicy} from '@/src/types/domain';

export interface AttendanceStats {
  totalRecorded: number;
  presentCount: number;
  absentCount: number;
  excusedCount: number;
  countedClasses: number;
  effectivePresent: number;
  percentage: number | null; // null when countedClasses === 0
  targetPercent: number;
  meetsTarget: boolean;
}

export interface AttendanceSimulationResult {
  currentPercentage: number | null;
  projectedPercentage: number | null;
  projectedPresent: number;
  projectedCounted: number;
  classesNeededToReachTarget: number | null; // null if impossible (e.g., 100% target with existing absence)
  maxAllowableFutureAbsences: number; // 0 if already below target or target is 100%
  isTargetImpossible: boolean;
  statusMessage: string;
}

export function calculateAttendanceStats(
  sessions: ClassSession[],
  excusedPolicy: ExcusedPolicy,
  targetPercent = 75,
): AttendanceStats {
  let presentCount = 0;
  let absentCount = 0;
  let excusedCount = 0;

  for (const s of sessions) {
    if (s.status === 'present') presentCount += 1;
    else if (s.status === 'absent') absentCount += 1;
    else excusedCount += 1;
  }

  let effectivePresent = presentCount;
  let countedClasses = presentCount + absentCount;

  if (excusedPolicy === 'count_as_present') {
    effectivePresent += excusedCount;
    countedClasses += excusedCount;
  } else if (excusedPolicy === 'count_as_absent') {
    countedClasses += excusedCount;
  }

  const percentage =
    countedClasses > 0 ? Number(((effectivePresent / countedClasses) * 100).toFixed(2)) : null;

  const meetsTarget = percentage !== null ? percentage >= targetPercent : true;

  return {
    totalRecorded: sessions.length,
    presentCount,
    absentCount,
    excusedCount,
    countedClasses,
    effectivePresent,
    percentage,
    targetPercent,
    meetsTarget,
  };
}

/**
 * Attendance Risk Simulator:
 * Computes projected attendance after hypothetical future classes,
 * exact consecutive present classes needed to hit target,
 * and maximum allowable future absences while remaining >= target.
 */
export function simulateAttendance(
  stats: AttendanceStats,
  futurePresent: number,
  futureAbsent: number,
  targetOverride?: number,
): AttendanceSimulationResult {
  const target = Math.min(100, Math.max(0, targetOverride ?? stats.targetPercent));
  const safePresentAdd = Math.max(0, Math.floor(futurePresent));
  const safeAbsentAdd = Math.max(0, Math.floor(futureAbsent));

  const projectedPresent = stats.effectivePresent + safePresentAdd;
  const projectedCounted = stats.countedClasses + safePresentAdd + safeAbsentAdd;

  const projectedPercentage =
    projectedCounted > 0 ? Number(((projectedPresent / projectedCounted) * 100).toFixed(2)) : null;

  const t = target / 100;
  const baseP = projectedPresent;
  const baseC = projectedCounted;

  // Handle target === 100% edge case
  if (target >= 100) {
    const hasAnyAbsence = baseC > baseP;
    if (hasAnyAbsence) {
      return {
        currentPercentage: stats.percentage,
        projectedPercentage,
        projectedPresent,
        projectedCounted,
        classesNeededToReachTarget: null,
        maxAllowableFutureAbsences: 0,
        isTargetImpossible: true,
        statusMessage: 'A 100% target cannot be reached once an absence has been recorded.',
      };
    }
    return {
      currentPercentage: stats.percentage,
      projectedPercentage,
      projectedPresent,
      projectedCounted,
      classesNeededToReachTarget: baseC === 0 ? 1 : 0,
      maxAllowableFutureAbsences: 0,
      isTargetImpossible: false,
      statusMessage:
        baseC === 0
          ? 'Attend the first class to establish 100% attendance.'
          : 'Currently at 100%; zero future absences are allowed.',
    };
  }

  // Handle 0 counted classes edge case
  if (baseC === 0) {
    return {
      currentPercentage: stats.percentage,
      projectedPercentage,
      projectedPresent,
      projectedCounted,
      classesNeededToReachTarget: target > 0 ? 1 : 0,
      maxAllowableFutureAbsences: 0,
      isTargetImpossible: false,
      statusMessage:
        target > 0
          ? 'No counted classes yet. Attending the next class gives 100%.'
          : 'Target is 0%.',
    };
  }

  const currentProjectedRatio = baseP / baseC;

  // Classes needed to reach target: (baseP + x) / (baseC + x) >= t
  // => baseP + x >= t * baseC + t * x
  // => x * (1 - t) >= t * baseC - baseP
  // => x >= (t * baseC - baseP) / (1 - t)
  let classesNeeded = 0;
  if (currentProjectedRatio < t) {
    const raw = (t * baseC - baseP) / (1 - t);
    classesNeeded = Math.max(0, Math.ceil(raw - 1e-9));
  }

  // Max allowable future absences while maintaining >= t:
  // baseP / (baseC + y) >= t  (if t > 0)
  // => baseP >= t * baseC + t * y
  // => y <= (baseP - t * baseC) / t
  let maxAbsences = 0;
  if (t === 0) {
    maxAbsences = Infinity;
  } else if (currentProjectedRatio >= t) {
    const raw = (baseP - t * baseC) / t;
    maxAbsences = Math.max(0, Math.floor(raw + 1e-9));
  }

  let statusMessage = '';
  if (currentProjectedRatio >= t) {
    statusMessage =
      maxAbsences === Infinity
        ? 'Target is 0%; all absences are permitted.'
        : maxAbsences === 0
          ? `On target (${projectedPercentage}%), but missing the next class drops below ${target}%.`
          : `On target (${projectedPercentage}%). You can miss up to ${maxAbsences} ${maxAbsences === 1 ? 'class' : 'classes'} and stay at or above ${target}%.`;
  } else {
    statusMessage = `Below ${target}% target (${projectedPercentage}%). Attend ${classesNeeded} consecutive ${classesNeeded === 1 ? 'class' : 'classes'} to reach ${target}%.`;
  }

  return {
    currentPercentage: stats.percentage,
    projectedPercentage,
    projectedPresent,
    projectedCounted,
    classesNeededToReachTarget: classesNeeded,
    maxAllowableFutureAbsences: Number.isFinite(maxAbsences) ? maxAbsences : 999,
    isTargetImpossible: false,
    statusMessage,
  };
}
