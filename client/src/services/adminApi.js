import { apiClient } from './apiClient.js';

const data = (promise) => promise.then(({ data: response }) => response);

export const hospitalAdminApi = {
  getDashboard: () => data(apiClient.get('/admin/dashboard')),
  getProfile: () => data(apiClient.get('/admin/hospital')),
  updateProfile: (profile) => data(apiClient.patch('/admin/hospital', profile)),
  getDoctors: () => data(apiClient.get('/admin/doctors')),
  createDoctor: (doctor) => data(apiClient.post('/admin/doctors', doctor)),
  deactivateDoctor: (id) => data(apiClient.patch(`/admin/doctors/${id}/deactivate`)),
  getTemplates: () => data(apiClient.get('/admin/slots/templates')),
  createTemplate: (template) => data(apiClient.post('/admin/slots/templates', template)),
  updateTemplate: (id, template) => data(apiClient.patch(`/admin/slots/templates/${id}`, template)),
  deactivateTemplate: (id) => data(apiClient.delete(`/admin/slots/templates/${id}`)),
  getBlocks: () => data(apiClient.get('/admin/slots/blocks')),
  createBlock: (block) => data(apiClient.post('/admin/slots/blocks', block)),
  deleteBlock: (id) => data(apiClient.delete(`/admin/slots/blocks/${id}`)),
  getAppointments: (params) => data(apiClient.get('/admin/appointments', { params })),
  updateAppointment: (id, update) =>
    data(apiClient.patch(`/admin/appointments/${id}/desk`, update)),
  getPatients: () => data(apiClient.get('/admin/patients')),
  updateDoctor: (id, update) => data(apiClient.put(`/admin/doctors/${id}`, update)),
  updateDoctorStatus: (id, isActive) =>
    data(apiClient.patch(`/admin/doctors/${id}/status`, { isActive })),
  verifyDoctor: (id, isVerified) =>
    data(apiClient.patch(`/doctors/${id}/verification`, { isVerified })),
  getAppointmentSlip: (id) =>
    data(apiClient.get(`/admin/appointments/${id}/slip`, { responseType: 'blob' })),
  getStatistics: () => data(apiClient.get('/admin/statistics')),
  getReports: () => data(apiClient.get('/admin/reports')),
};

export const superAdminApi = {
  getDashboard: () => data(apiClient.get('/admin/dashboard')),
  getStatistics: () => data(apiClient.get('/admin/statistics')),
  getHospitals: () => data(apiClient.get('/admin/hospitals')),
  createHospital: (hospital) => data(apiClient.post('/admin/hospitals', hospital)),
  updateHospital: (id, hospital) => data(apiClient.patch(`/admin/hospitals/${id}`, hospital)),
  deleteHospital: (id) => data(apiClient.delete(`/admin/hospitals/${id}`)),
  verifyHospital: (id, isVerified) =>
    data(apiClient.patch(`/admin/hospitals/${id}/verification`, { isVerified })),
  getDoctors: () => data(apiClient.get('/admin/doctors')),
  createDoctor: (doctor) => data(apiClient.post('/admin/doctors', doctor)),
  updateDoctor: (id, update) => data(apiClient.put(`/admin/doctors/${id}`, update)),
  updateDoctorStatus: (id, isActive) =>
    data(apiClient.patch(`/admin/doctors/${id}/status`, { isActive })),
  deactivateDoctor: (id) => data(apiClient.patch(`/admin/doctors/${id}/deactivate`)),
  getPatients: () => data(apiClient.get('/admin/patients')),
  getAppointments: (params) => data(apiClient.get('/admin/appointments', { params })),
  updateAppointment: (id, update) =>
    data(apiClient.patch(`/admin/appointments/${id}/desk`, update)),
  getQrSummary: () => data(apiClient.get('/admin/qr')),
  getVideoSummary: () => data(apiClient.get('/admin/video')),
  getReports: () => data(apiClient.get('/admin/reports')),
  assignHospitalAdmin: (id, userRef) =>
    data(apiClient.put(`/admin/hospitals/${id}/admin`, { userRef })),
  getUsers: (params) => data(apiClient.get('/admin/users', { params })),
  createUser: (user) => data(apiClient.post('/admin/users', user)),
  updateUser: (id, update) => data(apiClient.patch(`/admin/users/${id}`, update)),
  updateUserStatus: (id, isActive) =>
    data(apiClient.patch(`/admin/users/${id}/status`, { isActive })),
  getSettings: () => data(apiClient.get('/admin/ai-settings')),
  updateSettings: (settings) => data(apiClient.put('/admin/ai-settings', settings)),
  getSystemHealth: () => data(apiClient.get('/admin/system-health')),
  getAudit: (params) => data(apiClient.get('/admin/audit', { params })),
  exportAudit: (params) =>
    apiClient
      .get('/admin/audit/export', { params, responseType: 'blob' })
      .then(({ data: blob }) => blob),
  resetDemo: () => data(apiClient.post('/admin/demo/reset')),
  getDemoMode: () => data(apiClient.get('/admin/demo-mode')),
  updateDemoMode: (update) => data(apiClient.patch('/admin/demo-mode', update)),
  updateDemoStep: (step, update) =>
    data(apiClient.patch(`/admin/demo-mode/checklist/${step}`, update)),
  runDemoSimulation: (simulation) =>
    data(apiClient.post('/admin/demo-mode/simulations', simulation)),
  getPermissions: () => data(apiClient.get('/admin/permissions')),
};
