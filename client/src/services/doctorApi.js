import { apiClient } from './apiClient.js';

export const doctorApi = {
  getDashboard: () => apiClient.get('/doctors/dashboard').then(({ data }) => data),
  getPatients: () => apiClient.get('/doctors/patients').then(({ data }) => data.patients),
  getAccessRequests: () =>
    apiClient.get('/consents/doctor/access').then(({ data }) => data.requests),
  requestPatientAccess: (values) =>
    apiClient.post('/consents/request', values).then(({ data }) => data.request),
  getQueue: (filters = {}) =>
    apiClient.get('/doctor/queue', { params: filters }).then(({ data }) => data.cases),
  getCase: (id) => apiClient.get(`/doctor/cases/${id}`).then(({ data }) => data),
  getMedia: (url) => apiClient.get(url, { responseType: 'blob' }).then(({ data }) => data),
  signReview: (id, review) =>
    apiClient.post(`/doctor/cases/${id}/review`, review).then(({ data }) => data.review),
  createReferral: (referral) =>
    apiClient.post('/referrals', referral).then(({ data }) => data.referral),
  getReferralSlip: (id) =>
    apiClient.get(`/referrals/${id}/slip`, { responseType: 'blob' }).then(({ data }) => data),
  createPrescription: (values) =>
    apiClient.post('/prescriptions', values).then(({ data }) => data.prescription),
};
