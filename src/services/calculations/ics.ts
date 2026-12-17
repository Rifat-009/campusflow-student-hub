import type {CalendarEvent, Course} from '@/src/types/domain';

function formatIcsDateTime(dateStr: string, timeStr: string): string {
  // Formats local YYYY-MM-DD and HH:mm into floating local ICS timestamp YYYYMMDDTHHMMSS
  const cleanDate = dateStr.replace(/-/g, '');
  const [hh = '09', mm = '00'] = timeStr.split(':');
  return `${cleanDate}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function generateIcsContent(events: CalendarEvent[], courses: Course[]): string {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CampusFlow//Student Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const ev of events) {
    const course = ev.courseId ? courseMap.get(ev.courseId) : undefined;
    const summary = course ? `[${course.code}] ${ev.title}` : ev.title;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@campusflow.local`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatIcsDateTime(ev.date, ev.startTime)}`);
    lines.push(`DTEND:${formatIcsDateTime(ev.date, ev.endTime)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }
    if (ev.notes) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.notes)}`);
    }
    lines.push(`CATEGORIES:${ev.category.toUpperCase()}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
