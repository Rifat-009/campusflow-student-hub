import type {GradeBoundary, GradeRecord, GradingScale, RetakePolicy, Semester} from '@/src/types/domain';

export const DEFAULT_GRADING_SCALES: GradingScale[] = [
  {
    id: 'us-4.0',
    name: 'US 4.0 Standard',
    maxPoints: 4.0,
    boundaries: [
      {letter: 'A', minScore: 93, points: 4.0},
      {letter: 'A-', minScore: 90, points: 3.7},
      {letter: 'B+', minScore: 87, points: 3.3},
      {letter: 'B', minScore: 83, points: 3.0},
      {letter: 'B-', minScore: 80, points: 2.7},
      {letter: 'C+', minScore: 77, points: 2.3},
      {letter: 'C', minScore: 73, points: 2.0},
      {letter: 'C-', minScore: 70, points: 1.7},
      {letter: 'D+', minScore: 67, points: 1.3},
      {letter: 'D', minScore: 60, points: 1.0},
      {letter: 'F', minScore: 0, points: 0.0},
    ],
  },
  {
    id: 'us-4.33',
    name: 'US 4.33 Scale (with A+)',
    maxPoints: 4.33,
    boundaries: [
      {letter: 'A+', minScore: 97, points: 4.33},
      {letter: 'A', minScore: 93, points: 4.0},
      {letter: 'A-', minScore: 90, points: 3.7},
      {letter: 'B+', minScore: 87, points: 3.3},
      {letter: 'B', minScore: 83, points: 3.0},
      {letter: 'B-', minScore: 80, points: 2.7},
      {letter: 'C+', minScore: 77, points: 2.3},
      {letter: 'C', minScore: 73, points: 2.0},
      {letter: 'C-', minScore: 70, points: 1.7},
      {letter: 'D', minScore: 60, points: 1.0},
      {letter: 'F', minScore: 0, points: 0.0},
    ],
  },
  {
    id: 'cgpa-10.0',
    name: '10-Point CGPA Scale',
    maxPoints: 10.0,
    boundaries: [
      {letter: 'O / S', minScore: 90, points: 10.0},
      {letter: 'A+', minScore: 80, points: 9.0},
      {letter: 'A', minScore: 70, points: 8.0},
      {letter: 'B+', minScore: 60, points: 7.0},
      {letter: 'B', minScore: 55, points: 6.0},
      {letter: 'C', minScore: 50, points: 5.0},
      {letter: 'P', minScore: 40, points: 4.0},
      {letter: 'F', minScore: 0, points: 0.0},
    ],
  },
  {
    id: 'uk-4.0',
    name: 'UK Honours Equivalent (4.0)',
    maxPoints: 4.0,
    boundaries: [
      {letter: 'First (70+)', minScore: 70, points: 4.0},
      {letter: '2:1 (60-69)', minScore: 60, points: 3.3},
      {letter: '2:2 (50-59)', minScore: 50, points: 2.7},
      {letter: 'Third (40-49)', minScore: 40, points: 2.0},
      {letter: 'Fail (<40)', minScore: 0, points: 0.0},
    ],
  },
];

export function scoreToGradeBoundary(score: number, scale: GradingScale): GradeBoundary {
  const sorted = [...scale.boundaries].sort((a, b) => b.minScore - a.minScore);
  for (const boundary of sorted) {
    if (score >= boundary.minScore) {
      return boundary;
    }
  }
  return sorted[sorted.length - 1] ?? {letter: 'F', minScore: 0, points: 0};
}

export interface GpaSummary {
  gpa: number;
  totalCredits: number;
  totalQualityPoints: number;
  countedRecords: GradeRecord[];
  excludedRecords: GradeRecord[];
}

/**
 * Resolves retake rules across cumulative records.
 * Group key is courseCode normalized (uppercased & trimmed) so retakes match cleanly.
 */
export function applyRetakePolicy(
  records: GradeRecord[],
  policy: RetakePolicy,
): {counted: GradeRecord[]; excluded: GradeRecord[]} {
  if (policy === 'include_all') {
    return {counted: records, excluded: []};
  }

  const grouped = new Map<string, GradeRecord[]>();
  for (const rec of records) {
    const key = rec.courseCode.trim().toUpperCase();
    const list = grouped.get(key) ?? [];
    list.push(rec);
    grouped.set(key, list);
  }

  const counted: GradeRecord[] = [];
  const excluded: GradeRecord[] = [];

  for (const group of grouped.values()) {
    if (group.length === 1) {
      counted.push(group[0]);
      continue;
    }

    const sortedByRecency = [...group].sort((a, b) => {
      const aTime = Date.parse(a.createdAt) || 0;
      const bTime = Date.parse(b.createdAt) || 0;
      return bTime - aTime;
    });

    if (policy === 'latest_only') {
      counted.push(sortedByRecency[0]);
      excluded.push(...sortedByRecency.slice(1));
    } else {
      // replace_lowest: keep highest gradePoints (break ties by latest)
      const sortedByHighest = [...sortedByRecency].sort((a, b) => b.gradePoints - a.gradePoints);
      counted.push(sortedByHighest[0]);
      excluded.push(...sortedByHighest.slice(1));
    }
  }

  return {counted, excluded};
}

export function calculateSemesterGpa(records: GradeRecord[]): GpaSummary {
  let totalCredits = 0;
  let totalQualityPoints = 0;

  for (const r of records) {
    if (r.credits <= 0) continue;
    totalCredits += r.credits;
    totalQualityPoints += r.credits * r.gradePoints;
  }

  const gpa = totalCredits > 0 ? totalQualityPoints / totalCredits : 0;

  return {
    gpa: Number(gpa.toFixed(3)),
    totalCredits: Number(totalCredits.toFixed(2)),
    totalQualityPoints: Number(totalQualityPoints.toFixed(3)),
    countedRecords: records,
    excludedRecords: [],
  };
}

export function calculateCumulativeCgpa(
  records: GradeRecord[],
  policy: RetakePolicy = 'replace_lowest',
): GpaSummary {
  const {counted, excluded} = applyRetakePolicy(records, policy);
  let totalCredits = 0;
  let totalQualityPoints = 0;

  for (const r of counted) {
    if (r.credits <= 0) continue;
    totalCredits += r.credits;
    totalQualityPoints += r.credits * r.gradePoints;
  }

  const gpa = totalCredits > 0 ? totalQualityPoints / totalCredits : 0;

  return {
    gpa: Number(gpa.toFixed(3)),
    totalCredits: Number(totalCredits.toFixed(2)),
    totalQualityPoints: Number(totalQualityPoints.toFixed(3)),
    countedRecords: counted,
    excludedRecords: excluded,
  };
}

export interface SemesterGpaBreakdown {
  semester: Semester;
  semesterGpa: number;
  cumulativeCgpa: number;
  credits: number;
  recordsCount: number;
}

export function calculateGpaProgression(
  semesters: Semester[],
  records: GradeRecord[],
  policy: RetakePolicy,
): SemesterGpaBreakdown[] {
  const sortedSemesters = [...semesters].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const accumulated: GradeRecord[] = [];
  const results: SemesterGpaBreakdown[] = [];

  for (const sem of sortedSemesters) {
    const semRecords = records.filter((r) => r.semesterId === sem.id);
    if (semRecords.length === 0) continue;
    accumulated.push(...semRecords);
    const semSummary = calculateSemesterGpa(semRecords);
    const cumSummary = calculateCumulativeCgpa(accumulated, policy);
    results.push({
      semester: sem,
      semesterGpa: semSummary.gpa,
      cumulativeCgpa: cumSummary.gpa,
      credits: semSummary.totalCredits,
      recordsCount: semRecords.length,
    });
  }

  return results;
}

export interface GradeSimulationOverride {
  recordId: string;
  simulatedLetter: string;
  simulatedPoints: number;
}

export function simulateGrades(
  records: GradeRecord[],
  overrides: GradeSimulationOverride[],
  policy: RetakePolicy,
): {actual: GpaSummary; simulated: GpaSummary; delta: number} {
  const actual = calculateCumulativeCgpa(records, policy);
  const overrideMap = new Map(overrides.map((o) => [o.recordId, o]));

  const modifiedRecords = records.map((r) => {
    const ov = overrideMap.get(r.id);
    if (!ov) return r;
    return {
      ...r,
      letterGrade: ov.simulatedLetter,
      gradePoints: ov.simulatedPoints,
    };
  });

  const simulated = calculateCumulativeCgpa(modifiedRecords, policy);
  const delta = Number((simulated.gpa - actual.gpa).toFixed(3));

  return {actual, simulated, delta};
}
