import { ClinicalReview } from '../models/ClinicalReview.js';
import { User } from '../models/User.js';
import { clinicalReviewInputSchema } from '../validators/domainValidators.js';
import { HttpError } from '../utils/httpError.js';

export async function appendClinicalReview(input, signingUserId, { isSynthetic = false } = {}) {
  const parsedInput = clinicalReviewInputSchema.safeParse(input);
  if (!parsedInput.success) {
    throw new HttpError(
      400,
      'Review details are invalid. Check the fields and try again.',
      'VALIDATION_ERROR',
    );
  }

  const doctor = await User.findById(signingUserId).select('role');
  if (!doctor || doctor.role !== 'doctor') {
    throw new HttpError(
      403,
      'A signed-in doctor is required to create a clinical review.',
      'FORBIDDEN',
    );
  }

  const latestReview = await ClinicalReview.findOne({
    screeningRef: parsedInput.data.screeningRef,
  })
    .sort({ version: -1 })
    .select('_id version');

  const review = new ClinicalReview({
    ...parsedInput.data,
    version: (latestReview?.version ?? 0) + 1,
    supersedes: latestReview?._id,
    signedBy: doctor._id,
    signedAt: new Date(),
    isSynthetic,
  });

  try {
    return await review.save();
  } catch (error) {
    if (error?.code === 11000) {
      throw new HttpError(
        409,
        'Another review was signed at the same time. Reload the latest review and try again.',
        'REVIEW_VERSION_CONFLICT',
      );
    }
    throw error;
  }
}
