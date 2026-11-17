import mongoose from 'mongoose';
import { CareAssignment, Hospital, Patient, User } from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

function audit(req, action, resourceType, resourceId, metadata = {}, session) {
  return writeAuditLog({
    req,
    actor: req.user,
    action,
    resourceType,
    resourceId,
    metadata,
    session,
  });
}

function resolveHospitalId(req) {
  const hospitalRef =
    req.user.role === 'hospital_admin' ? req.user.hospitalRef : req.query.hospitalRef;
  if (!hospitalRef) {
    throw new HttpError(
      400,
      'Select a hospital to manage its care assignments.',
      'HOSPITAL_REQUIRED',
    );
  }
  return String(hospitalRef);
}

function patientVersionFilter(patient) {
  const version = patient.__v ?? 0;
  return {
    _id: patient._id,
    hospitalRef: patient.hospitalRef ?? null,
    $or: [{ __v: version }, { __v: { $exists: false } }],
  };
}

async function ensureHospital(hospitalId) {
  const hospital = await Hospital.findOne({ _id: hospitalId, isActive: true })
    .select('_id name code')
    .lean();
  if (!hospital) {
    throw new HttpError(404, 'Hospital was not found or is inactive.', 'NOT_FOUND');
  }
  return hospital;
}

async function findUnlinkedAssignments() {
  const assignments = await CareAssignment.find({ status: 'active' })
    .select('_id patientRef')
    .populate({
      path: 'patientRef',
      match: { hospitalRef: null },
      select: 'name patientCode village',
    })
    .sort({ assignedAt: -1 })
    .limit(50)
    .lean();
  return assignments
    .filter(({ patientRef }) => patientRef)
    .map(({ _id, patientRef }) => ({ _id, patientRef }));
}

export const getCareManagementData = asyncHandler(async (req, res) => {
  const hospitals =
    req.user.role === 'super_admin'
      ? await Hospital.find({ isActive: true })
          .select('_id name code')
          .sort({ name: 1 })
          .limit(50)
          .lean()
      : await Hospital.find({ _id: req.user.hospitalRef, isActive: true })
          .select('_id name code')
          .limit(50)
          .lean();

  if (req.user.role === 'super_admin' && !req.query.hospitalRef) {
    const [unlinkedPatients, unlinkedAssignments] = await Promise.all([
      Patient.find({ hospitalRef: null })
        .select('name patientCode village')
        .sort({ name: 1 })
        .limit(50)
        .lean(),
      findUnlinkedAssignments(),
    ]);
    await audit(req, 'read', 'UnlinkedPatients', undefined, {
      recordsCount: unlinkedPatients.length,
      assignmentsCount: unlinkedAssignments.length,
    });
    return res.json({
      hospital: null,
      hospitals,
      patients: [],
      unlinkedPatients,
      unlinkedAssignments,
      staff: [],
      assignments: [],
    });
  }
  const hospitalRef = resolveHospitalId(req);
  const hospital = await ensureHospital(hospitalRef);
  if (req.user.role === 'hospital_admin' && String(req.user.hospitalRef) !== hospitalRef) {
    throw new HttpError(403, 'You can manage assignments only for your own hospital.', 'FORBIDDEN');
  }

  const [patients, staff, assignments, unlinkedAssignments] = await Promise.all([
    Patient.find({ hospitalRef })
      .select('name patientCode village hospitalRef')
      .sort({ name: 1 })
      .limit(50)
      .lean(),
    User.find({
      hospitalRef,
      role: { $in: ['doctor', 'health_worker'] },
      isActive: true,
    })
      .select('name role doctorType hospitalRef')
      .sort({ role: 1, name: 1 })
      .limit(50)
      .lean(),
    CareAssignment.find({ status: 'active' })
      .populate({
        path: 'patientRef',
        match: { hospitalRef },
        select: 'name patientCode village hospitalRef',
      })
      .populate({
        path: 'assigneeRef',
        match: {
          hospitalRef,
          isActive: true,
          role: { $in: ['doctor', 'health_worker'] },
        },
        select: 'name role doctorType hospitalRef',
      })
      .sort({ assignedAt: -1 })
      .limit(50)
      .lean(),
    req.user.role === 'super_admin' ? findUnlinkedAssignments() : [],
  ]);
  const unlinkedPatients =
    req.user.role === 'super_admin'
      ? await Patient.find({ hospitalRef: null })
          .select('name patientCode village')
          .sort({ name: 1 })
          .limit(50)
          .lean()
      : [];
  const activeAssignments = assignments.filter(({ patientRef }) => patientRef);
  await audit(req, 'read', 'CareManagement', hospitalRef, {
    hospitalId: hospitalRef,
    patientCount: patients.length,
    staffCount: staff.length,
    assignmentCount: activeAssignments.length,
    unlinkedAssignmentCount: unlinkedAssignments.length,
  });
  res.json({
    hospital,
    hospitals,
    patients,
    unlinkedPatients,
    unlinkedAssignments,
    staff,
    assignments: activeAssignments,
  });
});

export const linkPatientToHospital = asyncHandler(async (req, res) => {
  const hospital = req.body.hospitalRef ? await ensureHospital(req.body.hospitalRef) : null;
  const session = await mongoose.startSession();
  let patientId;
  let nextHospitalRef;
  let changed = false;
  try {
    await session.withTransaction(
      async () => {
        changed = false;
        const patient = await Patient.findById(req.params.id).session(session);
        if (!patient) throw new HttpError(404, 'Patient was not found.', 'NOT_FOUND');

        patientId = patient._id;
        const previousHospitalRef = patient.hospitalRef ? String(patient.hospitalRef) : null;
        nextHospitalRef = hospital ? String(hospital._id) : null;
        if (previousHospitalRef === nextHospitalRef) return;

        const hasActiveAssignment = await CareAssignment.exists({
          patientRef: patient._id,
          status: 'active',
        }).session(session);
        if (hasActiveAssignment) {
          throw new HttpError(
            409,
            'Cancel active care assignments before moving this patient to another hospital.',
            'ACTIVE_ASSIGNMENTS_EXIST',
          );
        }

        const patientWrite = await Patient.updateOne(
          patientVersionFilter(patient),
          {
            $set: { hospitalRef: hospital?._id ?? null },
            $inc: { careAssignmentRevision: 1, __v: 1 },
          },
          { session },
        );
        if (patientWrite.modifiedCount !== 1) {
          throw new HttpError(
            409,
            'The patient record changed. Refresh and try again.',
            'PATIENT_CHANGED',
          );
        }
        await audit(
          req,
          'update',
          'Patient',
          patient._id,
          {
            patientId: String(patient._id),
            previousHospitalRef,
            hospitalId: nextHospitalRef,
          },
          session,
        );
        changed = true;
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
    );
  } catch (error) {
    if (/Transaction numbers are only allowed|replica set|mongos/i.test(error.message)) {
      throw new HttpError(
        503,
        'Hospital assignment changes need a database replica set. Contact support or try again later.',
        'CARE_MANAGEMENT_UNAVAILABLE',
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
  res.json({ patient: { id: String(patientId), hospitalRef: nextHospitalRef }, changed });
});

export const createCareAssignment = asyncHandler(async (req, res) => {
  const hospitalRef =
    req.user.role === 'hospital_admin' ? String(req.user.hospitalRef) : req.body.hospitalRef;
  if (!hospitalRef) {
    throw new HttpError(
      400,
      'Select a hospital before assigning a care team member.',
      'HOSPITAL_REQUIRED',
    );
  }
  await ensureHospital(hospitalRef);

  const session = await mongoose.startSession();
  let assignment;
  try {
    await session.withTransaction(
      async () => {
        const [patient, assignee] = await Promise.all([
          Patient.findOne({ _id: req.body.patientRef, hospitalRef })
            .select('_id patientCode isSynthetic hospitalRef __v')
            .session(session),
          User.findOne({
            _id: req.body.assigneeRef,
            hospitalRef,
            role: { $in: ['doctor', 'health_worker'] },
            isActive: true,
          })
            .select('_id role hospitalRef isSynthetic')
            .session(session),
        ]);
        if (!patient) {
          throw new HttpError(
            404,
            'Patient was not found in this hospital. Refresh and try again.',
            'NOT_FOUND',
          );
        }
        if (!assignee) {
          throw new HttpError(
            404,
            'Active doctor or health worker was not found at this hospital.',
            'NOT_FOUND',
          );
        }

        const patientWrite = await Patient.updateOne(
          { ...patientVersionFilter(patient), hospitalRef },
          { $inc: { careAssignmentRevision: 1, __v: 1 } },
          { session },
        );
        if (patientWrite.modifiedCount !== 1) {
          throw new HttpError(
            409,
            'The patient hospital link changed. Refresh and try again.',
            'PATIENT_HOSPITAL_CHANGED',
          );
        }

        [assignment] = await CareAssignment.create(
          [
            {
              patientRef: patient._id,
              assigneeRef: assignee._id,
              assignedBy: req.user._id,
              status: 'active',
              assignedAt: new Date(),
              isSynthetic: patient.isSynthetic && assignee.isSynthetic,
            },
          ],
          { session },
        );
        await audit(
          req,
          'create',
          'CareAssignment',
          assignment._id,
          {
            patientId: String(patient._id),
            assigneeId: String(assignee._id),
            assigneeRole: assignee.role,
            hospitalId: hospitalRef,
          },
          session,
        );
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
    );
  } catch (error) {
    if (error?.code === 11000) {
      throw new HttpError(
        409,
        'This staff member is already actively assigned to the patient.',
        'ASSIGNMENT_EXISTS',
      );
    }
    if (/Transaction numbers are only allowed|replica set|mongos/i.test(error.message)) {
      throw new HttpError(
        503,
        'Care assignment changes need a database replica set. Contact support or try again later.',
        'CARE_MANAGEMENT_UNAVAILABLE',
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
  res.status(201).json({ assignment });
});

export const cancelCareAssignment = asyncHandler(async (req, res) => {
  const session = await mongoose.startSession();
  let assignment;
  try {
    await session.withTransaction(
      async () => {
        const filter = { _id: req.params.id, status: 'active' };
        if (req.user.role === 'hospital_admin') {
          filter.patientRef = {
            $in: await Patient.find({ hospitalRef: req.user.hospitalRef })
              .distinct('_id')
              .session(session),
          };
        }
        assignment = await CareAssignment.findOneAndUpdate(
          filter,
          { $set: { status: 'cancelled', completedAt: new Date() } },
          { new: true, runValidators: true, session },
        );
        if (!assignment) {
          throw new HttpError(
            404,
            'Active care assignment was not found in your hospital scope.',
            'NOT_FOUND',
          );
        }

        await Patient.updateOne(
          { _id: assignment.patientRef },
          { $inc: { careAssignmentRevision: 1, __v: 1 } },
          { session },
        );
        await audit(
          req,
          'update',
          'CareAssignment',
          assignment._id,
          {
            patientId: String(assignment.patientRef),
            assigneeId: String(assignment.assigneeRef),
            status: 'cancelled',
          },
          session,
        );
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
    );
  } catch (error) {
    if (/Transaction numbers are only allowed|replica set|mongos/i.test(error.message)) {
      throw new HttpError(
        503,
        'Care assignment changes need a database replica set. Contact support or try again later.',
        'CARE_MANAGEMENT_UNAVAILABLE',
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
  res.json({ assignment });
});
