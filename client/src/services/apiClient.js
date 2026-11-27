import axios from 'axios';
import i18n from '../i18n/i18n.js';
import { showToast } from '../utils/toast.js';

export const apiClient = axios.create({
  baseURL: 'https://aarogya-dristi-backend.onrender.com',
  timeout: 10000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

let accessToken = null;

export function setAccessToken(token) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

apiClient.interceptors.request.use((config) => {
  if (accessToken && !config._authToken && !config._skipAuth) config._authToken = accessToken;
  if (config._authToken && !config._skipAuth)
    config.headers.Authorization = `Bearer ${config._authToken}`;
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    if (status === 401) return Promise.reject(error);
    const errorKeyByCode = {
      ACCOUNT_LOCKED: 'errors.accountLocked',
      FORBIDDEN: 'errors.forbidden',
      INVALID_CREDENTIALS: 'errors.invalidCredentials',
      INVALID_MFA_CODE: 'errors.invalidMfa',
      INVALID_RESET_TOKEN: 'errors.invalidReset',
      LOGIN_RATE_LIMITED: 'errors.rateLimited',
      NOT_FOUND: 'errors.notFound',
      PASSWORD_CHANGE_REQUIRED: 'errors.passwordChangeRequired',
      RATE_LIMITED: 'errors.rateLimited',
      SESSION_IDLE_TIMEOUT: 'errors.sessionExpired',
      VALIDATION_ERROR: 'errors.validation',
    };
    const code = error.response?.data?.error?.code;
    const message = !error.response
      ? i18n.t('errors.network')
      : status >= 500
        ? i18n.t('errors.server')
        : i18n.t(errorKeyByCode[code] || 'errors.generic');

    showToast(message);
    return Promise.reject(error);
  },
);
