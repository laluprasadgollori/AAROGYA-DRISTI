import { apiClient } from './apiClient.js';

export const careManagementApi = {
  getData: (hospitalRef) =>
    apiClient
      .get('/admin/care-management', { params: hospitalRef ? { hospitalRef } : {} })
      .then(({ data }) => data),
  linkPatient: (patientId, hospitalRef) =>
    apiClient
      .patch(`/admin/patients/${patientId}/hospital`, { hospitalRef })
      .then(({ data }) => data.patient),
  createAssignment: (hospitalRef, patientRef, assigneeRef) =>
    apiClient
      .post('/admin/care-assignments', { hospitalRef, patientRef, assigneeRef })
      .then(({ data }) => data.assignment),
  cancelAssignment: (assignmentId) =>
    apiClient
      .patch(`/admin/care-assignments/${assignmentId}/cancel`)
      .then(({ data }) => data.assignment),
};
