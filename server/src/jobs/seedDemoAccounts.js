import {
  DoctorProfile,
  Hospital,
  Patient,
  User,
  createPatientDuplicateHash,
} from '../models/index.js';
import { areDemoAccountsEnabled, demoAccounts } from '../config/demoAccounts.js';
import { hashPassword } from '../utils/passwords.js';

async function findOrCreateDemoUser(account, hospital) {
  let user = await User.findOne({ email: account.email }).select(
    '+passwordHash +mfaSecret +pendingMfaSecret +mfaBackupCodeHashes',
  );
  if (user && (!user.isSynthetic || user.role !== account.role)) {
    throw new Error(`Refusing to overwrite non-demo account at ${account.email}.`);
  }

  if (!user) user = new User({ email: account.email, isSynthetic: true });
  user.name = account.name;
  user.role = account.role;
  user.doctorType = account.doctorType;
  user.hospitalRef = account.role === 'doctor' ? hospital._id : undefined;
  user.passwordHash = await hashPassword(account.password);
  user.mustChangePassword = false;
  user.mfaEnabled = false;
  user.mfaSecret = undefined;
  user.pendingMfaSecret = undefined;
  user.mfaBackupCodeHashes = [];
  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  user.isActive = true;
  user.isSynthetic = true;
  await user.save();
  return user;
}

async function getSyntheticDemoHospital() {
  let hospital = await Hospital.findOne({ code: 'DEMO-HOSP-001' });
  if (hospital && !hospital.isSynthetic) {
    throw new Error('Refusing to reuse a non-synthetic demo hospital seed key.');
  }
  if (!hospital) {
    hospital = await Hospital.create({
      code: 'DEMO-HOSP-001',
      name: 'Synthetic Demo Primary Health Centre',
      type: 'phc',
      address: {
        village: 'Synthetic Demo Village',
        mandal: 'Synthetic Demo Mandal',
        district: 'Synthetic Demo District',
      },
      isSynthetic: true,
    });
  }
  return hospital;
}

async function ensureDoctorProfile(user, hospital) {
  let profile = await DoctorProfile.findOne({ userRef: user._id });
  if (profile && !profile.isSynthetic) {
    throw new Error('Refusing to reuse a non-synthetic doctor profile for a demo account.');
  }
  if (!profile) {
    profile = await DoctorProfile.create({
      userRef: user._id,
      doctorType: user.doctorType,
      registrationNumber: 'SYN-DEMO-DOCTOR-001',
      qualification: 'Synthetic demo profile',
      hospitalRef: hospital._id,
      specialities: [],
      languages: ['en', 'te'],
      isSynthetic: true,
    });
  }
}

async function ensurePatientProfile(user, administrator, hospital) {
  let patient = await Patient.findOne({ userRef: user._id });
  if (patient && !patient.isSynthetic) {
    throw new Error('Refusing to reuse a non-synthetic patient profile for a demo account.');
  }
  if (patient) return;

  const patientData = {
    name: 'Rahul Kumar',
    age: 28,
    sex: 'male',
    phone: '+910000009999',
    village: 'Synthetic Demo Village',
    habitation: 'Synthetic Demo Habitation',
    gramPanchayat: 'Synthetic Demo Panchayat',
    mandal: 'Synthetic Demo Mandal',
    phc: hospital.name,
    hospitalRef: hospital._id,
    userRef: user._id,
    createdBy: administrator._id,
    isSynthetic: true,
  };
  patientData.duplicateDetectionHash = createPatientDuplicateHash(patientData);
  const duplicate = await Patient.findOne({
    duplicateDetectionHash: patientData.duplicateDetectionHash,
  });
  if (duplicate) {
    throw new Error('Refusing to reuse a patient record belonging to another demo identity.');
  }
  await Patient.create(patientData);
}

export async function seedDemoAccounts() {
  if (!areDemoAccountsEnabled()) {
    throw new Error('Demo-account seeding requires DEMO_ACCOUNTS_ENABLED=true in development.');
  }

  const hospital = await getSyntheticDemoHospital();
  const users = [];
  for (const account of demoAccounts) {
    users.push(await findOrCreateDemoUser(account, hospital));
  }

  const administrator = users.find(({ role }) => role === 'super_admin');
  const doctor = users.find(({ role }) => role === 'doctor');
  const patient = users.find(({ role }) => role === 'patient');
  await ensureDoctorProfile(doctor, hospital);
  await ensurePatientProfile(patient, administrator, hospital);

  return { users: users.length, doctors: 1, patients: 1, hospital: 1 };
}
