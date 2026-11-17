import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { DepartmentsPage } from './DepartmentsPage.jsx';
import { PortalSelectionPage } from './PortalSelectionPage.jsx';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        accounts: [
          { email: 'admin@oralcare.demo', password: 'Admin@123', portal: 'admin' },
          { email: 'doctor@oralcare.demo', password: 'Doctor@123', portal: 'doctor' },
          { email: 'patient@oralcare.demo', password: 'Patient@123', portal: 'patient' },
        ],
      }),
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderPage(Page) {
  return render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  );
}

describe('portal selection', () => {
  it('links each portal to its dedicated login and shows gated development credentials', async () => {
    renderPage(PortalSelectionPage);

    await screen.findByText('admin@oralcare.demo');
    expect(screen.getAllByRole('link', { name: 'Continue to sign in' })).toHaveLength(3);
    expect(screen.getByText('Doctor@123')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Fill demo sign-in' }).map((link) => link.href)).toEqual([
      'http://localhost/login/admin',
      'http://localhost/login/doctor',
      'http://localhost/login/patient',
    ]);
  });

  it('does not show credentials when the development gate is disabled', async () => {
    fetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    });
    renderPage(PortalSelectionPage);

    expect(await screen.findByText(/Demo credentials are disabled/i)).toBeInTheDocument();
    expect(screen.queryByText('Admin@123')).not.toBeInTheDocument();
  });
});

describe('department directory', () => {
  it('filters departments and expands sample provider details', () => {
    renderPage(DepartmentsPage);

    expect(screen.getByRole('heading', { name: 'Oral Oncology' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search departments' }), {
      target: { value: 'psychology' },
    });
    expect(screen.getByRole('heading', { name: 'Psychology' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Oral Oncology' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search departments' }), {
      target: { value: 'oral oncology' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(screen.getByText('Dr. Ananya Sharma')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Book appointment' })).toHaveAttribute(
      'href',
      '/login/patient',
    );
  });
});