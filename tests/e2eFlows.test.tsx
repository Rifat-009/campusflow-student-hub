import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '@/src/App';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';
import {exportBackupData} from '@/src/services/backup/backupService';

describe('CampusFlow End-to-End Student Workflows', () => {
  beforeEach(async () => {
    await campusflowRepository.init();
    await campusflowRepository.clearAllData();
    window.location.hash = '#/';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('completes onboarding, course creation, attendance, tasks, GPA, focus, notes, and persists across remount', async () => {
    const user = userEvent.setup();
    const {unmount} = render(<App />);

    // 1. Configure profile
    await waitFor(
      () => {
        expect(screen.getByText(/Your CampusFlow workspace is ready/i)).toBeInTheDocument();
      },
      {timeout: 5000},
    );
    await user.click(screen.getByRole('button', {name: /Personalize Profile/i}));
    await user.type(screen.getByLabelText(/Preferred name/i), 'Alex');
    await user.click(screen.getByRole('button', {name: /Save Profile/i}));

    await waitFor(
      () => {
        expect(screen.getAllByText(/Alex/i).length).toBeGreaterThan(0);
      },
      {timeout: 5000},
    );

    // 2. Create a course
    await user.click(screen.getAllByRole('button', {name: /Add Course/i})[0]);
    await user.type(screen.getByLabelText(/Course code/i), 'CS301');
    await user.type(screen.getByLabelText(/Course title/i), 'Operating Systems');
    await user.click(screen.getByRole('button', {name: /Create Course/i}));

    await waitFor(
      () => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      },
      {timeout: 5000},
    );

    // 3. Record class & verify attendance updates
    await user.click(screen.getByRole('link', {name: /^Attendance$/i}));
    await waitFor(
      () => {
        expect(screen.getByText(/Attendance Tracker & Risk Simulator/i)).toBeInTheDocument();
      },
      {timeout: 5000},
    );
    await user.click(screen.getByRole('button', {name: /^Present$/i}));
    await waitFor(
      () => {
        expect(screen.getAllByText(/100%/i).length).toBeGreaterThan(0);
      },
      {timeout: 5000},
    );

    // 4. Create & complete an assignment
    await user.click(screen.getByRole('link', {name: /^Tasks$/i}));
    await waitFor(
      () => {
        expect(screen.getByText(/Assignments & Tasks/i)).toBeInTheDocument();
      },
      {timeout: 5000},
    );
    await user.click(screen.getByRole('button', {name: /New Task/i}));
    await user.type(screen.getByLabelText(/Title \*/i), 'Kernel Lab 1');
    await user.click(screen.getByRole('button', {name: /Create Task/i}));

    await waitFor(
      () => {
        expect(screen.getByText('Kernel Lab 1')).toBeInTheDocument();
      },
      {timeout: 5000},
    );
    await user.click(screen.getByRole('button', {name: /Mark Kernel Lab 1 complete/i}));
    await waitFor(
      () => {
        expect(screen.getByText(/100% \(1\/1\)/i)).toBeInTheDocument();
      },
      {timeout: 5000},
    );

    // 5. Calculate GPA
    await user.click(screen.getByRole('link', {name: /^Grades$/i}));
    await waitFor(
      () => {
        expect(screen.getByText(/CGPA & Grade Management/i)).toBeInTheDocument();
      },
      {timeout: 5000},
    );
    await user.click(screen.getAllByRole('button', {name: /Add Grade/i})[0]);
    await user.type(screen.getByLabelText(/Course code \*/i), 'CS301');
    await user.type(screen.getByLabelText(/Course title \*/i), 'Operating Systems');
    await user.click(screen.getByRole('button', {name: /Save Grade/i}));
    await waitFor(
      () => {
        expect(screen.getAllByText('4.00').length).toBeGreaterThan(0);
      },
      {timeout: 5000},
    );

    // 6. Record a study session directly & verify Focus Room renders it
    await campusflowRepository.saveStudySession({
      mode: 'pomodoro',
      durationSeconds: 1500,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      completed: true,
    });
    await user.click(screen.getByRole('link', {name: /^Focus Room$/i}));
    await waitFor(
      () => {
        expect(screen.getAllByText(/25m/i).length).toBeGreaterThan(0);
      },
      {timeout: 5000},
    );

    // 7. Create & save a note
    await user.click(screen.getByRole('link', {name: /^My Notes$/i}));
    await waitFor(
      () => {
        expect(screen.getByText(/My Notes & Knowledge Library/i)).toBeInTheDocument();
      },
      {timeout: 5000},
    );
    await user.click(screen.getByRole('button', {name: /New Note/i}));
    await waitFor(
      () => {
        expect(screen.getByDisplayValue('Untitled Study Note')).toBeInTheDocument();
      },
      {timeout: 5000},
    );

    // 8. Simulate page refresh by unmounting and remounting App
    unmount();
    window.location.hash = '#/';
    render(<App />);

    await waitFor(
      () => {
        expect(screen.getAllByText(/Alex/i).length).toBeGreaterThan(0);
        expect(screen.getAllByText('4.00').length).toBeGreaterThan(0);
        expect(screen.getAllByText(/100%/i).length).toBeGreaterThan(0);
      },
      {timeout: 5000},
    );
  });

  it('supports Planner event and exam creation, view switching, and ICS export', async () => {
    const user = userEvent.setup();
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    const createObjectUrlSpy = vi.fn(() => 'blob:mock-ics');
    const revokeObjectUrlSpy = vi.fn();
    URL.createObjectURL = createObjectUrlSpy;
    URL.revokeObjectURL = revokeObjectUrlSpy;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      render(<App />);
      await waitFor(() => {
        expect(screen.getByRole('link', {name: /^My Planner$/i})).toBeInTheDocument();
      });

    await user.click(screen.getByRole('link', {name: /^My Planner$/i}));
    await waitFor(() => {
      expect(screen.getByText(/Smart Academic Planner/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', {name: /^Add Event$/i}));
    await user.type(screen.getByLabelText(/Title \*/i), 'Algorithm Study Block');
    await user.click(screen.getByRole('button', {name: /Save Event/i}));

    await waitFor(() => {
      expect(screen.getAllByText('Algorithm Study Block').length).toBeGreaterThan(0);
    });

    await user.click(screen.getByRole('button', {name: /^Add Exam$/i}));
    await user.type(screen.getByLabelText(/Exam title \*/i), 'CS301 Final Exam');
    await user.click(screen.getByRole('button', {name: /Save Exam/i}));

    await waitFor(() => {
      expect(screen.getAllByText('CS301 Final Exam').length).toBeGreaterThan(0);
    });

      await user.click(screen.getByRole('button', {name: /^agenda$/i}));
      expect(screen.getByText('Algorithm Study Block')).toBeInTheDocument();
      expect(screen.getByText('CS301 Final Exam')).toBeInTheDocument();

      await user.click(screen.getByRole('button', {name: /Export ICS/i}));
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('renders Analytics Semester Health Score and factual insights from stored data', async () => {
    const user = userEvent.setup();
    const course = await campusflowRepository.saveCourse({
      code: 'MATH204',
      title: 'Linear Algebra',
      semesterId: 'sem_fall_2026',
      semesterName: 'Fall 2026',
      creditHours: 3,
      color: '#4F46E5',
      gradingScaleId: 'scale_us_4_0',
      status: 'active',
      weeklySchedule: [],
    });
    await campusflowRepository.saveClassSession({
      courseId: course.id,
      date: new Date().toISOString().slice(0, 10),
      status: 'present',
    });
    await campusflowRepository.saveStudySession({
      courseId: course.id,
      mode: 'pomodoro',
      durationSeconds: 3600,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      completed: true,
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('link', {name: /^Analytics$/i})).toBeInTheDocument();
    });

    await user.click(screen.getByRole('link', {name: /^Analytics$/i}));
    await waitFor(() => {
      expect(screen.getByText(/Student Analytics & Insights/i)).toBeInTheDocument();
      expect(screen.getByText(/Semester Health Indicator/i)).toBeInTheDocument();
      expect(screen.getByText(/Data-Driven Insights/i)).toBeInTheDocument();
    });
  });

  it('handles Explore public API errors with retry and saves results to Saved Library', async () => {
    const user = userEvent.setup();
    let callCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        callCount += 1;
        if (callCount === 1) {
          return new Response(null, {status: 503, statusText: 'Service Unavailable'});
        }
        return new Response(
          JSON.stringify({
            numFound: 1,
            docs: [
              {
                key: '/works/OL9999W',
                title: 'Distributed Systems Architecture',
                author_name: ['Martin Kleppmann'],
                first_publish_year: 2017,
                publisher: ["O'Reilly Media"],
              },
            ],
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }),
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('link', {name: /^Explore$/i})).toBeInTheDocument();
    });

    await user.click(screen.getByRole('link', {name: /^Explore$/i}));
    await waitFor(() => {
      expect(screen.getByText(/Learning Resource Explorer/i)).toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText(/Search learning resources/i),
      'distributed systems unique',
    );

    await waitFor(
      () => {
        expect(screen.getByText(/Could not fetch search results/i)).toBeInTheDocument();
      },
      {timeout: 3000},
    );

    await user.click(screen.getByRole('button', {name: /^Retry$/i}));
    await waitFor(
      () => {
        expect(screen.getByText('Distributed Systems Architecture')).toBeInTheDocument();
      },
      {timeout: 3000},
    );

    await user.click(screen.getByRole('button', {name: /^Save$/i}));
    await waitFor(() => {
      expect(screen.getByRole('button', {name: /Saved Library \(1\)/i})).toBeInTheDocument();
    });
  });

  it('updates Settings theme, persists defaults on blur, and previews JSON backup import', async () => {
    const user = userEvent.setup();
    await campusflowRepository.saveCourse({
      code: 'PHY101',
      title: 'Classical Mechanics',
      semesterId: 'sem_fall_2026',
      semesterName: 'Fall 2026',
      creditHours: 4,
      color: '#0D9488',
      gradingScaleId: 'scale_us_4_0',
      status: 'active',
      weeklySchedule: [],
    });
    const backup = await exportBackupData();
    const backupFile = new File([JSON.stringify(backup)], 'campusflow-backup.json', {
      type: 'application/json',
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('link', {name: /^Settings$/i})).toBeInTheDocument();
    });

    await user.click(screen.getByRole('link', {name: /^Settings$/i}));
    await waitFor(() => {
      expect(screen.getByText(/Settings & Data Backup/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', {name: /^Dark$/i}));
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    const attInput = screen.getByLabelText(/Default Attendance Target/i);
    await user.clear(attInput);
    await user.type(attInput, '85');
    fireEvent.blur(attInput);
    await waitFor(async () => {
      const settings = await campusflowRepository.getSettings();
      expect(settings.defaultAttendanceTarget).toBe(85);
    });

    const fileInput = screen.getByLabelText(/Choose JSON backup file/i);
    await user.upload(fileInput, backupFile);

    await waitFor(() => {
      expect(screen.getByText(/Preview Backup Before Importing/i)).toBeInTheDocument();
      expect(screen.getByText(/Courses: 1/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', {name: /Confirm & Import/i}));
    await waitFor(() => {
      expect(screen.queryByText(/Preview Backup Before Importing/i)).not.toBeInTheDocument();
    });
  });

  it('renders cleanly at mobile viewport width with working navigation drawer', async () => {
    Object.defineProperty(window, 'innerWidth', {writable: true, configurable: true, value: 375});
    window.dispatchEvent(new Event('resize'));
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', {name: /Open navigation menu/i})).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', {name: /Open navigation menu/i}));
    expect(screen.getByRole('navigation', {name: /Mobile navigation/i})).toBeInTheDocument();
  });
});
