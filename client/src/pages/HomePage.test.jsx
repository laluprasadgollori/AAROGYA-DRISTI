import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/i18n.js';
import { HomePage } from './HomePage.jsx';

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));

vi.mock('../hooks/useAuth.js', () => ({ useAuth: useAuthMock }));

beforeEach(() => {
  useAuthMock.mockReturnValue({ user: null });
});

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('en');
});

function renderHomePage() {
  return render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  );
}

describe('homepage', () => {
  it('shows the bilingual-ready landing content and synthetic AI disclosure', () => {
    renderHomePage();

    expect(
      screen.getByRole('heading', {
        name: 'Aarogya Drishti Your AI Doctor & Healthcare Companion',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Synthetic AI assistant')).toBeInTheDocument();
    expect(screen.getByText("Call India's emergency number 112.")).toBeInTheDocument();
  });

  it('routes unauthenticated care actions to the correct patient and department pages', () => {
    renderHomePage();

    expect(screen.getByRole('link', { name: 'Start screening' })).toHaveAttribute(
      'href',
      '/login/patient',
    );
    expect(screen.getByRole('link', { name: 'Book appointment' })).toHaveAttribute(
      'href',
      '/login/patient',
    );
    expect(screen.getByRole('link', { name: 'Explore departments' })).toHaveAttribute(
      'href',
      '/departments',
    );
  });

  it('routes a signed-in patient to screening and appointments', () => {
    useAuthMock.mockReturnValue({ user: { role: 'patient' } });
    renderHomePage();

    expect(screen.getByRole('link', { name: 'Start screening' })).toHaveAttribute(
      'href',
      '/workspace/patient/timeline',
    );
    expect(screen.getByRole('link', { name: 'Book appointment' })).toHaveAttribute(
      'href',
      '/workspace/patient/appointments',
    );
  });
});
