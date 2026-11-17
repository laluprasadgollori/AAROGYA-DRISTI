import { apiClient } from './apiClient.js';

export const patientApi = {
  getDashboard: () => apiClient.get('/patients/dashboard').then(({ data }) => data),
  getProfile: () => apiClient.get('/patients/me').then(({ data }) => data.patient),
  updateProfile: (values) =>
    apiClient.put('/patients/profile', values).then(({ data }) => data.patient),
  uploadProfilePhoto: (file) =>
    apiClient
      .post('/patients/profile/photo', file, {
        headers: { 'Content-Type': file.type },
      })
      .then(({ data }) => data.patient),
  createPatientQr: () =>
    apiClient.post('/qr/generate', { purpose: 'patient_portal' }).then(({ data }) => data),
  lookupPatientQr: (token) => apiClient.post('/qr/lookup', { token }).then(({ data }) => data),
  getTimeline: () => apiClient.get('/patients/me/timeline').then(({ data }) => data.events),
  getMedicalRecords: () => apiClient.get('/medical-records').then(({ data }) => data.records),
  getPrescriptions: () => apiClient.get('/prescriptions').then(({ data }) => data.prescriptions),
  getHospitals: (params = {}) =>
    apiClient.get('/hospitals', { params }).then(({ data }) => data.hospitals),
  getHospital: (id) => apiClient.get(`/hospitals/${id}`).then(({ data }) => data.hospital),
  getNearbyHospitals: (params) =>
    apiClient.get('/locations/nearby-hospitals', { params }).then(({ data }) => data),
  searchHospitals: (params) =>
    apiClient.get('/locations/search', { params }).then(({ data }) => data),
  getLocationHospital: (id) =>
    apiClient
      .get(`/locations/hospital/${encodeURIComponent(id)}`)
      .then(({ data }) => data.hospital),
  getHospitalDirections: (params) =>
    apiClient.get('/locations/directions', { params }).then(({ data }) => data),
  getDoctors: (hospitalId) =>
    apiClient.get(`/hospitals/${hospitalId}/doctors`).then(({ data }) => data.doctors),
  getSlots: (doctorId, date, hospitalId, department) =>
    apiClient
      .get('/appointments/available-slots', {
        params: { doctorId, date, hospitalId, ...(department ? { department } : {}) },
      })
      .then(({ data }) => data.slots),
  getAppointments: () =>
    apiClient.get('/patients/appointments').then(({ data }) => data.appointments),
  createAppointment: (values) =>
    apiClient.post('/appointments', values).then(({ data }) => data.appointment),
  cancelAppointment: (id) =>
    apiClient.patch(`/appointments/${id}/cancel`).then(({ data }) => data.appointment),
  rescheduleAppointment: (id, startsAt) =>
    apiClient
      .patch(`/appointments/${id}/reschedule`, { startsAt })
      .then(({ data }) => data.appointment),
  getReports: () => apiClient.get('/reports').then(({ data }) => data.reports),
  uploadReport: (file, title) =>
    apiClient
      .post('/medical-records', file, {
        headers: {
          'Content-Type': file.type,
          'X-Report-Title': title,
          'X-Report-Filename': file.name,
        },
        timeout: 30000,
      })
      .then(({ data }) => data.report),
  explainReport: (id, terms, language) =>
    apiClient.post(`/reports/${id}/explain`, { terms, language }).then(({ data }) => data),
  getReminders: () => apiClient.get('/reminders').then(({ data }) => data),
  createReminder: (values) =>
    apiClient.post('/reminders', values).then(({ data }) => data.reminder),
  updateReminder: (id, values) =>
    apiClient.patch(`/reminders/${id}`, values).then(({ data }) => data.reminder),
  deleteReminder: (id) => apiClient.delete(`/reminders/${id}`).then(({ data }) => data.reminder),
  logReminder: (id, scheduledFor, status) =>
    apiClient.post(`/reminders/${id}/log`, { scheduledFor, status }).then(({ data }) => data.log),
  getContent: (language, topic, department) =>
    apiClient
      .get('/content', {
        params: { language, ...(topic ? { topic } : {}), ...(department ? { department } : {}) },
      })
      .then(({ data }) => data.items),
  getEducationVideos: (language, topic, department) =>
    apiClient
      .get('/education/videos', {
        params: {
          language,
          ...(topic ? { topic } : {}),
          ...(department ? { department } : {}),
        },
      })
      .then(({ data }) => data.videos),
  getEducationProgress: () =>
    apiClient.get('/education/progress').then(({ data }) => data.progress),
  getDepartments: () => apiClient.get('/departments').then(({ data }) => data.departments),
  updateProgress: (id, progressPercent) =>
    apiClient
      .post('/education/progress', { contentId: id, progressPercent })
      .then(({ data }) => data.progress),
  getNotifications: () => apiClient.get('/notifications').then(({ data }) => data.notifications),
  markNotificationRead: (id) =>
    apiClient.patch(`/notifications/${id}/read`).then(({ data }) => data.notification),
};
