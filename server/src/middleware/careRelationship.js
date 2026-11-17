import mongoose from 'mongoose';
import { CareAssignment } from '../models/CareAssignment.js';
import { Patient } from '../models/Patient.js';

export function createCareRelationship({ assignmentModel = CareAssignment } = {}) {
  return async function careRelationship(req, res, next) {
    const patientId =
      req.params.patientId || req.params.id || req.body?.patientRef || req.query?.patientRef;

    if (!patientId || !mongoose.isValidObjectId(patientId)) {
      return res.status(400).json({
        error: {
          code: 'INVALID_PATIENT_ID',
          message: 'A valid patient ID is required. Check the URL and try again.',
          requestId: req.id,
        },
      });
    }

    if (!['doctor', 'health_worker'].includes(req.user?.role)) {
      return res.status(403).json({
        error: {
          code: 'CARE_ROLE_REQUIRED',
          message: 'Only assigned doctors and health workers can access this patient record.',
          requestId: req.id,
        },
      });
    }

    try {
      const assignment = await assignmentModel.exists({
        patientRef: patientId,
        assigneeRef: req.user._id,
        status: 'active',
      });
      if (!assignment) {
        return res.status(403).json({
          error: {
            code: 'CARE_RELATIONSHIP_REQUIRED',
            message: 'This patient is not assigned to you. Request a care assignment to continue.',
            requestId: req.id,
          },
        });
      }

      const patient = await Patient.findById(patientId).select('hospitalRef').lean();
      if (!patient) {
        return res.status(404).json({
          error: {
            code: 'PATIENT_NOT_FOUND',
            message: 'Patient record was not found. Check the identifier and try again.',
            requestId: req.id,
          },
        });
      }
      if (String(patient.hospitalRef || '') !== String(req.user.hospitalRef || '')) {
        return res.status(403).json({
          error: {
            code: 'HOSPITAL_SCOPE_FORBIDDEN',
            message: 'This patient is not linked to your hospital. Contact an administrator.',
            requestId: req.id,
          },
        });
      }

      req.authorizedPatientId = patientId;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export const careRelationship = createCareRelationship();
