import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthCard } from '../components/AuthCard.jsx';
import { FormField } from '../components/FormField.jsx';
import { apiClient } from '../services/apiClient.js';
import { fieldErrors as getFieldErrors, friendlyAuthError } from '../utils/authErrors.js';
import { useConnectivity } from '../hooks/useConnectivity.js';
import { queueOfflineOperation } from '../services/offlineDatabase.js';

const initialValues = {
  name: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
  age: '',
  dob: '',
  sex: '',
  village: '',
  habitation: '',
  gramPanchayat: '',
  mandal: '',
  phc: '',
  district: '',
  state: '',
  pinCode: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelationship: '',
  allergies: '',
  medicalHistory: '',
};

function registrationFieldErrors(error) {
  const errors = getFieldErrors(error);
  return {
    ...errors,
    ...(errors['emergencyContact.name'] && {
      emergencyContactName: errors['emergencyContact.name'],
    }),
    ...(errors['emergencyContact.phone'] && {
      emergencyContactPhone: errors['emergencyContact.phone'],
    }),
    ...(errors['emergencyContact.relationship'] && {
      emergencyContactRelationship: errors['emergencyContact.relationship'],
    }),
  };
}

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const qrToken = searchParams.get('qr');
  const { isOnline } = useConnectivity();
  const [values, setValues] = useState(initialValues);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [qrStatus, setQrStatus] = useState(qrToken ? 'checking' : 'none');
  const [patientCode, setPatientCode] = useState('');
  const [registrationQr, setRegistrationQr] = useState(null);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrError, setQrError] = useState('');

  useEffect(() => {
    if (!qrToken) return undefined;
    let active = true;
    apiClient
      .get(`/qr/validate/${encodeURIComponent(qrToken)}`)
      .then(({ data }) => {
        if (!active) return;
        setQrStatus(data.valid ? 'valid' : 'invalid');
        if (!data.valid) setError(t('auth.qrInvalid'));
      })
      .catch(() => {
        if (!active) return;
        setQrStatus('invalid');
        setError(t('auth.qrValidateError'));
      });
    return () => {
      active = false;
    };
  }, [qrToken, t]);

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: '' }));
  }

  async function generateRegistrationQr() {
    setQrError('');
    setQrBusy(true);
    try {
      const { data } = await apiClient.post('/qr/generate', { purpose: 'registration' });
      setRegistrationQr(data);
    } catch (requestError) {
      setQrError(friendlyAuthError(requestError, t));
    } finally {
      setQrBusy(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    const errors = {};
    if (values.name.trim().length < 2) errors.name = t('auth.errorName');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = t('auth.errorEmail');
    if (!/^[+\d][\d\s()-]{7,19}$/.test(values.phone)) errors.phone = t('auth.errorPhone');
    if (
      values.password.length < 12 ||
      !/[a-z]/.test(values.password) ||
      !/[A-Z]/.test(values.password) ||
      !/\d/.test(values.password) ||
      !/[^A-Za-z0-9]/.test(values.password)
    )
      errors.password = t('auth.errorPassword');
    if (values.confirmPassword !== values.password)
      errors.confirmPassword = t('auth.errorConfirmPassword');
    if (!values.sex) errors.sex = t('auth.errorRequired');
    if (!values.village.trim()) errors.village = t('auth.errorRequired');
    if (values.pinCode && !/^\d{6}$/.test(values.pinCode.trim()))
      errors.pinCode = t('auth.errorPinCode');
    if (!values.age && !values.dob) errors.age = t('auth.errorAge');
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }

    const payload = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      password: values.password,
      sex: values.sex,
      village: values.village.trim(),
    };
    if (values.age) payload.age = Number(values.age);
    if (values.dob) payload.dob = values.dob;
    for (const field of ['habitation', 'gramPanchayat', 'mandal', 'phc']) {
      if (values[field].trim()) payload[field] = values[field].trim();
    }
    for (const field of ['district', 'state', 'pinCode', 'allergies', 'medicalHistory']) {
      if (values[field].trim()) payload[field] = values[field].trim();
    }
    if (
      values.emergencyContactName.trim() ||
      values.emergencyContactPhone.trim() ||
      values.emergencyContactRelationship.trim()
    ) {
      payload.emergencyContact = {
        name: values.emergencyContactName.trim(),
        phone: values.emergencyContactPhone.trim(),
        relationship: values.emergencyContactRelationship.trim(),
      };
    }

    setBusy(true);
    try {
      if (qrToken && (!isOnline || qrStatus !== 'valid')) {
        setError(t('auth.qrNeedsConnection'));
        return;
      }
      if (isOnline) {
        const { data } = qrToken
          ? await apiClient.post('/qr/register', { ...payload, token: qrToken })
          : await apiClient.post('/auth/register', payload);
        setPatientCode(data.patient?.patientCode || '');
      } else {
        await queueOfflineOperation('patient_registration', payload, 'guest');
        navigate('/login?registered=pending', { replace: true });
      }
    } catch (requestError) {
      if (requestError.code === 'ERR_NETWORK') {
        try {
          await queueOfflineOperation('patient_registration', payload, 'guest');
          navigate('/login?registered=pending', { replace: true });
        } catch {
          setError(t('offline.registrationSaveError'));
        }
      } else {
        setFieldErrors(registrationFieldErrors(requestError));
        setError(friendlyAuthError(requestError, t));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={t('auth.registerTitle')} description={t('auth.registerDescription')}>
      {patientCode && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4" role="status">
          <p className="font-semibold">{t('auth.registrationComplete')}</p>
          <p className="mt-1">{t('patient.patientCode')}: <strong>{patientCode}</strong></p>
          <Link className="mt-3 inline-flex min-h-touch items-center font-semibold text-brand" to="/login">
            {t('auth.continueToLogin')}
          </Link>
        </div>
      )}
      {qrToken && qrStatus === 'checking' && <p role="status">{t('auth.qrChecking')}</p>}
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && (
          <p className="rounded-xl bg-rose-50 p-3 text-rose-900" role="alert">
            {error}
          </p>
        )}
        <FormField
          autoComplete="name"
          error={fieldErrors.name}
          id="name"
          label={t('auth.name')}
          onChange={(e) => update('name', e.target.value)}
          required
          value={values.name}
        />
        <FormField
          autoComplete="email"
          error={fieldErrors.email}
          id="email"
          label={t('auth.email')}
          onChange={(e) => update('email', e.target.value)}
          required
          type="email"
          value={values.email}
        />
        <FormField
          autoComplete="tel"
          error={fieldErrors.phone}
          id="phone"
          label={t('auth.phone')}
          onChange={(e) => update('phone', e.target.value)}
          required
          type="tel"
          value={values.phone}
        />
        <FormField
          autoComplete="new-password"
          error={fieldErrors.password}
          id="password"
          label={t('auth.password')}
          onChange={(e) => update('password', e.target.value)}
          required
          type="password"
          value={values.password}
        />
        <p className="-mt-2 text-sm text-muted">{t('auth.passwordRules')}</p>
        <FormField
          autoComplete="new-password"
          error={fieldErrors.confirmPassword}
          id="confirmPassword"
          label={t('auth.confirmPassword')}
          onChange={(e) => update('confirmPassword', e.target.value)}
          required
          type="password"
          value={values.confirmPassword}
        />
        <div className="space-y-1">
          <label className="block text-sm font-semibold" htmlFor="sex">
            {t('auth.sex')}
          </label>
          <select
            className="min-h-touch w-full rounded-xl border-border bg-surface px-4 text-ink"
            id="sex"
            onChange={(e) => update('sex', e.target.value)}
            required
            value={values.sex}
          >
            <option value="">{t('auth.selectSex')}</option>
            {['female', 'male', 'other', 'unknown'].map((option) => (
              <option key={option} value={option}>
                {t(`auth.${option}`)}
              </option>
            ))}
          </select>
          {fieldErrors.sex && <p className="text-sm text-rose-800">{fieldErrors.sex}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            error={fieldErrors.age}
            id="age"
            label={t('auth.age')}
            max="125"
            min="0"
            onChange={(e) => update('age', e.target.value)}
            type="number"
            value={values.age}
          />
          <FormField
            error={fieldErrors.dob}
            id="dob"
            label={t('auth.dob')}
            onChange={(e) => update('dob', e.target.value)}
            type="date"
            value={values.dob}
          />
        </div>
        <FormField
          error={fieldErrors.village}
          id="village"
          label={t('auth.village')}
          onChange={(e) => update('village', e.target.value)}
          required
          value={values.village}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="habitation"
            label={t('auth.habitation')}
            onChange={(e) => update('habitation', e.target.value)}
            value={values.habitation}
          />
          <FormField
            id="gramPanchayat"
            label={t('auth.gramPanchayat')}
            onChange={(e) => update('gramPanchayat', e.target.value)}
            value={values.gramPanchayat}
          />
          <FormField
            id="mandal"
            label={t('auth.mandal')}
            onChange={(e) => update('mandal', e.target.value)}
            value={values.mandal}
          />
          <FormField
            id="phc"
            label={t('auth.phc')}
            onChange={(e) => update('phc', e.target.value)}
            value={values.phc}
          />
          <FormField
            id="district"
            label={t('auth.district')}
            onChange={(e) => update('district', e.target.value)}
            value={values.district}
          />
          <FormField
            id="state"
            label={t('auth.state')}
            onChange={(e) => update('state', e.target.value)}
            value={values.state}
          />
          <FormField
            error={fieldErrors.pinCode}
            id="pinCode"
            label={t('auth.pinCode')}
            maxLength={6}
            onChange={(e) => update('pinCode', e.target.value)}
            inputMode="numeric"
            value={values.pinCode}
          />
        </div>
        <h2 className="pt-2 font-semibold">{t('auth.emergencyContact')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            error={fieldErrors.emergencyContactName}
            id="emergencyContactName"
            label={t('auth.contactName')}
            onChange={(e) => update('emergencyContactName', e.target.value)}
            value={values.emergencyContactName}
          />
          <FormField
            error={fieldErrors.emergencyContactPhone}
            id="emergencyContactPhone"
            label={t('auth.contactPhone')}
            onChange={(e) => update('emergencyContactPhone', e.target.value)}
            type="tel"
            value={values.emergencyContactPhone}
          />
          <FormField
            error={fieldErrors.emergencyContactRelationship}
            id="emergencyContactRelationship"
            label={t('auth.contactRelationship')}
            onChange={(e) => update('emergencyContactRelationship', e.target.value)}
            value={values.emergencyContactRelationship}
          />
        </div>
        <label className="grid gap-2">
          {t('auth.allergies')}
          <textarea
            className="min-h-24 w-full rounded-xl border border-border bg-surface px-4 py-3 text-ink"
            onChange={(e) => update('allergies', e.target.value)}
            value={values.allergies}
          />
        </label>
        <label className="grid gap-2">
          {t('auth.medicalHistory')}
          <textarea
            className="min-h-24 w-full rounded-xl border border-border bg-surface px-4 py-3 text-ink"
            onChange={(e) => update('medicalHistory', e.target.value)}
            value={values.medicalHistory}
          />
        </label>
        <button
          className="min-h-touch w-full rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-60"
          disabled={busy || Boolean(patientCode) || (qrToken && qrStatus !== 'valid')}
          type="submit"
        >
          {t('auth.register')}
        </button>
      </form>
      {!qrToken && (
        <section className="mt-6 border-t border-border pt-5">
          <h2 className="font-semibold">{t('auth.registrationQrTitle')}</h2>
          <p className="mt-2 text-sm text-muted">{t('auth.registrationQrDescription')}</p>
          {qrError && (
            <p className="mt-3 text-rose-800" role="alert">
              {qrError}
            </p>
          )}
          {registrationQr && (
            <div className="mt-4 grid justify-items-start gap-3" role="status">
              <img
                alt={t('auth.registrationQrAlt')}
                className="h-52 w-52 rounded-xl border border-border bg-white p-2"
                src={registrationQr.qrCodeDataUrl}
              />
              <a className="font-semibold underline" href={registrationQr.url}>
                {t('auth.openRegistrationQrLink')}
              </a>
              <p className="text-sm text-muted">
                {t('auth.registrationQrExpires')}{' '}
                {new Date(registrationQr.expiresAt).toLocaleString()}
              </p>
            </div>
          )}
          <button
            className="mt-4 min-h-touch rounded-xl border border-border px-4 py-3 font-semibold disabled:opacity-60"
            disabled={qrBusy}
            onClick={generateRegistrationQr}
            type="button"
          >
            {qrBusy ? t('auth.qrGenerating') : t('auth.generateRegistrationQr')}
          </button>
        </section>
      )}
      <p className="mt-5 text-sm">
        {t('auth.haveAccount')}{' '}
        <Link className="underline" to="/login">
          {t('auth.login')}
        </Link>
      </p>
    </AuthCard>
  );
}
