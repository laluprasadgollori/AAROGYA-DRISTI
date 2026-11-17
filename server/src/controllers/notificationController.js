import { Notification, SimulatedMessage, User } from '../models/index.js';
import { reminderTemplates } from '../services/notificationTemplates.js';
import { writeAuditLog } from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

export const listUserNotifications = asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ userRef: req.user._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'Notification',
    metadata: { recordsCount: notifications.length },
  });
  res.json({ notifications });
});

export const markUserNotificationRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, userRef: req.user._id },
    { $set: { readAt: new Date() } },
    { new: true },
  );
  if (!notification) throw new HttpError(404, 'Notification not found.', 'NOT_FOUND');
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'Notification',
    resourceId: notification._id,
  });
  res.json({ notification });
});

export const simulateReminder = asyncHandler(async (req, res) => {
  const userRef = req.body.userRef || req.user._id;
  if (String(userRef) !== String(req.user._id) && req.user.role !== 'super_admin') {
    throw new HttpError(
      403,
      'Only a platform administrator can target another account.',
      'FORBIDDEN',
    );
  }
  const user = await User.findById(userRef).select('_id');
  if (!user) throw new HttpError(404, 'Message recipient was not found.', 'NOT_FOUND');
  const message = reminderTemplates[req.body.templateId]?.[req.body.language];
  if (!message)
    throw new HttpError(
      400,
      'Choose a supported reminder template and language.',
      'VALIDATION_ERROR',
    );
  const simulatedMessage = await SimulatedMessage.create({
    userRef,
    channel: req.body.channel,
    templateId: req.body.templateId,
    language: req.body.language,
    message,
    isSynthetic: req.user.role === 'super_admin',
  });
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'SimulatedMessage',
    resourceId: simulatedMessage._id,
    metadata: { templateId: simulatedMessage.templateId, language: simulatedMessage.language },
  });
  res.status(201).json({ simulated: true, message: simulatedMessage });
});
