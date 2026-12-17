import {beforeEach, describe, expect, it} from 'vitest';
import {render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '@/src/App';
import {campusflowRepository} from '@/src/repositories/campusflowRepository';

describe('CampusFlow End-to-End Student Workflows', () => {
  beforeEach(async () => {
    await campusflowRepository.init();
    await campusflowRepository.clearAllData();
    window.location.hash = '#/';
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
