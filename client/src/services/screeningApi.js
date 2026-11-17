import { apiClient } from './apiClient.js';

export const screeningApi = {
  checkRegistrationDuplicates: (payload) =>
    apiClient.post('/screening-patients/duplicates', payload).then(({ data }) => data.matches),
  registerPatient: (payload) =>
    apiClient.post('/screening-patients', payload).then(({ data }) => data),
  getAssignedPatients: () =>
    apiClient.get('/screenings/assigned-patients').then(({ data }) => data.patients),
  getScreenings: () => apiClient.get('/screenings').then(({ data }) => data.screenings),
  createScreening: (payload) =>
    apiClient.post('/screenings', payload).then(({ data }) => data.screening),
  getReviewContext: (id) => apiClient.get(`/screenings/${id}`).then(({ data }) => data),
  getMediaImage: (url) =>
    apiClient.get(url.replace(/^\/api\/v1/, ''), { responseType: 'blob' }).then(({ data }) => data),
  signReview: (id, payload) =>
    apiClient.post(`/screenings/${id}/reviews`, payload).then(({ data }) => data.review),
  uploadImage: (screeningId, blob, bodySite) =>
    apiClient
      .post(`/screenings/${screeningId}/media`, blob, {
        headers: { 'Content-Type': blob.type, 'X-Body-Site': bodySite },
        timeout: 30000,
      })
      .then(({ data }) => data.media),
  getImagingConsent: (screeningId) =>
    apiClient.get(`/screenings/${screeningId}/imaging-consent`).then(({ data }) => data.granted),
  assessImage: (screeningId, mediaId) =>
    apiClient
      .post(`/screenings/${screeningId}/media/${mediaId}/assess`)
      .then(({ data }) => data.output),
  getDiagnostics: () => apiClient.get('/diagnostics').then(({ data }) => data.investigations),
  createInvestigation: (payload) =>
    apiClient.post('/diagnostics', payload).then(({ data }) => data.investigation),
  updateInvestigation: (id, payload) =>
    apiClient.patch(`/diagnostics/${id}`, payload).then(({ data }) => data.investigation),
  uploadInvestigationReport: (id, blob, fileName) =>
    apiClient
      .post(`/diagnostics/${id}/report`, blob, {
        headers: { 'Content-Type': blob.type, 'X-File-Name': fileName },
        timeout: 30000,
      })
      .then(({ data }) => data.investigation),
  getTimeline: (patientId) =>
    apiClient.get(`/screening-patients/${patientId}/timeline`).then(({ data }) => data.events),
};
