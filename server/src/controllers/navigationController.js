import mongoose from 'mongoose';
import { NavigationTask, Patient, User } from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

export const listNavigationTasks = asyncHandler(async (req, res) => {
  const filter = req.user.role === 'super_admin' ? {} : { assignedTo: req.user._id };
  if (req.user.role !== 'super_admin' && req.user.hospitalRef) {
    filter.$or = [
      { assignedTo: req.user._id },
      { assignedTo: null, scopeHospitalRef: req.user.hospitalRef },
    ];
  }
  if (req.query.status) filter.status = req.query.status;
  if (req.query.priority) filter.priority = req.query.priority;
  if (req.query.type) filter.type = req.query.type;
  if (req.query.olderThanDays) {
    filter.createdAt = { $lte: new Date(Date.now() - Number(req.query.olderThanDays) * 86400000) };
  }
  const tasks = await NavigationTask.find(filter)
    .populate('patientRef', 'name patientCode village mandal phc')
    .populate('assignedTo', 'name role')
    .sort({ priority: 1, dueAt: 1, createdAt: 1 })
    .limit(50)
    .lean();
  const narrowed = req.query.village
    ? tasks.filter((task) => task.patientRef?.village === req.query.village)
    : tasks;
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'NavigationTask',
    metadata: { recordsCount: narrowed.length, filters: req.query },
  });
  res.json({ tasks: narrowed });
});

export const createNavigationTask = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.body.patientId).select('_id isSynthetic hospitalRef');
  if (!patient) throw new HttpError(404, 'Patient record was not found.', 'NOT_FOUND');
  if (
    req.user.role === 'navigator' &&
    (!req.user.hospitalRef || String(patient.hospitalRef) !== String(req.user.hospitalRef))
  ) {
    throw new HttpError(404, 'Patient record was not found in your navigation scope.', 'NOT_FOUND');
  }
  const targetId = req.body.assignedTo || (req.user.role === 'navigator' ? req.user._id : null);
  const target = targetId
    ? await User.findOne({ _id: targetId, role: 'navigator', isActive: true }).select(
        '_id hospitalRef',
      )
    : null;
  if (
    targetId &&
    (!target || String(target.hospitalRef || '') !== String(patient.hospitalRef || ''))
  )
    throw new HttpError(400, 'Choose an active care navigator.', 'INVALID_ASSIGNEE');
  if (!target && req.user.role !== 'super_admin') {
    throw new HttpError(400, 'Assign the task to an active care navigator.', 'INVALID_ASSIGNEE');
  }
  const task = await NavigationTask.create({
    patientRef: patient._id,
    assignedTo: target?._id,
    scopeHospitalRef: patient.hospitalRef,
    createdBy: req.user._id,
    type: req.body.type,
    priority: req.body.priority,
    dueAt: req.body.dueAt,
    followUpDueAt: req.body.followUpDueAt,
    notes: req.body.notes,
    referralRef: req.body.referralRef,
    investigationRef: req.body.investigationRef,
    isSynthetic: patient.isSynthetic,
  });
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'NavigationTask',
    resourceId: task._id,
  });
  res.status(201).json({ task });
});

export const updateNavigationTask = asyncHandler(async (req, res) => {
  const task = await ownedTask(req.params.id, req.user);
  if (req.body.status) {
    task.status = req.body.status;
    task.completedAt = req.body.status === 'completed' ? new Date() : undefined;
  }
  if (req.body.dueAt !== undefined) task.dueAt = req.body.dueAt;
  if (req.body.followUpDueAt !== undefined) task.followUpDueAt = req.body.followUpDueAt;
  if (req.body.notes !== undefined) task.notes = req.body.notes;
  if (req.body.priority) task.priority = req.body.priority;
  if (req.body.assignedTo) {
    const navigator = await User.findOne({
      _id: req.body.assignedTo,
      role: 'navigator',
      isActive: true,
      hospitalRef: task.scopeHospitalRef || null,
    }).select('_id');
    if (!navigator)
      throw new HttpError(400, 'Choose an active care navigator.', 'INVALID_ASSIGNEE');
    task.assignedTo = navigator._id;
  }
  await task.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'NavigationTask',
    resourceId: task._id,
    metadata: { status: task.status },
  });
  res.json({ task });
});

export const claimNavigationTask = asyncHandler(async (req, res) => {
  const filter = {
    _id: req.params.id,
    assignedTo: null,
    status: { $in: ['open', 'in_progress'] },
  };
  if (req.user.role !== 'super_admin') {
    if (!req.user.hospitalRef) {
      throw new HttpError(
        403,
        'Your account needs a hospital assignment to claim pooled tasks.',
        'FORBIDDEN',
      );
    }
    filter.scopeHospitalRef = req.user.hospitalRef;
  }
  const task = await NavigationTask.findOneAndUpdate(
    filter,
    { $set: { assignedTo: req.user._id } },
    { new: true },
  );
  if (!task)
    throw new HttpError(
      409,
      'This task has already been assigned or is no longer open.',
      'TASK_UNAVAILABLE',
    );
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'NavigationTask',
    resourceId: task._id,
    metadata: { assignedTo: String(req.user._id), reasonCode: 'navigator_claimed_task' },
  });
  res.json({ task });
});

export const addNavigationContact = asyncHandler(async (req, res) => {
  const task = await ownedTask(req.params.id, req.user);
  task.contactAttempts.push({
    date: req.body.date || new Date(),
    method: req.body.method,
    outcome: req.body.outcome,
    loggedBy: req.user._id,
  });
  await task.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'NavigationContactAttempt',
    resourceId: task._id,
  });
  res.status(201).json({ task });
});

export const updateTransportSupport = asyncHandler(async (req, res) => {
  const task = await ownedTask(req.params.id, req.user);
  for (const [key, value] of Object.entries(req.body)) {
    task.set(`transportSupport.${key}`, value);
  }
  if (req.body.status === 'requested') task.set('transportSupport.requestedAt', new Date());
  await task.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'NavigationTransportSupport',
    resourceId: task._id,
  });
  res.json({ task });
});

export const updateTreatmentMilestones = asyncHandler(async (req, res) => {
  const task = await ownedTask(req.params.id, req.user);
  for (const [key, value] of Object.entries(req.body)) {
    task.set(`treatmentMilestones.${key}`, value);
  }
  await task.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'TreatmentMilestones',
    resourceId: task._id,
  });
  res.json({ task });
});

export const getDistrictDashboard = asyncHandler(async (req, res) => {
  const match = {};
  for (const key of ['village', 'phc', 'mandal']) {
    if (req.query[key]) match[key] = req.query[key];
  }
  if (req.query.from || req.query.to) {
    match.createdAt = {};
    if (req.query.from) match.createdAt.$gte = req.query.from;
    if (req.query.to) match.createdAt.$lte = new Date(req.query.to.getTime() + 86399999);
  }
  const groups = await Patient.aggregate([
    { $match: match },
    {
      $lookup: {
        from: 'screenings',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'screenings',
      },
    },
    {
      $lookup: {
        from: 'clinicalreviews',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'reviews',
      },
    },
    {
      $lookup: {
        from: 'referrals',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'referrals',
      },
    },
    {
      $lookup: {
        from: 'investigations',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'investigations',
      },
    },
    {
      $lookup: {
        from: 'navigationtasks',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'tasks',
      },
    },
    {
      $lookup: {
        from: 'appointments',
        let: { patientId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$patientRef', '$$patientId'] },
                  { $in: ['$type', ['consultation', 'follow_up']] },
                ],
              },
            },
          },
          { $project: { startsAt: 1 } },
        ],
        as: 'appointments',
      },
    },
    {
      $project: {
        village: 1,
        mandal: { $ifNull: ['$mandal', 'Unspecified'] },
        phc: { $ifNull: ['$phc', 'Unspecified'] },
        screening: { $size: '$screenings' },
        review: { $size: '$reviews' },
        referral: { $size: '$referrals' },
        diagnostics: { $size: '$investigations' },
        treatment: {
          $size: {
            $filter: {
              input: '$tasks',
              as: 'task',
              cond: { $eq: ['$$task.type', 'treatment_linkage'] },
            },
          },
        },
        screeningAt: { $min: '$screenings.screenedAt' },
        reviewAt: { $min: '$reviews.signedAt' },
        specialistAt: { $min: '$appointments.startsAt' },
        diagnosisAt: { $min: '$investigations.reportReceivedAt' },
        isLostToFollowUp: {
          $gt: [
            {
              $size: {
                $filter: {
                  input: '$tasks',
                  as: 'task',
                  cond: {
                    $and: [
                      { $in: ['$$task.status', ['open', 'in_progress']] },
                      { $lt: ['$$task.dueAt', new Date()] },
                    ],
                  },
                },
              },
            },
            0,
          ],
        },
      },
    },
    {
      $group: {
        _id: { village: '$village', mandal: '$mandal', phc: '$phc' },
        cases: { $sum: 1 },
        screened: { $sum: { $cond: [{ $gt: ['$screening', 0] }, 1, 0] } },
        reviewed: { $sum: { $cond: [{ $gt: ['$review', 0] }, 1, 0] } },
        referred: { $sum: { $cond: [{ $gt: ['$referral', 0] }, 1, 0] } },
        diagnostics: { $sum: { $cond: [{ $gt: ['$diagnostics', 0] }, 1, 0] } },
        treatment: { $sum: { $cond: [{ $gt: ['$treatment', 0] }, 1, 0] } },
        lossToFollowUp: { $sum: { $cond: ['$isLostToFollowUp', 1, 0] } },
        screeningToReviewMs: {
          $avg: {
            $cond: [
              { $and: [{ $ne: ['$screeningAt', null] }, { $ne: ['$reviewAt', null] }] },
              { $subtract: ['$reviewAt', '$screeningAt'] },
              null,
            ],
          },
        },
        screeningToReviewCount: {
          $sum: {
            $cond: [
              { $and: [{ $ne: ['$screeningAt', null] }, { $ne: ['$reviewAt', null] }] },
              1,
              0,
            ],
          },
        },
        reviewToSpecialistMs: {
          $avg: {
            $cond: [
              { $and: [{ $ne: ['$reviewAt', null] }, { $ne: ['$specialistAt', null] }] },
              { $subtract: ['$specialistAt', '$reviewAt'] },
              null,
            ],
          },
        },
        reviewToSpecialistCount: {
          $sum: {
            $cond: [
              { $and: [{ $ne: ['$reviewAt', null] }, { $ne: ['$specialistAt', null] }] },
              1,
              0,
            ],
          },
        },
        specialistToDiagnosisMs: {
          $avg: {
            $cond: [
              { $and: [{ $ne: ['$specialistAt', null] }, { $ne: ['$diagnosisAt', null] }] },
              { $subtract: ['$diagnosisAt', '$specialistAt'] },
              null,
            ],
          },
        },
        specialistToDiagnosisCount: {
          $sum: {
            $cond: [
              { $and: [{ $ne: ['$specialistAt', null] }, { $ne: ['$diagnosisAt', null] }] },
              1,
              0,
            ],
          },
        },
      },
    },
    { $match: { cases: { $gte: 5 } } },
    { $sort: { cases: -1 } },
    { $limit: 500 },
  ]);
  const aggregatedTotals = groups.reduce(
    (result, group) => ({
      cases: result.cases + group.cases,
      screened: result.screened + group.screened,
      reviewed: result.reviewed + group.reviewed,
      referred: result.referred + group.referred,
      diagnostics: result.diagnostics + group.diagnostics,
      treatment: result.treatment + group.treatment,
      lossToFollowUp: result.lossToFollowUp + group.lossToFollowUp,
    }),
    {
      cases: 0,
      screened: 0,
      reviewed: 0,
      referred: 0,
      diagnostics: 0,
      treatment: 0,
      lossToFollowUp: 0,
    },
  );
  const averages = groups.length
    ? {
        screeningToReviewDays: averageDays(groups, 'screeningToReviewMs', 'screeningToReviewCount'),
        reviewToSpecialistDays: averageDays(
          groups,
          'reviewToSpecialistMs',
          'reviewToSpecialistCount',
        ),
        specialistToDiagnosisDays: averageDays(
          groups,
          'specialistToDiagnosisMs',
          'specialistToDiagnosisCount',
        ),
      }
    : {
        screeningToReviewDays: null,
        reviewToSpecialistDays: null,
        specialistToDiagnosisDays: null,
      };
  const locations = groups.map(({ _id, ...counts }) => ({ ..._id, ...counts }));
  const totals =
    aggregatedTotals.cases >= 5
      ? {
          cases: aggregatedTotals.cases,
          screened: suppressCount(aggregatedTotals.screened),
          reviewed: suppressCount(aggregatedTotals.reviewed),
          referred: suppressCount(aggregatedTotals.referred),
          diagnostics: suppressCount(aggregatedTotals.diagnostics),
          treatment: suppressCount(aggregatedTotals.treatment),
          lossToFollowUp: suppressCount(aggregatedTotals.lossToFollowUp),
        }
      : null;
  const funnel = totals
    ? [
        { stage: 'screening', cases: suppressCount(aggregatedTotals.screened) },
        { stage: 'review', cases: suppressCount(aggregatedTotals.reviewed) },
        { stage: 'referral', cases: suppressCount(aggregatedTotals.referred) },
        { stage: 'diagnostics', cases: suppressCount(aggregatedTotals.diagnostics) },
        { stage: 'treatment', cases: suppressCount(aggregatedTotals.treatment) },
      ]
    : [];
  const safeLocations = locations.map((location) => ({
    village: location.village,
    mandal: location.mandal,
    phc: location.phc,
    cases: location.cases,
    screened: suppressCount(location.screened),
    reviewed: suppressCount(location.reviewed),
    referred: suppressCount(location.referred),
    diagnostics: suppressCount(location.diagnostics),
    treatment: suppressCount(location.treatment),
    lossToFollowUp: suppressCount(location.lossToFollowUp),
  }));
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'DistrictAggregate',
    metadata: { filters: req.query, locationGroups: locations.length },
  });
  res.json({
    totals,
    funnel,
    hotspots: locations.map(({ village, mandal, phc, cases }) => ({ village, mandal, phc, cases })),
    indicators: safeLocations,
    averages,
    lossToFollowUp: locations
      .filter((location) => location.lossToFollowUp >= 5)
      .map(({ village, mandal, phc, lossToFollowUp }) => ({
        village,
        mandal,
        phc,
        cases: lossToFollowUp,
      })),
    suppressionThreshold: 5,
  });
});

export const exportDistrictAggregate = asyncHandler(async (req, res) => {
  const match = {};
  for (const key of ['village', 'phc', 'mandal']) if (req.query[key]) match[key] = req.query[key];
  if (req.query.from || req.query.to) {
    match.createdAt = {};
    if (req.query.from) match.createdAt.$gte = req.query.from;
    if (req.query.to) match.createdAt.$lte = new Date(req.query.to.getTime() + 86399999);
  }
  const groups = await Patient.aggregate([
    { $match: match },
    {
      $lookup: {
        from: 'screenings',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'screenings',
      },
    },
    {
      $lookup: {
        from: 'clinicalreviews',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'reviews',
      },
    },
    {
      $lookup: {
        from: 'referrals',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'referrals',
      },
    },
    {
      $lookup: {
        from: 'investigations',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'investigations',
      },
    },
    {
      $lookup: {
        from: 'navigationtasks',
        localField: '_id',
        foreignField: 'patientRef',
        as: 'tasks',
      },
    },
    {
      $project: {
        village: 1,
        mandal: { $ifNull: ['$mandal', 'Unspecified'] },
        phc: { $ifNull: ['$phc', 'Unspecified'] },
        screened: { $cond: [{ $gt: [{ $size: '$screenings' }, 0] }, 1, 0] },
        reviewed: { $cond: [{ $gt: [{ $size: '$reviews' }, 0] }, 1, 0] },
        referred: { $cond: [{ $gt: [{ $size: '$referrals' }, 0] }, 1, 0] },
        diagnostics: { $cond: [{ $gt: [{ $size: '$investigations' }, 0] }, 1, 0] },
        treatment: {
          $cond: [
            {
              $gt: [
                {
                  $size: {
                    $filter: {
                      input: '$tasks',
                      as: 'task',
                      cond: { $eq: ['$$task.type', 'treatment_linkage'] },
                    },
                  },
                },
                0,
              ],
            },
            1,
            0,
          ],
        },
      },
    },
    {
      $group: {
        _id: { village: '$village', mandal: '$mandal', phc: '$phc' },
        cases: { $sum: 1 },
        screened: { $sum: '$screened' },
        reviewed: { $sum: '$reviewed' },
        referred: { $sum: '$referred' },
        diagnostics: { $sum: '$diagnostics' },
        treatment: { $sum: '$treatment' },
      },
    },
    { $match: { cases: { $gte: 5 } } },
  ]);
  const csv = [
    'Village,Mandal,PHC,Cases,Screened,Reviewed,Referred,Diagnostics,Treatment',
    ...groups.map((item) =>
      [
        item._id.village,
        item._id.mandal || '',
        item._id.phc || '',
        item.cases,
        item.screened,
        item.reviewed,
        item.referred,
        item.diagnostics,
        item.treatment,
      ]
        .map(csvCell)
        .join(','),
    ),
  ].join('\r\n');
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'export',
    resourceType: 'DistrictAggregate',
    metadata: { filters: req.query, exportedGroups: groups.length, exportFormat: 'csv' },
  });
  res
    .set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="district-aggregate.csv"',
      'Cache-Control': 'no-store',
    })
    .send(csv);
});

async function ownedTask(id, user) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(400, 'Enter a valid task ID.', 'VALIDATION_ERROR');
  const filter = { _id: id };
  if (user.role !== 'super_admin') {
    filter.assignedTo = user._id;
  }
  const task = await NavigationTask.findOne(filter);
  if (!task) throw new HttpError(404, 'Navigation task was not found in your queue.', 'NOT_FOUND');
  return task;
}

function csvCell(value) {
  const cell = String(value ?? '').replace(/"/g, '""');
  const safe = /^[=+\-@]/.test(cell) ? `'${cell}` : cell;
  return `"${safe}"`;
}

function averageDays(groups, key, countKey) {
  const eligibleGroups = groups.filter((group) => group[countKey] >= 5);
  const values = eligibleGroups.map((group) => group[key]).filter(Number.isFinite);
  if (!values.length) return null;
  const weightedTotal = eligibleGroups.reduce(
    (total, group) => total + (Number.isFinite(group[key]) ? group[key] * group[countKey] : 0),
    0,
  );
  const weight = eligibleGroups.reduce(
    (total, group) => total + (Number.isFinite(group[key]) ? group[countKey] : 0),
    0,
  );
  return weight ? Math.round((weightedTotal / weight / 86400000) * 10) / 10 : null;
}

function suppressCount(value) {
  return value >= 5 ? value : null;
}
