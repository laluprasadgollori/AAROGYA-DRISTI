import { NavigationTask, Notification, Referral, User } from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import { publishNotification } from '../services/notificationSocket.js';

export async function escalateOverdueNavigationTasks(now = new Date()) {
  const escalationTarget =
    (await User.findOne({ role: 'district_officer', isActive: true }).select('_id role')) ||
    (await User.findOne({ role: 'super_admin', isActive: true }).select('_id role'));
  if (!escalationTarget) return { escalated: 0 };

  const dueTasks = await NavigationTask.find({
    status: { $in: ['open', 'in_progress'] },
    dueAt: { $lt: now },
    escalationSentAt: null,
  })
    .select('_id assignedTo')
    .limit(500)
    .lean();
  let escalated = 0;
  for (const task of dueTasks) {
    const sentAt = new Date();
    const claimed = await NavigationTask.findOneAndUpdate(
      {
        _id: task._id,
        status: { $in: ['open', 'in_progress'] },
        dueAt: { $lt: now },
        escalationSentAt: null,
      },
      {
        $set: { escalationSentAt: sentAt, escalationNotifiedTo: escalationTarget._id },
        $push: {
          escalations: {
            notifiedTo: escalationTarget._id,
            notifiedAt: sentAt,
            role: escalationTarget.role,
          },
        },
      },
      { new: true },
    ).select('_id');
    if (!claimed) continue;

    let notification;
    try {
      notification = await Notification.create({
        userRef: escalationTarget._id,
        type: 'task',
        title: 'Overdue follow-up task / గడువు మించిన ఫాలో-అప్ పని',
        body: 'A care follow-up task is overdue. Review the navigation queue. / సంరక్షణ ఫాలో-అప్ పని గడువు ముగిసింది. నావిగేషన్ క్యూ చూడండి.',
        language: 'en',
        expiresAt: new Date(Date.now() + 30 * 86400000),
      });
    } catch (error) {
      await NavigationTask.updateOne(
        { _id: claimed._id, escalationSentAt: sentAt },
        {
          $unset: { escalationSentAt: '', escalationNotifiedTo: '' },
          $pull: { escalations: { notifiedAt: sentAt } },
        },
      );
      throw error;
    }
    publishNotification(escalationTarget._id, notification.toJSON());
    await writeAuditLog({
      actor: null,
      action: 'escalate',
      resourceType: 'NavigationTask',
      resourceId: claimed._id,
      metadata: {
        notifiedRole: escalationTarget.role,
        notificationId: String(notification._id),
      },
    });
    escalated += 1;
  }
  const dueReferrals = await Referral.find({
    priority: 'urgent',
    status: { $in: ['pending', 'accepted', 'scheduled'] },
    reviewDueAt: { $lt: now },
    reviewEscalatedAt: null,
  })
    .select('_id')
    .limit(500)
    .lean();
  for (const referral of dueReferrals) {
    const linkedTask = await NavigationTask.findOne({ referralRef: referral._id })
      .select('escalationSentAt')
      .lean();
    const sentAt = new Date();
    const claimed = await Referral.findOneAndUpdate(
      {
        _id: referral._id,
        priority: 'urgent',
        status: { $in: ['pending', 'accepted', 'scheduled'] },
        reviewDueAt: { $lt: now },
        reviewEscalatedAt: null,
      },
      { $set: { reviewEscalatedAt: sentAt } },
      { new: true },
    ).select('_id');
    if (!claimed) continue;

    let notificationId;
    if (!linkedTask?.escalationSentAt) {
      try {
        const notification = await Notification.create({
          userRef: escalationTarget._id,
          type: 'task',
          title: 'Urgent referral review overdue / అత్యవసర రిఫరల్ సమీక్ష గడువు ముగిసింది',
          body: 'An urgent referral review deadline has passed. Review the care queue. / అత్యవసర రిఫరల్ సమీక్ష గడువు ముగిసింది. క్యూ చూడండి.',
          language: 'en',
          expiresAt: new Date(Date.now() + 30 * 86400000),
        });
        notificationId = String(notification._id);
        publishNotification(escalationTarget._id, notification.toJSON());
      } catch (error) {
        await Referral.updateOne(
          { _id: claimed._id, reviewEscalatedAt: sentAt },
          { $unset: { reviewEscalatedAt: '' } },
        );
        throw error;
      }
    }
    await writeAuditLog({
      actor: null,
      action: 'escalate',
      severity: 'high',
      resourceType: 'UrgentReferralSla',
      resourceId: claimed._id,
      metadata: {
        notifiedRole: escalationTarget.role,
        ...(notificationId ? { notificationId } : {}),
        reasonCode: linkedTask?.escalationSentAt
          ? 'urgent_referral_linked_task_escalated'
          : 'urgent_referral_review_deadline',
      },
    });
    escalated += 1;
  }
  return { escalated };
}

export function startNavigationEscalationJob(intervalMs = 60_000) {
  const timer = setInterval(() => {
    escalateOverdueNavigationTasks().catch((error) => {
      console.error('Navigation escalation job failed.', error);
    });
  }, intervalMs);
  timer.unref();
  return timer;
}
