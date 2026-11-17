import mongoose from 'mongoose';
import { BreakGlassAccess, CareAssignment, NavigationTask, Patient } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';

export async function assertPatientDataAccess(req, patientId, { allowBreakGlass = false } = {}) {
  if (!mongoose.isValidObjectId(patientId)) {
    throw new HttpError(404, 'Patient record was not found or is not available.', 'NOT_FOUND');
  }
  const patient = await Patient.findById(patientId).select(
    '_id userRef hospitalRef isSynthetic preferredLanguage',
  );
  if (!patient)
    throw new HttpError(404, 'Patient record was not found or is not available.', 'NOT_FOUND');

  const ownsRecord =
    req.user?.role === 'patient' && String(patient.userRef || '') === String(req.user._id);
  const inHospital =
    !patient.hospitalRef ||
    Boolean(req.user?.hospitalRef && String(patient.hospitalRef) === String(req.user.hospitalRef));
  let assigned = false;
  if (['doctor', 'health_worker'].includes(req.user?.role) && inHospital) {
    assigned = Boolean(
      await CareAssignment.exists({
        patientRef: patient._id,
        assigneeRef: req.user._id,
        status: 'active',
      }),
    );
  } else if (req.user?.role === 'navigator' && inHospital) {
    assigned = Boolean(
      await NavigationTask.exists({
        patientRef: patient._id,
        assignedTo: req.user._id,
        status: { $in: ['open', 'in_progress'] },
      }),
    );
  }
  if (ownsRecord || assigned) return { patient, breakGlass: null };

  let breakGlass = null;
  if (allowBreakGlass && req.method === 'GET') {
    breakGlass = await BreakGlassAccess.findOne({
      patientRef: patient._id,
      userRef: req.user?._id,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ expiresAt: -1 });
  }
  if (breakGlass) return { patient, breakGlass };

  throw new HttpError(404, 'Patient record was not found or is not available.', 'NOT_FOUND');
}
