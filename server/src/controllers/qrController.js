import { createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { Patient, QrToken } from '../models/index.js';
import { registerPatient } from '../services/authService.js';
import { writeAuditLog } from '../services/auditService.js';
import { registerInputSchema } from '../validators/authValidators.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createOpaqueToken } from '../utils/passwords.js';
import { HttpError } from '../utils/httpError.js';

const REGISTRATION_TOKEN_TTL_MS = 20 * 60 * 1000;
const PATIENT_QR_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function qrUrl(path, token) {
  const url = new URL(path, env.CLIENT_URL);
  url.searchParams.set('qr', token);
  return url.toString();
}

export const generateQr = asyncHandler(async (req, res) => {
  const purpose = req.body.purpose || 'registration';
  let patient;

  if (purpose === 'patient_portal') {
    if (req.user?.role !== 'patient') {
      throw new HttpError(403, 'Sign in as a patient to create your private QR code.', 'FORBIDDEN');
    }
    patient = await Patient.findOne({ userRef: req.user._id }).select('_id');
    if (!patient) throw new HttpError(404, 'Your patient profile was not found.', 'PATIENT_NOT_FOUND');
    await QrToken.updateMany(
      { patientRef: patient._id, purpose: 'patient_portal', revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
  } else if (purpose !== 'registration') {
    throw new HttpError(400, 'Choose a supported QR code type.', 'INVALID_QR_PURPOSE');
  }

  const token = createOpaqueToken(32);
  const expiresAt = new Date(
    Date.now() + (purpose === 'registration' ? REGISTRATION_TOKEN_TTL_MS : PATIENT_QR_TTL_MS),
  );
  await QrToken.create({
    tokenHash: hashToken(token),
    purpose,
    patientRef: patient?._id,
    createdBy: req.user?._id,
    expiresAt,
  });

  const url = qrUrl(purpose === 'registration' ? '/register' : '/login', token);
  const qrCodeDataUrl = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2 });
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'QrToken',
    resourceId: patient?._id,
    metadata: { requestType: `qr_${purpose}`, expiresAt },
  });
  res.status(201).json({ purpose, url, qrCodeDataUrl, expiresAt });
});

export const validateQr = asyncHandler(async (req, res) => {
  const qr = await QrToken.findOne({
    tokenHash: hashToken(req.params.token),
    expiresAt: { $gt: new Date() },
    revokedAt: null,
    $or: [{ purpose: 'patient_portal' }, { purpose: 'registration', usedAt: null }],
  })
    .select('purpose')
    .lean();

  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'QrTokenValidation',
    result: qr ? 'success' : 'denied',
    metadata: { status: qr ? 'valid' : 'invalid' },
  });
  res.json({ valid: Boolean(qr), action: qr ? 'continue_to_login_or_registration' : 'invalid' });
});

export const registerFromQr = asyncHandler(async (req, res) => {
  const { token, ...registration } = req.body;
  const parsed = registerInputSchema.safeParse(registration);
  if (!parsed.success) {
    throw new HttpError(
      400,
      'Registration details are invalid. Review the form and try again.',
      'VALIDATION_ERROR',
    );
  }

  const consumed = await QrToken.findOneAndUpdate(
    {
      tokenHash: hashToken(token),
      purpose: 'registration',
      expiresAt: { $gt: new Date() },
      usedAt: null,
      revokedAt: null,
    },
    { $set: { usedAt: new Date() } },
    { new: true },
  ).select('_id');
  if (!consumed) {
    throw new HttpError(
      410,
      'This registration QR has expired or was already used. Request a new QR code and try again.',
      'QR_TOKEN_INVALID',
    );
  }

  let registered;
  try {
    registered = await registerPatient(parsed.data, req);
  } catch (error) {
    await QrToken.updateOne({ _id: consumed._id, usedAt: { $ne: null } }, { $set: { usedAt: null } });
    throw error;
  }
  const { user, patient } = registered;
  await writeAuditLog({
    req,
    actor: user,
    action: 'create',
    resourceType: 'QrRegistration',
    resourceId: patient._id,
  });
  res.status(201).json({
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
    },
    patient: { id: String(patient._id), patientCode: patient.patientCode },
    message: 'Your account is ready. Sign in to continue.',
  });
});

export const lookupQr = asyncHandler(async (req, res) => {
  if (req.user.role !== 'patient') {
    throw new HttpError(403, 'Only the signed-in patient can look up this QR code.', 'FORBIDDEN');
  }
  const ownPatient = await Patient.findOne({ userRef: req.user._id }).select('_id patientCode');
  if (!ownPatient) {
    throw new HttpError(404, 'Your patient profile was not found.', 'PATIENT_NOT_FOUND');
  }
  const qr = await QrToken.findOne({
    tokenHash: hashToken(req.body.token),
    purpose: 'patient_portal',
    patientRef: ownPatient._id,
    expiresAt: { $gt: new Date() },
    revokedAt: null,
  })
    .select('_id')
    .lean();
  if (!qr) {
    throw new HttpError(404, 'This QR code is invalid or does not belong to your account.', 'QR_NOT_FOUND');
  }
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'read',
    resourceType: 'PatientQrLookup',
    resourceId: ownPatient._id,
  });
  res.json({ patientCode: ownPatient.patientCode });
});
