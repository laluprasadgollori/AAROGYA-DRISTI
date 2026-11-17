import { apiClient } from './apiClient.js';

export const videoApi = {
  getDoctorAppointments: () =>
    apiClient.get('/doctor/appointments').then(({ data }) => data.appointments),
  confirmAppointment: (id) =>
    apiClient.post(`/consultations/${id}/confirm`).then(({ data }) => data.appointment),
  getAppointment: (id) =>
    apiClient.get(`/appointments/${id}/video-session`).then(({ data }) => data),
  joinAppointment: (id) =>
    apiClient
      .post(`/appointments/${id}/video-session`, { consentAccepted: true })
      .then(({ data }) => data),
  leaveAppointment: (id) => apiClient.post(`/appointments/${id}/video-session/leave`),
  endAppointment: (id) => apiClient.post(`/doctor/appointments/${id}/video-session/end`),
  saveNotes: (id, notes) =>
    apiClient
      .patch(`/doctor/appointments/${id}/video-session/notes`, { notes })
      .then(({ data }) => data.consultation),
};
