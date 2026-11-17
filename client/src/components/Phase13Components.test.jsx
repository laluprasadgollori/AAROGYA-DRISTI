import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../i18n/i18n.js';
import { AiDoctorAvatar } from './AiDoctorAvatar.jsx';
import { LanguageSwitcher } from './LanguageSwitcher.jsx';
import { HealthWorkerRegistrationPage } from '../pages/OralScreeningPages.jsx';

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({ user: { id: 'synthetic-worker', role: 'health_worker' } }),
}));

vi.mock('../services/screeningApi.js', () => ({
  screeningApi: {
    checkRegistrationDuplicates: vi.fn().mockResolvedValue([]),
    registerPatient: vi.fn(),
  },
}));

vi.mock('../services/offlineDatabase.js', () => ({
  queueOfflineOperation: vi.fn(),
}));

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('en');
  window.localStorage.clear();
});

describe('Phase 13 interface checks', () => {
  it('switches language and persists the selection', async () => {
    render(<LanguageSwitcher />);

    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), {
      target: { value: 'te' },
    });

    await waitFor(() => {
      expect(i18n.resolvedLanguage).toBe('te');
      expect(window.localStorage.getItem('aarogya-language')).toBe('te');
      expect(document.documentElement.lang).toBe('te');
    });
  });

  it.each([
    ['IDLE', 'emerald'],
    ['LISTENING', 'teal'],
    ['THINKING', 'amber'],
    ['SPEAKING', 'brand'],
    ['ERROR', 'red'],
  ])('renders the %s avatar state accessibly', (state, color) => {
    const { container } = render(
      <AiDoctorAvatar gender="female" mode="cached" state={state} visemeStream={[]} />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      i18n.t(`aiDoctor.states.${state.toLowerCase()}`),
    );
    expect(screen.getByRole('region')).toHaveClass(
      color === 'brand' ? 'border-brand' : `border-${color}-500`,
    );
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('keeps synthetic registration disabled until duplicate review and required consents', async () => {
    render(<HealthWorkerRegistrationPage />);

    expect(screen.getByText('SIMULATION - NOT FOR CLINICAL USE')).toBeInTheDocument();
    const saveButton = screen.getByRole('button', { name: 'Save registration' });
    expect(saveButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Synthetic Person' } });
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '46' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+910000000001' } });
    fireEvent.change(screen.getByLabelText('Village'), { target: { value: 'G. Madugula' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check possible matches' }));

    await waitFor(() => expect(saveButton).toBeDisabled());
    fireEvent.click(screen.getByLabelText('The patient agrees to an oral examination.'));
    fireEvent.click(
      screen.getByLabelText(
        'The patient agrees to processing these synthetic care-navigation records.',
      ),
    );

    await waitFor(() => expect(saveButton).toBeEnabled());
  });

  it('renders only the configured secure stream in live mode', () => {
    const { container } = render(
      <AiDoctorAvatar
        gender="male"
        mode="live"
        state="SPEAKING"
        streamUrl="https://avatar.example.test/demo.mp4"
      />,
    );

    expect(container.querySelector('video')).toHaveAttribute(
      'src',
      'https://avatar.example.test/demo.mp4',
    );
  });

  it.each(['male', 'female'])('renders an original %s Indian doctor illustration', (gender) => {
    render(<AiDoctorAvatar gender={gender} mode="cached" state="IDLE" visemeStream={[]} />);

    expect(screen.getByRole('region')).toHaveAccessibleName(
      `Original illustrated ${gender[0].toUpperCase()}${gender.slice(1)} Indian AI health assistant avatar`,
    );
    expect(screen.getByText('Synthetic illustration')).toBeInTheDocument();
    expect(screen.getByText('AI Health Assistant - not a human doctor')).toBeInTheDocument();
  });
});
