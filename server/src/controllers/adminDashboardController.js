import mongoose from 'mongoose';
import {
  Appointment,
  AuditLog,
  AuthSession,
  DoctorProfile,
  Hospital,
  Patient,
  QrToken,
  User,
  VideoConsultationSession,
} from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

function hospitalMatch(req) {
  return req.user.role === 'hospital_admin'
    ? { hospitalRef: new mongoose.Types.ObjectId(String(req.user.hospitalRef)) }
    : {};
}

function logRead(req, resourceType, recordsCount) {
  return writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType,
    metadata: {
      recordsCount,
      ...(req.user.role === 'hospital_admin' ? { hospitalId: String(req.user.hospitalRef) } : {}),
    },
  });
}

async function getStatistics(req) {
  const hospitalAdmin = req.user.role === 'hospital_admin';
  const hospitalRef = hospitalAdmin
    ? new mongoose.Types.ObjectId(String(req.user.hospitalRef))
    : undefined;
  const patientFilter = { isErased: { $ne: true }, ...(hospitalRef ? { hospitalRef } : {}) };
  const doctorFilter = {
    role: 'doctor',
    isActive: true,
    ...(hospitalRef ? { hospitalRef } : {}),
  };
  const hospitalAdminFilter = {
    role: 'hospital_admin',
    isActive: true,
    ...(hospitalRef ? { hospitalRef } : {}),
  };
  const appointmentFilter = hospitalRef ? { hospitalRef } : {};
  const hospitalFilter = hospitalRef ? { _id: hospitalRef } : {};

  const [
    totalPatients,
    totalDoctors,
    totalHospitals,
    totalHospitalAdmins,
    totalAppointments,
    pendingAppointments,
    unverifiedHospitals,
    appointmentsByStatus,
    appointmentsByMonth,
    hospitalsByDistrict,
  ] = await Promise.all([
    Patient.countDocuments(patientFilter),
    User.countDocuments(doctorFilter),
    Hospital.countDocuments(hospitalFilter),
    User.countDocuments(hospitalAdminFilter),
    Appointment.countDocuments(appointmentFilter),
    Appointment.countDocuments({ ...appointmentFilter, status: 'requested' }),
    hospitalAdmin
      ? Promise.resolve(0)
      : Hospital.countDocuments({ isActive: true, isVerified: { $ne: true } }),
    Appointment.aggregate([
      { $match: appointmentFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Appointment.aggregate([
      {
        $match: {
          ...appointmentFilter,
          startsAt: { $gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$startsAt', timezone: 'Asia/Kolkata' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    hospitalAdmin
      ? Promise.resolve([])
      : Hospital.aggregate([
          {
            $group: { _id: { $ifNull: ['$address.district', 'Unspecified'] }, count: { $sum: 1 } },
          },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 20 },
        ]),
  ]);
  const recentActivities = hospitalAdmin
    ? []
    : await AuditLog.find()
        .select('actorRole action resourceType occurredAt result severity')
        .sort({ occurredAt: -1 })
        .limit(10)
        .lean();

  return {
    totalPatients,
    totalDoctors,
    totalHospitals,
    totalHospitalAdmins,
    totalAppointments,
    pendingApprovals: pendingAppointments + unverifiedHospitals,
    pendingAppointments,
    unverifiedHospitals,
    appointmentsByStatus,
    appointmentsByMonth,
    hospitalsByDistrict,
    recentActivities: recentActivities.map((entry) => ({
      role: entry.actorRole || 'system',
      action: entry.action,
      resource: entry.resourceType,
      occurredAt: entry.occurredAt,
      result: entry.result,
      severity: entry.severity,
    })),
  };
}

export const getAdminDashboard = asyncHandler(async (req, res) => {
  const statistics = await getStatistics(req);
  await logRead(req, 'AdminDashboard', undefined);
  res.json({ statistics });
});

export const getAdminStatistics = asyncHandler(async (req, res) => {
  const statistics = await getStatistics(req);
  await logRead(req, 'AdminStatistics', undefined);
  res.json({ statistics });
});

export const listAdminDoctors = asyncHandler(async (req, res) => {
  const filter = { role: 'doctor', ...hospitalMatch(req) };
  const doctors = await User.find(filter)
    .select('name email phone role doctorType hospitalRef isActive mfaEnabled')
    .populate('hospitalRef', 'name code')
    .sort({ name: 1 })
    .limit(100)
    .lean();
  const profiles = await DoctorProfile.find({
    userRef: { $in: doctors.map(({ _id }) => _id) },
  })
    .select(
      'userRef qualification registrationNumber department experienceYears specialities isActive isVerified',
    )
    .lean();
  const profileMap = new Map(profiles.map((profile) => [String(profile.userRef), profile]));
  await logRead(req, 'AdminDoctorDirectory', doctors.length);
  res.json({
    doctors: doctors.map((doctor) => ({
      id: String(doctor._id),
      name: doctor.name,
      email: doctor.email,
      phone: doctor.phone,
      doctorType: doctor.doctorType,
      hospital: doctor.hospitalRef,
      isActive: doctor.isActive,
      profile: profileMap.get(String(doctor._id)) || null,
    })),
  });
});

export const listAdminPatients = asyncHandler(async (req, res) => {
  const patients = await Patient.find({
    ...hospitalMatch(req),
    isErased: { $ne: true },
  })
    .select('name patientCode village hospitalRef createdAt')
    .populate('hospitalRef', 'name code')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  await logRead(req, 'AdminPatientDirectory', patients.length);
  res.json({
    patients: patients.map((patient) => ({
      id: String(patient._id),
      name: patient.name,
      patientCode: patient.patientCode,
      village: patient.village,
      hospital: patient.hospitalRef,
      createdAt: patient.createdAt,
    })),
  });
});

export const listAdminAppointments = asyncHandler(async (req, res) => {
  const filter = hospitalMatch(req);
  for (const key of ['status', 'department', 'doctorRef']) {
    if (req.query[key]) filter[key] = req.query[key];
  }
  if (req.query.from || req.query.to) {
    filter.startsAt = {};
    if (req.query.from) filter.startsAt.$gte = req.query.from;
    if (req.query.to) {
      filter.startsAt.$lte = new Date(req.query.to.getTime() + 24 * 60 * 60 * 1000 - 1);
    }
  }
  const appointments = await Appointment.find(filter)
    .populate('patientRef', 'name patientCode')
    .populate('doctorRef', 'name doctorType')
    .populate('hospitalRef', 'name code')
    .select('patientRef doctorRef hospitalRef department startsAt endsAt type mode status')
    .sort({ startsAt: -1 })
    .limit(100)
    .lean();
  await logRead(req, 'AdminAppointmentDirectory', appointments.length);
  res.json({ appointments });
});

export const getAdminQrSummary = asyncHandler(async (req, res) => {
  const [total, unused, used, revoked] = await Promise.all([
    QrToken.countDocuments(),
    QrToken.countDocuments({ usedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } }),
    QrToken.countDocuments({ usedAt: { $ne: null } }),
    QrToken.countDocuments({ revokedAt: { $ne: null } }),
  ]);
  await logRead(req, 'QrManagement', total);
  res.json({ total, unused, used, revoked });
});

export const getAdminVideoSummary = asyncHandler(async (req, res) => {
  const [total, byStatus] = await Promise.all([
    VideoConsultationSession.countDocuments(),
    VideoConsultationSession.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  await logRead(req, 'VideoManagement', total);
  res.json({ total, byStatus });
});

export const getAdminReports = asyncHandler(async (req, res) => {
  const match = hospitalMatch(req);
  const [patientsByHospital, appointmentsByMonth, appointmentsByDepartment] = await Promise.all([
    Patient.aggregate([
      { $match: { ...match, isErased: { $ne: true } } },
      { $group: { _id: '$hospitalRef', count: { $sum: 1 } } },
      { $lookup: { from: 'hospitals', localField: '_id', foreignField: '_id', as: 'hospital' } },
      { $unwind: { path: '$hospital', preserveNullAndEmptyArrays: true } },
      { $project: { _id: 0, label: { $ifNull: ['$hospital.name', 'Unassigned'] }, count: 1 } },
      { $sort: { count: -1, label: 1 } },
      { $limit: 20 },
    ]),
    Appointment.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$startsAt', timezone: 'Asia/Kolkata' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 24 },
    ]),
    Appointment.aggregate([
      { $match: match },
      { $group: { _id: { $ifNull: ['$department', 'Unspecified'] }, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 20 },
    ]),
  ]);
  await logRead(req, 'AdminReports', undefined);
  res.json({ patientsByHospital, appointmentsByMonth, appointmentsByDepartment });
});

export const updateAdminDoctor = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id, role: 'doctor' };
  if (req.user.role === 'hospital_admin') filter.hospitalRef = req.user.hospitalRef;
  const doctor = await User.findOne(filter);
  if (!doctor)
    throw new HttpError(
      404,
      req.user.role === 'hospital_admin'
        ? 'Doctor was not found at your hospital.'
        : 'Doctor was not found.',
      'NOT_FOUND',
    );
  if (req.body.department) {
    const hospital = await Hospital.findById(doctor.hospitalRef).select('departments');
    if (!hospital?.departments.includes(req.body.department)) {
      throw new HttpError(
        400,
        'Choose a department listed for the doctor’s hospital.',
        'INVALID_DEPARTMENT',
      );
    }
  }
  const {
    name,
    phone,
    doctorType,
    qualification,
    registrationNumber,
    department,
    experienceYears,
    specialities,
  } = req.body;
  if (name !== undefined) doctor.name = name;
  if (phone !== undefined) doctor.phone = phone;
  if (doctorType !== undefined) doctor.doctorType = doctorType;
  await doctor.save();

  const profileUpdate = {};
  for (const [field, value] of Object.entries({
    doctorType,
    qualification,
    registrationNumber,
    department,
    experienceYears,
    specialities,
  })) {
    if (value !== undefined) profileUpdate[field] = value;
  }
  if (Object.keys(profileUpdate).length) {
    await DoctorProfile.findOneAndUpdate(
      { userRef: doctor._id, hospitalRef: doctor.hospitalRef },
      { $set: profileUpdate },
      { runValidators: true },
    );
  }
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'DoctorProfile',
    resourceId: doctor._id,
    metadata: { hospitalId: String(doctor.hospitalRef) },
  });
  res.json({
    doctor: { id: String(doctor._id), name: doctor.name, doctorType: doctor.doctorType },
  });
});

export const verifyHospital = asyncHandler(async (req, res) => {
  const isVerified = req.body.isVerified;
  const hospital = await Hospital.findByIdAndUpdate(
    req.params.id,
    {
      $set: {
        isVerified,
        verifiedAt: isVerified ? new Date() : null,
        verifiedBy: isVerified ? req.user._id : null,
      },
    },
    { new: true, runValidators: true },
  );
  if (!hospital) throw new HttpError(404, 'Hospital was not found.', 'NOT_FOUND');
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'Hospital',
    resourceId: hospital._id,
    metadata: { reasonCode: isVerified ? 'hospital_verified' : 'hospital_verification_revoked' },
  });
  res.json({ hospital });
});

export const deactivateHospital = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive: false } },
    { new: true, runValidators: true },
  );
  if (!hospital) throw new HttpError(404, 'Hospital was not found.', 'NOT_FOUND');
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'Hospital',
    resourceId: hospital._id,
    metadata: { reasonCode: 'hospital_deactivated' },
  });
  res.json({ hospital });
});

export const updateAdminDoctorStatus = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id, role: 'doctor' };
  if (req.user.role === 'hospital_admin') filter.hospitalRef = req.user.hospitalRef;
  const doctor = await User.findOne(filter);
  if (!doctor)
    throw new HttpError(
      404,
      req.user.role === 'hospital_admin'
        ? 'Doctor was not found at your hospital.'
        : 'Doctor was not found.',
      'NOT_FOUND',
    );
  if (req.body.isActive) {
    const hospital = await Hospital.exists({ _id: doctor.hospitalRef, isActive: true });
    if (!hospital)
      throw new HttpError(
        409,
        'The doctor cannot be activated while the assigned hospital is inactive.',
        'HOSPITAL_INACTIVE',
      );
  }
  doctor.isActive = req.body.isActive;
  await doctor.save();
  await DoctorProfile.updateOne(
    { userRef: doctor._id, hospitalRef: doctor.hospitalRef },
    { $set: { isActive: doctor.isActive } },
  );
  if (!doctor.isActive) {
    await AuthSession.updateMany(
      { userRef: doctor._id, revokedAt: null },
      { $set: { revokedAt: new Date(), revokeReason: 'account_deactivated' } },
    );
  }
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'User',
    resourceId: doctor._id,
    metadata: {
      hospitalId: String(doctor.hospitalRef),
      reasonCode: doctor.isActive ? 'doctor_activated' : 'doctor_deactivated',
    },
  });
  res.json({ doctor: { id: String(doctor._id), isActive: doctor.isActive } });
});
