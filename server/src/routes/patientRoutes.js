import express, { Router } from 'express';
import {
  cancelAppointment,
  createAppointment,
  createReminder,
  downloadReport,
  deleteReminder,
  explainReport,
  getDoctorSlots,
  getHospital,
  getPatientProfile,
  getPatientDashboard,
  getPatientPhoto,
  getPatientTimeline,
  listPatientMedicalRecords,
  listPatientPrescriptions,
  listAppointments,
  listDepartments,
  listEducationProgress,
  listEducationVideos,
  listHealthContent,
  listHospitalDoctors,
  listHospitals,
  listReminders,
  listReports,
  recordReminderStatus,
  rescheduleAppointment,
  updateContentProgress,
  updatePatientProfile,
  updateReminder,
  uploadPatientPhoto,
  uploadReport,
  updateEducationProgress,
} from '../controllers/patientController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  contentQuerySchema,
  appointmentAvailableSlotsSchema,
  createAppointmentSchema,
  createReminderSchema,
  dateQuerySchema,
  doctorDirectoryQuerySchema,
  educationProgressSchema,
  explainTermsSchema,
  hospitalQuerySchema,
  idParamSchema,
  patientProfileSchema,
  progressSchema,
  reminderLogSchema,
  rescheduleAppointmentSchema,
  updateReminderSchema,
} from '../validators/patientValidators.js';
import { rateLimit } from 'express-rate-limit';
import { listUserNotifications } from '../controllers/notificationController.js';
import {
  getAppointmentAvailableSlots,
  getDoctor,
  listDoctors,
  updateApiHospital,
  updateAppointmentStatus,
  verifyDoctor,
} from '../controllers/hospitalDoctorController.js';
import { createHospital, createHospitalDoctor } from '../controllers/adminConsoleController.js';
import { updateAdminDoctor, verifyHospital } from '../controllers/adminDashboardController.js';
import { requireAdminPermission } from '../middleware/requireAdminPermission.js';
import { scopeToHospital } from '../middleware/scopeToHospital.js';
import { requireActiveHospital } from '../middleware/requireActiveHospital.js';
import {
  appointmentQuerySchema,
  appointmentStatusSchema,
  doctorCreateSchema,
  doctorIdSchema,
  doctorUpdateSchema,
  doctorVerificationSchema,
  hospitalProfileSchema,
  hospitalRegistryCreateSchema,
  hospitalVerificationSchema,
} from '../validators/adminValidators.js';

const publicDownloadRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});
const router = Router();
const reportRawParser = express.raw({
  type: ['application/pdf', 'image/jpeg', 'image/png'],
  limit: '10mb',
});
const profilePhotoRawParser = express.raw({
  type: ['image/jpeg', 'image/png'],
  limit: '5mb',
});
const reportUploadHandlers = secure(
  (req, res, next) => {
    if (req.is('application/pdf') || req.is('image/jpeg') || req.is('image/png')) return next();
    return res.status(415).json({
      error: {
        code: 'UNSUPPORTED_REPORT_TYPE',
        message: 'Upload a PDF, JPG, or PNG report file.',
        requestId: req.id,
      },
    });
  },
  reportRawParser,
  uploadReport,
);

router.get(
  '/reports/:id/download',
  publicDownloadRateLimit,
  validateRequest(idParamSchema, 'params'),
  downloadReport,
);

router.get('/patients/me', ...secure(getPatientProfile));
router.get('/patients/profile', ...secure(getPatientProfile));
router.get('/patients/dashboard', ...secure(getPatientDashboard));
router.get(
  '/patients/:id/profile/photo',
  publicDownloadRateLimit,
  validateRequest(idParamSchema, 'params'),
  getPatientPhoto,
);
router.post('/patients/profile/photo', ...secure(profilePhotoRawParser, uploadPatientPhoto));
router.patch(
  '/patients/me',
  ...secure(validateRequest(patientProfileSchema), updatePatientProfile),
);
router.put(
  '/patients/profile',
  ...secure(validateRequest(patientProfileSchema), updatePatientProfile),
);
router.get('/patients/me/timeline', ...secure(getPatientTimeline));
router.get('/patients/medical-records', ...secure(listPatientMedicalRecords));
router.get('/medical-records', ...secure(listPatientMedicalRecords));
router.get('/patients/prescriptions', ...secure(listPatientPrescriptions));
router.get('/prescriptions', ...secure(listPatientPrescriptions));
router.get('/patients/appointments', ...secure(listAppointments));
router.get('/patients/notifications', ...secure(listUserNotifications));

router.get(
  '/hospitals',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin', 'super_admin'),
  validateRequest(hospitalQuerySchema, 'query'),
  listHospitals,
);
router.get(
  '/hospitals/:id/doctors',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin', 'super_admin'),
  validateRequest(idParamSchema, 'params'),
  listHospitalDoctors,
);
router.get(
  '/doctors',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin', 'super_admin'),
  validateRequest(doctorDirectoryQuerySchema, 'query'),
  listDoctors,
);
router.get(
  '/doctors/:id([a-fA-F0-9]{24})',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin', 'super_admin'),
  validateRequest(idParamSchema, 'params'),
  getDoctor,
);
router.post(
  '/hospitals',
  authenticate,
  requireAdminPermission('platform.hospitals.manage'),
  validateRequest(hospitalRegistryCreateSchema),
  createHospital,
);
router.put(
  '/hospitals/:id',
  authenticate,
  authorize('hospital_admin', 'super_admin'),
  requireActiveHospital,
  validateRequest(idParamSchema, 'params'),
  validateRequest(hospitalProfileSchema),
  updateApiHospital,
);
router.patch(
  '/hospitals/:id/verification',
  authenticate,
  requireAdminPermission('platform.hospitals.verify'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(hospitalVerificationSchema),
  verifyHospital,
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
  '/doctors/:id/verification',
  authenticate,
  requireAdminPermission('platform.doctors.verify'),
  validateRequest(doctorIdSchema, 'params'),
  validateRequest(doctorVerificationSchema),
  verifyDoctor,
);
router.get(
  '/hospitals/:id',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin', 'super_admin'),
  validateRequest(idParamSchema, 'params'),
  getHospital,
);
router.get(
  '/doctors/:id/slots',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(dateQuerySchema, 'query'),
  getDoctorSlots,
);

router.get(
  '/appointments/available-slots',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin', 'super_admin'),
  validateRequest(appointmentAvailableSlotsSchema, 'query'),
  getAppointmentAvailableSlots,
);
router.get(
  '/appointments',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin', 'super_admin'),
  validateRequest(appointmentQuerySchema, 'query'),
  listAppointments,
);
router.post(
  '/appointments',
  ...secure(validateRequest(createAppointmentSchema), createAppointment),
);
router.patch(
  '/appointments/:id/status',
  authenticate,
  authorize('patient', 'doctor', 'hospital_admin', 'super_admin'),
  validateRequest(idParamSchema, 'params'),
  validateRequest(appointmentStatusSchema),
  updateAppointmentStatus,
);
router.post(
  '/appointments/:id/cancel',
  ...secure(validateRequest(idParamSchema, 'params'), cancelAppointment),
);
router.post(
  '/appointments/:id/reschedule',
  ...secure(
    validateRequest(idParamSchema, 'params'),
    validateRequest(rescheduleAppointmentSchema),
    rescheduleAppointment,
  ),
);
router.patch(
  '/appointments/:id/cancel',
  ...secure(validateRequest(idParamSchema, 'params'), cancelAppointment),
);
router.patch(
  '/appointments/:id/reschedule',
  ...secure(
    validateRequest(idParamSchema, 'params'),
    validateRequest(rescheduleAppointmentSchema),
    rescheduleAppointment,
  ),
);

router.get('/reports', ...secure(listReports));
router.post('/reports', ...reportUploadHandlers);
router.post('/medical-records', ...reportUploadHandlers);
router.post(
  '/reports/:id/explain',
  ...secure(
    validateRequest(idParamSchema, 'params'),
    validateRequest(explainTermsSchema),
    explainReport,
  ),
);

router.get('/reminders', ...secure(listReminders));
router.post('/reminders', ...secure(validateRequest(createReminderSchema), createReminder));
router.patch(
  '/reminders/:id',
  ...secure(
    validateRequest(idParamSchema, 'params'),
    validateRequest(updateReminderSchema),
    updateReminder,
  ),
);
router.delete(
  '/reminders/:id',
  ...secure(validateRequest(idParamSchema, 'params'), deleteReminder),
);
router.post(
  '/reminders/:id/log',
  ...secure(
    validateRequest(idParamSchema, 'params'),
    validateRequest(reminderLogSchema),
    recordReminderStatus,
  ),
);

router.get('/content', ...secure(validateRequest(contentQuerySchema, 'query'), listHealthContent));
router.get(
  '/education/videos',
  ...secure(validateRequest(contentQuerySchema, 'query'), listEducationVideos),
);
router.get('/education/progress', ...secure(listEducationProgress));
router.post(
  '/education/progress',
  ...secure(validateRequest(educationProgressSchema), updateEducationProgress),
);
router.get('/departments', ...secure(listDepartments));
router.post(
  '/content/:id/progress',
  ...secure(
    validateRequest(idParamSchema, 'params'),
    validateRequest(progressSchema),
    updateContentProgress,
  ),
);

export default router;

function secure(...handlers) {
  return [authenticate, authorize('patient'), ...handlers];
}
