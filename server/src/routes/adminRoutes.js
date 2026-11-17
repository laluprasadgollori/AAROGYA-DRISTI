import { Router } from 'express';
import { createStaffUser } from '../controllers/adminUserController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { scopeToHospital } from '../middleware/scopeToHospital.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { adminCreateUserInputSchema } from '../validators/authValidators.js';
import {
  cancelCareAssignment,
  createCareAssignment,
  getCareManagementData,
  linkPatientToHospital,
} from '../controllers/adminCareController.js';
import {
  careAssignmentIdSchema,
  careManagementQuerySchema,
  createCareAssignmentSchema,
  linkPatientHospitalSchema,
} from '../validators/careAssignmentValidators.js';
import { idParamSchema } from '../validators/patientValidators.js';
import { requireAdminPermission } from '../middleware/requireAdminPermission.js';
import { requireActiveHospital } from '../middleware/requireActiveHospital.js';
import {
  adminAiConfigurationSchema,
  adminUserActionSchema,
  adminUserQuerySchema,
  adminUserStatusSchema,
  appointmentActionSchema,
  appointmentQuerySchema,
  auditQuerySchema,
  doctorCreateSchema,
  doctorIdSchema,
  doctorStatusSchema,
  doctorUpdateSchema,
  hospitalAdminAssignSchema,
  hospitalIdSchema,
  hospitalVerificationSchema,
  hospitalProfileSchema,
  hospitalRegistryCreateSchema,
  slotBlockSchema,
  slotTemplateSchema,
} from '../validators/adminValidators.js';
import {
  assignHospitalAdmin,
  createHospital,
  createHospitalDoctor,
  createSlotBlock,
  createSlotTemplate,
  deactivateSlotTemplate,
  deactivateHospitalDoctor,
  deleteSlotBlock,
  exportAuditLogs,
  getAdminPermissionMatrix,
  getAdminSettings,
  getAdminSystemHealth,
  getHospitalProfile,
  getHospitalAppointmentSlip,
  listAdminUsers,
  listAuditLogs,
  listHospitals,
  listSlotBlocks,
  listSlotTemplates,
  resetDemoData,
  updateAdminSettings,
  updateAdminUser,
  updateHospital,
  updateHospitalAppointment,
  updateHospitalProfile,
  updateSlotTemplate,
} from '../controllers/adminConsoleController.js';
import {
  deactivateHospital,
  getAdminDashboard,
  getAdminQrSummary,
  getAdminReports,
  getAdminStatistics,
  getAdminVideoSummary,
  listAdminAppointments,
  listAdminDoctors,
  listAdminPatients,
  updateAdminDoctor,
  updateAdminDoctorStatus,
  verifyHospital,
} from '../controllers/adminDashboardController.js';
import {
  getDemoMode,
  runDemoSimulation,
  updateDemoMode,
  updateDemoStep,
} from '../controllers/demoController.js';
import {
  demoModeSchema,
  demoSimulationSchema,
  demoStepParamsSchema,
  demoStepSchema,
} from '../validators/demoValidators.js';

const router = Router();

router.get(
  '/dashboard',
  authenticate,
  requireAdminPermission('admin.dashboard.read'),
  scopeToHospital,
  requireActiveHospital,
  getAdminDashboard,
);
router.get(
  '/statistics',
  authenticate,
  requireAdminPermission('admin.dashboard.read'),
  scopeToHospital,
  requireActiveHospital,
  getAdminStatistics,
);
router.get(
  '/reports',
  authenticate,
  requireAdminPermission('admin.reports.read'),
  scopeToHospital,
  requireActiveHospital,
  getAdminReports,
);
router.get(
  '/patients',
  authenticate,
  authorize('super_admin', 'hospital_admin'),
  scopeToHospital,
  requireActiveHospital,
  (req, res, next) => {
    if (req.user.role === 'super_admin') return next();
    return requireAdminPermission('hospital.patients.read')(req, res, next);
  },
  listAdminPatients,
);
router.get(
  '/appointments',
  authenticate,
  authorize('super_admin', 'hospital_admin'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(appointmentQuerySchema, 'query'),
  listAdminAppointments,
);
router.get(
  '/doctors',
  authenticate,
  authorize('super_admin', 'hospital_admin'),
  scopeToHospital,
  requireActiveHospital,
  listAdminDoctors,
);
router.get(
  '/qr',
  authenticate,
  requireAdminPermission('platform.operations.read'),
  getAdminQrSummary,
);
router.get(
  '/video',
  authenticate,
  requireAdminPermission('platform.operations.read'),
  getAdminVideoSummary,
);
router.put(
  '/doctors/:id',
  authenticate,
  requireAdminPermission('hospital.doctors.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorIdSchema, 'params'),
  validateRequest(doctorUpdateSchema),
  updateAdminDoctor,
);
router.patch(
  '/doctors/:id/status',
  authenticate,
  requireAdminPermission('hospital.doctors.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorIdSchema, 'params'),
  validateRequest(doctorStatusSchema),
  updateAdminDoctorStatus,
);

router.get(
  '/care-management',
  authenticate,
  authorize('super_admin', 'hospital_admin'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(careManagementQuerySchema, 'query'),
  getCareManagementData,
);
router.patch(
  '/patients/:id/hospital',
  authenticate,
  authorize('super_admin'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(linkPatientHospitalSchema),
  linkPatientToHospital,
);
router.post(
  '/care-assignments',
  authenticate,
  authorize('super_admin', 'hospital_admin'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(createCareAssignmentSchema),
  createCareAssignment,
);
router.patch(
  '/care-assignments/:id/cancel',
  authenticate,
  authorize('super_admin', 'hospital_admin'),
  validateRequest(careAssignmentIdSchema, 'params'),
  cancelCareAssignment,
);
router.post(
  '/users',
  authenticate,
  requireAdminPermission('hospital.staff.create'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(adminCreateUserInputSchema),
  createStaffUser,
);
router.get(
  '/ai-settings',
  authenticate,
  requireAdminPermission('platform.settings.manage'),
  getAdminSettings,
);
router.put(
  '/ai-settings',
  authenticate,
  requireAdminPermission('platform.settings.manage'),
  validateRequest(adminAiConfigurationSchema),
  updateAdminSettings,
);

router.get(
  '/hospital',
  authenticate,
  requireAdminPermission('hospital.profile.read'),
  scopeToHospital,
  requireActiveHospital,
  getHospitalProfile,
);
router.patch(
  '/hospital',
  authenticate,
  requireAdminPermission('hospital.profile.write'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(hospitalProfileSchema),
  updateHospitalProfile,
);
router.post(
  '/doctors',
  authenticate,
  requireAdminPermission('hospital.doctors.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorCreateSchema),
  createHospitalDoctor,
);
router.patch(
  '/doctors/:id/deactivate',
  authenticate,
  requireAdminPermission('hospital.doctors.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorIdSchema, 'params'),
  deactivateHospitalDoctor,
);
router.get(
  '/slots/templates',
  authenticate,
  requireAdminPermission('hospital.slots.manage'),
  scopeToHospital,
  requireActiveHospital,
  listSlotTemplates,
);
router.post(
  '/slots/templates',
  authenticate,
  requireAdminPermission('hospital.slots.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(slotTemplateSchema),
  createSlotTemplate,
);
router.patch(
  '/slots/templates/:id',
  authenticate,
  requireAdminPermission('hospital.slots.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorIdSchema, 'params'),
  validateRequest(slotTemplateSchema),
  updateSlotTemplate,
);
router.delete(
  '/slots/templates/:id',
  authenticate,
  requireAdminPermission('hospital.slots.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorIdSchema, 'params'),
  deactivateSlotTemplate,
);
router.get(
  '/slots/blocks',
  authenticate,
  requireAdminPermission('hospital.slots.manage'),
  scopeToHospital,
  requireActiveHospital,
  listSlotBlocks,
);
router.post(
  '/slots/blocks',
  authenticate,
  requireAdminPermission('hospital.slots.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(slotBlockSchema),
  createSlotBlock,
);
router.delete(
  '/slots/blocks/:id',
  authenticate,
  requireAdminPermission('hospital.slots.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorIdSchema, 'params'),
  deleteSlotBlock,
);
router.patch(
  '/appointments/:id/desk',
  authenticate,
  requireAdminPermission('hospital.appointments.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorIdSchema, 'params'),
  validateRequest(appointmentActionSchema),
  updateHospitalAppointment,
);
router.get(
  '/appointments/:id/slip',
  authenticate,
  requireAdminPermission('hospital.appointments.manage'),
  scopeToHospital,
  requireActiveHospital,
  validateRequest(doctorIdSchema, 'params'),
  getHospitalAppointmentSlip,
);
router.get(
  '/hospitals',
  authenticate,
  requireAdminPermission('platform.hospitals.manage'),
  listHospitals,
);
router.post(
  '/hospitals',
  authenticate,
  requireAdminPermission('platform.hospitals.manage'),
  validateRequest(hospitalRegistryCreateSchema),
  createHospital,
);
router.patch(
  '/hospitals/:id',
  authenticate,
  requireAdminPermission('platform.hospitals.manage'),
  validateRequest(hospitalIdSchema, 'params'),
  validateRequest(hospitalRegistryCreateSchema.partial()),
  updateHospital,
);
router.put(
  '/hospitals/:id',
  authenticate,
  requireAdminPermission('platform.hospitals.manage'),
  validateRequest(hospitalIdSchema, 'params'),
  validateRequest(hospitalRegistryCreateSchema.partial()),
  updateHospital,
);
router.delete(
  '/hospitals/:id',
  authenticate,
  requireAdminPermission('platform.hospitals.manage'),
  validateRequest(hospitalIdSchema, 'params'),
  deactivateHospital,
);
router.patch(
  '/hospitals/:id/verification',
  authenticate,
  requireAdminPermission('platform.hospitals.verify'),
  validateRequest(hospitalIdSchema, 'params'),
  validateRequest(hospitalVerificationSchema),
  verifyHospital,
);
router.put(
  '/hospitals/:id/admin',
  authenticate,
  requireAdminPermission('platform.hospitals.manage'),
  validateRequest(hospitalIdSchema, 'params'),
  validateRequest(hospitalAdminAssignSchema),
  assignHospitalAdmin,
);
router.get(
  '/users',
  authenticate,
  requireAdminPermission('platform.users.manage'),
  validateRequest(adminUserQuerySchema, 'query'),
  listAdminUsers,
);
router.patch(
  '/users/:id',
  authenticate,
  requireAdminPermission('platform.users.manage'),
  validateRequest(hospitalIdSchema, 'params'),
  validateRequest(adminUserActionSchema),
  updateAdminUser,
);
router.patch(
  '/users/:id/status',
  authenticate,
  requireAdminPermission('platform.users.manage'),
  validateRequest(hospitalIdSchema, 'params'),
  validateRequest(adminUserStatusSchema),
  (req, res, next) => {
    req.body = { action: req.body.isActive ? 'enable' : 'disable' };
    next();
  },
  updateAdminUser,
);
router.get(
  '/system-health',
  authenticate,
  requireAdminPermission('platform.health.read'),
  getAdminSystemHealth,
);
router.get(
  '/audit',
  authenticate,
  requireAdminPermission('platform.audit.read'),
  validateRequest(auditQuerySchema, 'query'),
  listAuditLogs,
);
router.get(
  '/audit/export',
  authenticate,
  requireAdminPermission('platform.audit.export'),
  validateRequest(auditQuerySchema, 'query'),
  exportAuditLogs,
);
router.post(
  '/demo/reset',
  authenticate,
  requireAdminPermission('platform.demo.reset'),
  resetDemoData,
);
router.get('/demo-mode', authenticate, authorize('super_admin'), getDemoMode);
router.patch(
  '/demo-mode',
  authenticate,
  authorize('super_admin'),
  validateRequest(demoModeSchema),
  updateDemoMode,
);
router.patch(
  '/demo-mode/checklist/:step',
  authenticate,
  authorize('super_admin'),
  validateRequest(demoStepParamsSchema, 'params'),
  validateRequest(demoStepSchema),
  updateDemoStep,
);
router.post(
  '/demo-mode/simulations',
  authenticate,
  authorize('super_admin'),
  validateRequest(demoSimulationSchema),
  runDemoSimulation,
);
router.get(
  '/permissions',
  authenticate,
  requireAdminPermission('platform.permissions.read'),
  getAdminPermissionMatrix,
);

export default router;
