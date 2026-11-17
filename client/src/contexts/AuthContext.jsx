import axios from 'axios';
import PropTypes from 'prop-types';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthContext } from './authContext.js';
import { apiClient, setAccessToken } from '../services/apiClient.js';
import { wipeSensitiveOfflineData } from '../services/offlineDatabase.js';

const refreshClient = axios.create({ withCredentials: true, timeout: 10000 });
const offlineIdentityKey = 'aarogya-offline-identity';
const validRoles = new Set([
  'patient',
  'health_worker',
  'doctor',
  'navigator',
  'hospital_admin',
  'district_officer',
  'super_admin',
]);

function readOfflineIdentity() {
  try {
    const identity = JSON.parse(sessionStorage.getItem(offlineIdentityKey) || 'null');
    if (
      identity &&
      typeof identity.id === 'string' &&
      validRoles.has(identity.role) &&
      typeof identity.name === 'string'
    ) {
      return { ...identity, offlineOnly: true };
    }
  } catch {
    sessionStorage.removeItem(offlineIdentityKey);
  }
  return null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const userRef = useRef(user);
  userRef.current = user;
  const [isLoading, setIsLoading] = useState(true);
  const [mfaChallenge, setMfaChallenge] = useState(null);

  const applyAuth = useCallback((result) => {
    const previousUserId = userRef.current?.id;
    if (previousUserId && previousUserId !== result.user.id) {
      void wipeSensitiveOfflineData(previousUserId).catch((error) =>
        console.error('Could not clear previous user offline data.', error),
      );
    }
    setAccessToken(result.accessToken);
    const identity = {
      id: result.user.id,
      name: result.user.name,
      role: result.user.role,
    };
    sessionStorage.setItem(offlineIdentityKey, JSON.stringify(identity));
    setUser({
      ...result.user,
      demoSession: Boolean(result.demoSession || result.user.demoSession),
      offlineOnly: false,
    });
    setMfaChallenge(null);
  }, []);

  const clearAuth = useCallback(() => {
    const previousUserId = userRef.current?.id;
    if (previousUserId) {
      void Promise.all([
        wipeSensitiveOfflineData(previousUserId),
        wipeSensitiveOfflineData('guest'),
      ]).catch((error) => console.error('Could not clear user offline data.', error));
    }
    sessionStorage.removeItem(offlineIdentityKey);
    setAccessToken(null);
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    const response = await refreshClient.post('/api/v1/auth/refresh');
    applyAuth(response.data);
    return response.data;
  }, [applyAuth]);

  useEffect(() => {
    let active = true;
    const requestId = apiClient.interceptors.request.use((config) => {
      if (config._authToken) config.headers.Authorization = `Bearer ${config._authToken}`;
      return config;
    });
    const responseId = apiClient.interceptors.response.use(
      (response) => response,
      async (error) => {
        const request = error.config;
        if (
          error.response?.status !== 401 ||
          request?._skipAuth ||
          request?._retry ||
          request?.url?.includes('/auth/') ||
          !userRef.current
        ) {
          return Promise.reject(error);
        }

        request._retry = true;
        try {
          const result = await refresh();
          request._authToken = result.accessToken;
          return apiClient(request);
        } catch (refreshError) {
          clearAuth();
          return Promise.reject(refreshError);
        }
      },
    );

    refresh()
      .catch((error) => {
        if (!active) return;
        const identity = readOfflineIdentity();
        const serviceUnavailable =
          !navigator.onLine || !error.response || error.response.status >= 500;
        if (serviceUnavailable && identity) {
          setAccessToken(null);
          setUser(identity);
        } else {
          clearAuth();
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      apiClient.interceptors.request.eject(requestId);
      apiClient.interceptors.response.eject(responseId);
    };
  }, [clearAuth, refresh]);

  useEffect(() => {
    if (!user) return undefined;
    const expiryTimer = window.setTimeout(
      () =>
        refresh().catch((error) => {
          if (error.response?.status === 401) clearAuth();
        }),
      14 * 60 * 1000,
    );
    return () => window.clearTimeout(expiryTimer);
  }, [user, refresh, clearAuth]);

  const signIn = useCallback(
    async (credentials) => {
      const response = await apiClient.post('/auth/login', credentials);
      if (response.data.mfaRequired) {
        setMfaChallenge({
          token: response.data.challengeToken,
          setupRequired: response.data.mfaSetupRequired,
        });
      } else {
        applyAuth(response.data);
      }
      return response.data;
    },
    [applyAuth],
  );

  const completeMfa = useCallback(
    async (code) => {
      if (!mfaChallenge) throw new Error('Sign in again to continue MFA verification.');
      const response = await apiClient.post('/auth/mfa/verify', {
        challengeToken: mfaChallenge.token,
        code,
      });
      applyAuth(response.data);
      return response.data;
    },
    [applyAuth, mfaChallenge],
  );

  const signOut = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      mfaChallenge,
      setMfaChallenge,
      signIn,
      completeMfa,
      signOut,
      clearAuth,
      refresh,
    }),
    [user, isLoading, mfaChallenge, signIn, completeMfa, signOut, clearAuth, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

AuthProvider.propTypes = {
  children: PropTypes.node.isRequired,
};
