import { AiConfiguration, AiOutput, ClinicalReview } from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getAiModelTransparency = asyncHandler(async (req, res) => {
  const [latestOutput, configuration, reviewCounts] = await Promise.all([
    AiOutput.findOne().sort({ generatedAt: -1 }).select('modelName modelVersion').lean(),
    AiConfiguration.findOne({ key: 'global' }).select('modelName').lean(),
    ClinicalReview.aggregate([
      { $match: { aiOutputRef: { $ne: null } } },
      {
        $lookup: {
          from: 'aioutputs',
          localField: 'aiOutputRef',
          foreignField: '_id',
          as: 'output',
        },
      },
      { $unwind: '$output' },
      {
        $group: {
          _id: { modelName: '$output.modelName', modelVersion: '$output.modelVersion' },
          agree: { $sum: { $cond: [{ $eq: ['$decision', 'agree'] }, 1, 0] } },
          disagree: { $sum: { $cond: [{ $eq: ['$decision', 'disagree'] }, 1, 0] } },
          defer: { $sum: { $cond: [{ $eq: ['$decision', 'defer'] }, 1, 0] } },
        },
      },
      {
        $project: {
          _id: 0,
          modelName: '$_id.modelName',
          modelVersion: '$_id.modelVersion',
          agree: 1,
          disagree: 1,
          defer: 1,
          total: { $add: ['$agree', '$disagree', '$defer'] },
        },
      },
      { $sort: { modelName: 1, modelVersion: 1 } },
      { $limit: 100 },
    ]),
  ]);
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'AiModelTransparency',
    metadata: { modelGroups: reviewCounts.length },
  });
  res.json({
    model: {
      name:
        latestOutput?.modelName || configuration?.modelName || 'Illustrative demonstration model',
      version: latestOutput?.modelVersion || 'not-yet-run',
      provenance:
        'Name and version are read from immutable AI assessment outputs; provenance metadata is not independently verified.',
      intendedUse:
        'Simulation-only advisory information to support, never replace, review by an authorised clinician.',
      limitations: latestOutput
        ? 'Model output can be incomplete or incorrect and is not a diagnosis, screening decision, or treatment recommendation.'
        : 'The configured demonstration model is not trained or validated for cancer detection.',
      validationStatus: 'Not clinically validated. Not for clinical use.',
      notForClinicalUse: true,
    },
    analytics: reviewCounts,
  });
});
