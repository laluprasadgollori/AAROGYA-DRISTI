import { useState } from 'react';
import PropTypes from 'prop-types';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function FormField({ id, label, error, type, ...props }) {
  const { t } = useTranslation();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const errorId = `${id}-error`;
  const isPassword = type === 'password';
  const inputType = isPassword && passwordVisible ? 'text' : type;

  return (
    <div className="space-y-1">
      <label className="block text-sm font-semibold" htmlFor={id}>
        {label}
      </label>
      <div className={isPassword ? 'relative' : undefined}>
        <input
          aria-describedby={error ? errorId : undefined}
          aria-invalid={Boolean(error)}
          className={`min-h-touch w-full rounded-xl border-border bg-surface px-4 text-ink${isPassword ? ' pr-16' : ''}`}
          id={id}
          name={id}
          type={inputType}
          {...props}
        />
        {isPassword && (
          <button
            aria-label={t(passwordVisible ? 'auth.hidePassword' : 'auth.showPassword')}
            aria-pressed={passwordVisible}
            className="absolute right-2 top-1/2 inline-flex min-h-touch -translate-y-1/2 items-center justify-center rounded-lg px-2 text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            onClick={() => setPasswordVisible((visible) => !visible)}
            title={t(passwordVisible ? 'auth.hidePassword' : 'auth.showPassword')}
            type="button"
          >
            {passwordVisible ? (
              <EyeOff aria-hidden="true" size={20} />
            ) : (
              <Eye aria-hidden="true" size={20} />
            )}
          </button>
        )}
      </div>
      {error && (
        <p className="text-sm text-rose-800" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

FormField.propTypes = {
  id: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  error: PropTypes.string,
  type: PropTypes.string,
};
