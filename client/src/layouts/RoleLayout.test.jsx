import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../i18n/i18n.js';
import { RoleLayout } from './RoleLayout.jsx';
import { RoleDashboardPage } from '../pages/RoleDashboardPage.jsx';

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));

vi.mock('../hooks/useAuth.js', () => ({ useAuth: useAuthMock }));

afterEach(async () => {
  cleanup();
  vi.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('role workspace navigation', () => {
  it('collapses the mobile menu and marks the active workspace route', async () => {
    useAuthMock.mockReturnValue({ signOut: vi.fn().mockResolvedValue(undefined) });

    render(
      <MemoryRouter initialEntries={['/workspace/patient/medical-records']}>
        <RoleLayout role="patient">
          <h1>Medical records</h1>
        </RoleLayout>
      </MemoryRouter>,
    );

    const navigation = screen.getByRole('navigation', {
      name: i18n.t('roles.workspaceNavigation'),
    });
    expect(navigation).toHaveClass('hidden');
    expect(screen.getByRole('link', { name: i18n.t('patient.medicalRecords') })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const toggle = screen.getByRole('button', { name: i18n.t('roles.openNavigation') });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(navigation).toHaveClass('grid');

    fireEvent.click(screen.getByRole('link', { name: i18n.t('patient.myAppointments') }));
    await waitFor(() => expect(toggle).toHaveAttribute('aria-expanded', 'false'));
  });

  it.each([
    ['hospital_admin', '/workspace/hospital_admin/console'],
    ['super_admin', '/workspace/super_admin/console'],
  ])('routes %s to its database-backed console', async (role, consolePath) => {
    useAuthMock.mockReturnValue({ user: { role } });

    render(
      <MemoryRouter initialEntries={[`/workspace/${role}`]}>
        <Routes>
          <Route element={<RoleDashboardPage />} path="/workspace/:role" />
          <Route element={<h1>Database-backed admin console</h1>} path={consolePath} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Database-backed admin console' })).toBeVisible(),
    );
  });
});
