const errorKeys = {
  INVALID_CREDENTIALS: 'errors.invalidCredentials',
  ACCOUNT_LOCKED: 'errors.accountLocked',
  INVALID_MFA_CODE: 'errors.invalidMfa',
  INVALID_RESET_TOKEN: 'errors.invalidReset',
  ACCESS_TOKEN_EXPIRED: 'errors.sessionExpired',
  SESSION_IDLE_TIMEOUT: 'errors.sessionExpired',
  PASSWORD_CHANGE_REQUIRED: 'errors.passwordChangeRequired',
  FORBIDDEN: 'errors.forbidden',
  HOSPITAL_SCOPE_FORBIDDEN: 'errors.forbidden',
  HOSPITAL_ROLE_FORBIDDEN: 'errors.hospitalRoleForbidden',
  CARE_RELATIONSHIP_REQUIRED: 'errors.forbidden',
  EMAIL_IN_USE: 'errors.emailInUse',
  CURRENT_PASSWORD_INVALID: 'errors.currentPasswordInvalid',
  ACCOUNT_UNAVAILABLE: 'errors.accountUnavailable',
  MFA_CHALLENGE_EXPIRED: 'auth.mfaSetupExpired',
  MFA_SETUP_INCOMPLETE: 'auth.mfaSetupExpired',
  INVALID_MFA_CHALLENGE: 'auth.mfaSetupExpired',
  INVALID_REFRESH_TOKEN: 'errors.sessionExpired',
  SESSION_REVOKED: 'errors.sessionExpired',
  SESSION_NOT_FOUND: 'errors.sessionExpired',
  LOGIN_RATE_LIMITED: 'errors.rateLimited',
};

export function friendlyAuthError(error, t) {
  if (!error.response) return t('errors.network');
  if (error.response.status >= 500) return t('errors.server');
  if (error.response?.data?.error?.code === 'VALIDATION_ERROR') {
    return t('errors.validation');
  }
  const code = error.response?.data?.error?.code;
  return t(errorKeys[code] || 'errors.generic');
}

export function fieldErrors(error) {
  const details = error.response?.data?.error?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details.map(({ field, message }) => [field, message]));
}
