import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '../i18n/i18n.js';
import { FormField } from './FormField.jsx';

afterEach(cleanup);

describe('FormField password visibility', () => {
  it('toggles password visibility with an accessible localized control', () => {
    render(
      <FormField
        id="password"
        label={i18n.t('auth.password')}
        onChange={() => {}}
        type="password"
        value="ExamplePassword!123"
      />,
    );

    const input = screen.getByLabelText(i18n.t('auth.password'));
    expect(input).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: i18n.t('auth.showPassword') }));
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: i18n.t('auth.hidePassword') })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: i18n.t('auth.hidePassword') }));
    expect(input).toHaveAttribute('type', 'password');
  });
});
