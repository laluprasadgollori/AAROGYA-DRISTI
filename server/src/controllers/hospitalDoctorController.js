import { Appointment, DoctorProfile, Hospital, Patient, User } from '../models/index.js';
import { getAvailableDoctorSlots } from '../services/appointmentSlots.js';
import { writeAuditLog } from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

function audit(req, action, resourceType, resourceId, metadata = {}) {
  return writeAuditLog({
    req,
    actor: req.user,
    action,
    resourceType,
    resourceId,
    metadata,
  });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const listDoctors = asyncHandler(async (req, res) => {
  const profileFilter = { isActive: true };
  if (req.query.hospitalRef) profileFilter.hospitalRef = req.query.hospitalRef;
  if (req.query.department)
    profileFilter.department = new RegExp(`^${escapeRegex(req.query.department)}$`, 'i');
  if (req.query.speciality) {
    profileFilter.specialities = new RegExp(`^${escapeRegex(req.query.speciality)}$`, 'i');
  }
  if (req.user.role === 'hospital_admin') profileFilter.hospitalRef = req.user.hospitalRef;

  const userFilter = { role: 'doctor', isActive: true };
  if (req.query.query) {
    userFilter.name = new RegExp(escapeRegex(req.query.query), 'i');
  }
  const users = await User.find(userFilter).select('_id').limit(200).lean();
  profileFilter.userRef = { $in: users.map(({ _id }) => _id) };

  const profiles = await DoctorProfile.find(profileFilter)
    .populate({ path: 'userRef', select: 'name doctorType', match: { isActive: true } })
    .populate({ path: 'hospitalRef', select: 'name code address isActive' })
    .sort({ department: 1, userRef: 1 })
    .limit(100)
    .lean();
  const doctors = profiles
    .filter((profile) => profile.userRef && profile.hospitalRef?.isActive)
    .map((profile) => ({
      id: String(profile.userRef._id),
      name: profile.userRef.name,
      doctorType: profile.userRef.doctorType,
      hospital: {
        id: String(profile.hospitalRef._id),
        name: profile.hospitalRef.name,
        code: profile.hospitalRef.code,
        address: profile.hospitalRef.address,
      },
      profile: {
        qualification: profile.qualification,
        department: profile.department,
        specialities: profile.specialities,
        languages: profile.languages,
        experienceYears: profile.experienceYears,
        isVerified: profile.isVerified,
      },
    }));

  await audit(req, 'read', 'DoctorDirectory', undefined, { recordsCount: doctors.length });
  res.json({ doctors });
});

export const getDoctor = asyncHandler(async (req, res) => {
  const profile = await DoctorProfile.findOne({ userRef: req.params.id, isActive: true })
    .populate({
      path: 'userRef',
      select: 'name doctorType',
      match: { role: 'doctor', isActive: true },
    })
    .populate({ path: 'hospitalRef', select: 'name code address phone departments isActive' })
    .lean();
  if (
    !profile ||
    !profile.userRef ||
    !profile.hospitalRef?.isActive ||
    (req.user.role === 'hospital_admin' &&
      String(profile.hospitalRef._id) !== String(req.user.hospitalRef)) ||
    (req.user.role === 'doctor' && String(profile.userRef._id) !== String(req.user._id))
  ) {
    throw new HttpError(404, 'Doctor not found.', 'NOT_FOUND');
  }

  await audit(req, 'read', 'DoctorProfile', profile.userRef._id);
  res.json({
    doctor: {
      id: String(profile.userRef._id),
      name: profile.userRef.name,
      doctorType: profile.userRef.doctorType,
      hospital: profile.hospitalRef,
      profile: {
        qualification: profile.qualification,
        registrationNumber: profile.registrationNumber,
        department: profile.department,
        specialities: profile.specialities,
        languages: profile.languages,
        experienceYears: profile.experienceYears,
        isVerified: profile.isVerified,
      },
    },
  });
});

export const updateApiHospital = asyncHandler(async (req, res) => {
  if (
    req.user.role === 'hospital_admin' &&
    String(req.user.hospitalRef) !== String(req.params.id)
  ) {
    throw new HttpError(404, 'Hospital not found.', 'NOT_FOUND');
  }
  const hospital = await Hospital.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true },
  );
  if (!hospital) throw new HttpError(404, 'Hospital not found.', 'NOT_FOUND');
  await audit(req, 'update', 'Hospital', hospital._id);
  res.json({ hospital });
});

export const verifyDoctor = asyncHandler(async (req, res) => {
  const { isVerified } = req.body;
  const profile = await DoctorProfile.findOneAndUpdate(
    { userRef: req.params.id },
    {
      $set: {
        isVerified,
        verifiedAt: isVerified ? new Date() : null,
        verifiedBy: isVerified ? req.user._id : null,
      },
    },
    { new: true, runValidators: true },
  );
  if (!profile) throw new HttpError(404, 'Doctor not found.', 'NOT_FOUND');
  await audit(req, 'update', 'DoctorProfile', profile.userRef, {
    reasonCode: isVerified ? 'doctor_verified' : 'doctor_verification_revoked',
  });
  res.json({ doctor: profile });
});

export const getAppointmentAvailableSlots = asyncHandler(async (req, res) => {
  const profile = await DoctorProfile.findOne({
    userRef: req.query.doctorId,
    isActive: true,
  }).lean();
  const doctor = profile
    ? await User.exists({ _id: profile.userRef, role: 'doctor', isActive: true })
    : null;
  const hospital = profile
    ? await Hospital.exists({ _id: profile.hospitalRef, isActive: true })
    : null;
  if (
    !profile ||
    !doctor ||
    !hospital ||
    (req.query.hospitalId && String(profile.hospitalRef) !== String(req.query.hospitalId)) ||
    (req.user.role === 'hospital_admin' &&
      String(profile.hospitalRef) !== String(req.user.hospitalRef)) ||
    (req.user.role === 'doctor' && String(profile.userRef) !== String(req.user._id))
  ) {
    throw new HttpError(404, 'Doctor not found or unavailable.', 'NOT_FOUND');
  }
  const slots = await getAvailableDoctorSlots(
    profile,
    req.query.date,
    undefined,
    undefined,
    req.query.department,
  );
  await audit(req, 'read', 'DoctorSlots', profile.userRef, { recordsCount: slots.length });
  res.json({ timezone: 'Asia/Kolkata', slots });
});

export const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) throw new HttpError(404, 'Appointment not found.', 'NOT_FOUND');

  if (req.user.role === 'patient') {
    const patient = await Patient.findOne({ userRef: req.user._id }).select('_id');
    if (
      !patient ||
      String(appointment.patientRef) !== String(patient._id) ||
      req.body.status !== 'cancelled'
    ) {
      throw new HttpError(404, 'Appointment not found.', 'NOT_FOUND');
    }
  } else if (
    (req.user.role === 'doctor' && String(appointment.doctorRef) !== String(req.user._id)) ||
    (req.user.role === 'hospital_admin' &&
      String(appointment.hospitalRef) !== String(req.user.hospitalRef))
  ) {
    throw new HttpError(404, 'Appointment not found.', 'NOT_FOUND');
  }

  const activeStatuses = ['requested', 'scheduled'];
  if (
    (req.body.status === 'cancelled' &&
      (!activeStatuses.includes(appointment.status) || appointment.startsAt <= new Date())) ||
    (req.body.status === 'scheduled' &&
      (appointment.status !== 'requested' || appointment.startsAt <= new Date())) ||
    (['completed', 'attended', 'missed', 'no_show'].includes(req.body.status) &&
      (!activeStatuses.includes(appointment.status) || appointment.startsAt > new Date()))
  ) {
    throw new HttpError(409, 'That appointment status change is not allowed.', 'INVALID_STATUS');
  }

  appointment.status = req.body.status;
  if (req.body.status === 'scheduled') appointment.confirmedBy = req.user._id;
  await appointment.save();
  await audit(req, 'update', 'Appointment', appointment._id, {
    reasonCode: `appointment_${req.body.status}`,
  });
  res.json({ appointment });
});
