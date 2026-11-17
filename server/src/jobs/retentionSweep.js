import {
  AuditLog,
  Notification,
  Patient,
  RetentionPolicy,
  SimulatedMessage,
  User,
} from '../models/index.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function runRetentionSweep(now = new Date()) {
  const policy =
    (await RetentionPolicy.findOne({ key: 'global' }).lean()) || new RetentionPolicy().toObject();
  const notificationCutoff = new Date(now.getTime() - policy.periods.notificationsDays * DAY_MS);
  const messageCutoff = new Date(now.getTime() - policy.periods.simulatedMessagesDays * DAY_MS);
  const clinicalCutoff = new Date(now.getTime() - policy.periods.clinicalRecordsDays * DAY_MS);
  const auditCutoff = new Date(now.getTime() - policy.periods.auditEvidenceDays * DAY_MS);
  const [notifications, messages, clinicalReviewCount, auditReviewCount] = await Promise.all([
    Notification.deleteMany({ createdAt: { $lt: notificationCutoff } }),
    SimulatedMessage.deleteMany({ simulatedAt: { $lt: messageCutoff } }),
    Patient.countDocuments({ isErased: { $ne: true }, createdAt: { $lt: clinicalCutoff } }),
    AuditLog.countDocuments({ occurredAt: { $lt: auditCutoff } }),
  ]);
  if (clinicalReviewCount || auditReviewCount) {
    const alreadyNotified = await AuditLog.exists({
      action: 'retention_review',
      resourceType: 'RetentionPolicy',
      occurredAt: { $gte: new Date(now.getTime() - DAY_MS) },
    });
    if (!alreadyNotified) {
      const admins = await User.find({ role: 'super_admin', isActive: true }).select('_id');
      await Promise.all(
        admins.map(({ _id }) =>
          Notification.create({
            userRef: _id,
            type: 'system',
            title: 'Retention review required',
            body: 'Records have reached a configured retention threshold. Review approved retention and legal-hold requirements.',
            language: 'en',
          }),
        ),
      );
      await AuditLog.create({
        action: 'retention_review',
        severity: 'medium',
        resourceType: 'RetentionPolicy',
        occurredAt: now,
        metadata: { patientCount: clinicalReviewCount, recordsCount: auditReviewCount },
      });
    }
  }
  return {
    notificationsRemoved: notifications.deletedCount,
    simulatedMessagesRemoved: messages.deletedCount,
    clinicalRecordsAwaitingReview: clinicalReviewCount,
    auditEntriesBeyondConfiguredPeriod: auditReviewCount,
  };
}

export function startRetentionSweep(intervalMs = DAY_MS) {
  const timer = setInterval(() => {
    runRetentionSweep().catch((error) => {
      console.error('Retention sweep failed.', error);
    });
  }, intervalMs);
  timer.unref();
  return timer;
}
