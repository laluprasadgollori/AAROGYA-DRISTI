import { Router } from 'express';
import {
  listUserNotifications,
  markUserNotificationRead,
  simulateReminder,
} from '../controllers/notificationController.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { idParamSchema } from '../validators/patientValidators.js';
import { simulateReminderSchema } from '../validators/notificationValidators.js';

const router = Router();
const notificationRoles = [
  'patient',
  'health_worker',
  'doctor',
  'navigator',
  'hospital_admin',
  'district_officer',
  'super_admin',
];

router.get('/notifications', authenticate, authorize(...notificationRoles), listUserNotifications);
router.patch(
  '/notifications/:id/read',
  authenticate,
  authorize(...notificationRoles),
  validateRequest(idParamSchema, 'params'),
  markUserNotificationRead,
);
router.post(
  '/notifications/simulate',
  authenticate,
  authorize('hospital_admin', 'super_admin'),
  validateRequest(simulateReminderSchema),
  simulateReminder,
);

export default router;
