import { Notification, User } from '../models/index.js';
import { AuditLog } from '../models/AuditLog.js';

export function writeAuditLog({
  req,
  actor = null,
  action,
  resourceType,
  resourceId,
  reasonCode,
  metadata = {},
  session,
  result = action === 'failed_login' ? 'failure' : 'success',
  severity = 'low',
}) {
  const entry = {
    actorRef: actor?._id,
    actorRole: actor?.role,
    action,
    result,
    severity,
    resourceType,
    resourceId: resourceId ? String(resourceId) : undefined,
    occurredAt: new Date(),
    ipAddress: req?.ip,
    userAgent: req?.get?.('user-agent'),
    requestId: req?.id,
    metadata: {
      ...metadata,
      ...(reasonCode ? { reasonCode } : {}),
      ...(req?.ip ? { ipAddress: req.ip } : {}),
    },
  };
  const saved = session
    ? AuditLog.create([entry], { session }).then(([created]) => created)
    : AuditLog.create(entry);
  if (session) return saved;
  return saved.then(async (created) => {
    if (action === 'read' && ['Patient', 'DoctorCase'].includes(resourceType) && actor?._id) {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
      const opened = await AuditLog.countDocuments({
        actorRef: actor._id,
        action: 'read',
        resourceType: { $in: ['Patient', 'DoctorCase'] },
        occurredAt: { $gte: fiveMinutesAgo },
      });
      if (opened >= 50) {
        const alertExists = await AuditLog.exists({
          actorRef: actor._id,
          action: 'anomaly_alert',
          occurredAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) },
        });
        if (!alertExists) {
          const recipients = await User.find({ role: 'super_admin', isActive: true }).select('_id');
          await Promise.all(
            recipients.map(({ _id }) =>
              Notification.create({
                userRef: _id,
                type: 'system',
                title: 'Unusual record access',
                body: 'A high volume of record openings was detected. Review the audit log.',
                language: 'en',
              }),
            ),
          );
          await AuditLog.create({
            actorRef: actor._id,
            actorRole: actor.role,
            action: 'anomaly_alert',
            severity: 'high',
            resourceType: 'PatientAccessAnomaly',
            occurredAt: new Date(),
            ipAddress: req?.ip,
            userAgent: req?.get?.('user-agent'),
            requestId: req?.id,
            metadata: { recordsCount: opened, reasonCode: 'record_opening_volume_threshold' },
          });
        }
      }
    }
    return created;
  });
}
