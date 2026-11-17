import { apiClient } from './apiClient.js';

const data = (promise) => promise.then(({ data: response }) => response);

export const navigationApi = {
  getTasks: (params) => data(apiClient.get('/navigation/tasks', { params })),
  createTask: (payload) => data(apiClient.post('/navigation/tasks', payload)),
  claimTask: (id) => data(apiClient.post(`/navigation/tasks/${id}/claim`)),
  updateTask: (id, payload) => data(apiClient.patch(`/navigation/tasks/${id}`, payload)),
  addContact: (id, payload) => data(apiClient.post(`/navigation/tasks/${id}/contacts`, payload)),
  updateTransport: (id, payload) =>
    data(apiClient.patch(`/navigation/tasks/${id}/transport`, payload)),
  updateMilestones: (id, payload) =>
    data(apiClient.patch(`/navigation/tasks/${id}/treatment-milestones`, payload)),
};

export const districtApi = {
  getDashboard: (params) => data(apiClient.get('/district/dashboard', { params })),
  exportCsv: (params) =>
    apiClient
      .get('/district/export.csv', { params, responseType: 'blob' })
      .then(({ data }) => data),
};

export const notificationsApi = {
  list: () => data(apiClient.get('/notifications')),
  markRead: (id) => data(apiClient.patch(`/notifications/${id}/read`)),
  simulate: (payload) => data(apiClient.post('/notifications/simulate', payload)),
};
