import { apiClient } from './apiClient.js';

export const privacyApi = {
  getDoctorAccessRequests: () =>
    apiClient.get('/consents/patient').then(({ data }) => data.requests),
  approveDoctorAccess: (id) =>
    apiClient.patch(`/consents/${id}/approve`).then(({ data }) => data.consent),
  rejectDoctorAccess: (id) =>
    apiClient.patch(`/consents/${id}/reject`).then(({ data }) => data.consent),
  revokeDoctorAccess: (id) =>
    apiClient.patch(`/consents/${id}/revoke`).then(({ data }) => data.consent),
  getConsents: () => apiClient.get('/consents').then(({ data }) => data.consents),
  grantConsent: (values) => apiClient.post('/consents', values).then(({ data }) => data.consent),
  withdrawConsent: (id) =>
    apiClient.patch(`/consents/${id}/withdraw`).then(({ data }) => data.consent),
  getAccessHistory: () =>
    apiClient.get('/patients/me/access-history').then(({ data }) => data.entries),
  getRequests: () => apiClient.get('/privacy/requests/me').then(({ data }) => data.requests),
  createRequest: (values) =>
    apiClient.post('/privacy/requests', values).then(({ data }) => data.request),
};
