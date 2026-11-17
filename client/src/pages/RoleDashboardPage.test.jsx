import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/i18n.js';
import { RoleDashboardPage } from './RoleDashboardPage.jsx';

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock('../hooks/useAuth.js', () => ({ useAuth: useAuthMock }));

afterEach(async () => {
  cleanup();
  vi.clearAllMocks();
  await i18n.changeLanguage('en');
});

function renderDashboard(role) {
  useAuthMock.mockReturnValue({ user: { role } });
  return render(
    <MemoryRouter>
      <RoleDashboardPage />
    </MemoryRouter>,
  );
}

describe('role dashboards', () => {
  it('links health workers to patient registration and screening workflows', () => {
    renderDashboard('health_worker');

    expect(screen.queryByText(/placeholder for a later phase/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Register a patient' })).toHaveAttribute(
      'href',
      '/workspace/health_worker/registration',
    );
    expect(screen.getByRole('link', { name: 'Open screening workspace' })).toHaveAttribute(
      'href',
      '/workspace/health_worker/screenings',
    );
  });

  it('links navigators to the task queue and district officers to aggregate reporting', () => {
    const { unmount } = renderDashboard('navigator');
    expect(screen.getByRole('link', { name: 'Open navigation queue' })).toHaveAttribute(
      'href',
      '/workspace/navigator/tasks',
    );
    unmount();

    renderDashboard('district_officer');
    expect(screen.getByRole('link', { name: 'Open district dashboard' })).toHaveAttribute(
      'href',
      '/workspace/district_officer/district',
    );
  });

  it('uses the sample admin dashboard only for explicitly marked demo sessions', async () => {
    useAuthMock.mockReturnValue({
      user: { role: 'super_admin', demoSession: true },
    });
    render(
      <MemoryRouter>
        <RoleDashboardPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('DEMO MODE')).toBeInTheDocument();
    expect(screen.getByText('1,250')).toBeInTheDocument();
    expect(screen.getByText('48')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /18, 24, 21/ })).toBeInTheDocument();
    screen.getByRole('button', { name: '30 days' }).click();
    expect(screen.getByRole('img', { name: /24, 31, 28/ })).toBeInTheDocument();
  });
});
