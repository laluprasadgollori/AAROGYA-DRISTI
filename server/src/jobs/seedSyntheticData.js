import { randomBytes } from 'node:crypto';
import * as models from '../models/index.js';
import {
  CareAssignment,
  DoctorProfile,
  Hospital,
  Patient,
  User,
  createPatientDuplicateHash,
} from '../models/index.js';
import { hashPassword } from '../utils/passwords.js';
import { areDemoAccountsEnabled } from '../config/demoAccounts.js';
import { seedDemoAccounts } from './seedDemoAccounts.js';

const roleUsers = [
  { name: 'Synthetic Patient Account', email: 'demo.patient@example.test', role: 'patient' },
  {
    name: 'Synthetic Health Worker',
    email: 'demo.health-worker@example.test',
    role: 'health_worker',
  },
  {
    name: 'Synthetic Medical Officer',
    email: 'demo.doctor@example.test',
    role: 'doctor',
    doctorType: 'medical_officer',
  },
  { name: 'Synthetic Navigator', email: 'demo.navigator@example.test', role: 'navigator' },
  {
    name: 'Synthetic Hospital Admin',
    email: 'demo.hospital-admin@example.test',
    role: 'hospital_admin',
  },
  {
    name: 'Synthetic District Officer',
    email: 'demo.district-officer@example.test',
    role: 'district_officer',
  },
  { name: 'Synthetic Platform Admin', email: 'demo.super-admin@example.test', role: 'super_admin' },
  {
    name: 'Synthetic Specialist Two',
    email: 'demo.doctor-02@example.test',
    role: 'doctor',
    doctorType: 'specialist',
  },
  {
    name: 'Synthetic Medical Officer Three',
    email: 'demo.doctor-03@example.test',
    role: 'doctor',
    doctorType: 'medical_officer',
  },
  {
    name: 'Synthetic Specialist Four',
    email: 'demo.doctor-04@example.test',
    role: 'doctor',
    doctorType: 'specialist',
  },
  {
    name: 'Synthetic Medical Officer Five',
    email: 'demo.doctor-05@example.test',
    role: 'doctor',
    doctorType: 'medical_officer',
  },
  {
    name: 'Synthetic Specialist Six',
    email: 'demo.doctor-06@example.test',
    role: 'doctor',
    doctorType: 'specialist',
  },
];

const patientProfiles = [
  ['Synthetic Demo Case', 46, 'female', 'G. Madugula'],
  ['Synthetic Patient 02', 34, 'male', 'Paderu'],
  ['Synthetic Patient 03', 58, 'female', 'Hukumpeta'],
  ['Synthetic Patient 04', 41, 'male', 'Araku Valley'],
  ['Synthetic Patient 05', 29, 'female', 'Dumbriguda'],
  ['Synthetic Patient 06', 63, 'male', 'Ananthagiri'],
  ['Synthetic Patient 07', 52, 'female', 'Chintapalli'],
  ['Synthetic Patient 08', 37, 'male', 'G. Madugula'],
  ['Synthetic Patient 09', 71, 'female', 'Paderu'],
  ['Synthetic Patient 10', 45, 'male', 'Hukumpeta'],
  ['Synthetic Patient 11', 23, 'female', 'Araku Valley'],
  ['Synthetic Patient 12', 66, 'male', 'Dumbriguda'],
  ['Synthetic Patient 13', 55, 'female', 'Ananthagiri'],
  ['Synthetic Patient 14', 31, 'male', 'Chintapalli'],
  ['Synthetic Patient 15', 48, 'female', 'G. Madugula'],
  ['Synthetic Patient 16', 39, 'male', 'Paderu'],
  ['Synthetic Patient 17', 74, 'female', 'Hukumpeta'],
  ['Synthetic Patient 18', 27, 'male', 'Araku Valley'],
  ['Synthetic Patient 19', 60, 'female', 'Dumbriguda'],
  ['Synthetic Patient 20', 43, 'male', 'Ananthagiri'],
];

async function findOrCreateSynthetic(Model, filter, document) {
  const existing = await Model.findOne(filter);
  if (existing) {
    if (!existing.isSynthetic) {
      throw new Error(`Refusing to reuse non-synthetic ${Model.modelName} seed key.`);
    }
    return existing;
  }
  return Model.create({ ...document, isSynthetic: true });
}

async function findOrCreateSyntheticUser(userData, temporaryCredentials) {
  const existing = await User.findOne({ email: userData.email }).select('+passwordHash');
  if (existing && !existing.isSynthetic) {
    throw new Error('Refusing to reuse a non-synthetic user seed key.');
  }
  if (existing?.passwordHash) return existing;

  const temporaryPassword = `Demo!A1${randomBytes(24).toString('base64url')}`;
  const user = existing || new User({ ...userData, isSynthetic: true });
  Object.assign(user, userData, {
    passwordHash: await hashPassword(temporaryPassword),
    mustChangePassword: true,
    isSynthetic: true,
  });
  await user.save();
  temporaryCredentials.push({
    email: user.email,
    role: user.role,
    temporaryPassword,
  });
  return user;
}

export async function resetSyntheticData() {
  const resetOrder = Object.values(models).filter(
    (Model) =>
      typeof Model?.deleteMany === 'function' &&
      Model.modelName !== 'AuditLog' &&
      Model.schema?.path('isSynthetic'),
  );
  for (const Model of resetOrder) {
    await Model.deleteMany({ isSynthetic: true });
  }
}

export async function seedSyntheticData() {
  const hospitals = [];
  hospitals.push(
    await findOrCreateSynthetic(
      Hospital,
      { code: 'SYN-HOSP-001' },
      {
        code: 'SYN-HOSP-001',
        name: 'Synthetic Demo Primary Health Centre',
        type: 'phc',
        address: { village: 'Paderu', mandal: 'Paderu', district: 'Alluri Sitharama Raju' },
      },
    ),
  );
  hospitals.push(
    await findOrCreateSynthetic(
      Hospital,
      { code: 'SYN-HOSP-002' },
      {
        code: 'SYN-HOSP-002',
        name: 'Synthetic Demo District Hospital',
        type: 'district_hospital',
        address: { village: 'Paderu', mandal: 'Paderu', district: 'Alluri Sitharama Raju' },
      },
    ),
  );

  const temporaryCredentials = [];
  const users = [];
  for (const userData of roleUsers) {
    const accountData =
      userData.role === 'hospital_admin'
        ? { ...userData, hospitalRef: hospitals[0]._id }
        : userData;
    users.push(await findOrCreateSyntheticUser(accountData, temporaryCredentials));
  }

  const doctorUsers = users.filter((user) => user.role === 'doctor');
  for (const [index, doctor] of doctorUsers.entries()) {
    if (!doctor.hospitalRef) {
      doctor.hospitalRef = hospitals[index % hospitals.length]._id;
      await doctor.save();
    }
    await findOrCreateSynthetic(
      DoctorProfile,
      { userRef: doctor._id },
      {
        userRef: doctor._id,
        doctorType: doctor.doctorType,
        registrationNumber: `SYNTH-REG-${String(index + 1).padStart(4, '0')}`,
        hospitalRef: hospitals[index % hospitals.length]._id,
        specialities: doctor.doctorType === 'specialist' ? ['synthetic-specialty'] : [],
        languages: ['en', 'te'],
      },
    );
  }

  const healthWorker = users.find((user) => user.role === 'health_worker');
  const patientAccount = users.find((user) => user.role === 'patient');
  if (!healthWorker.hospitalRef) {
    healthWorker.hospitalRef = hospitals[0]._id;
    await healthWorker.save();
  }
  const seededPatients = [];
  for (const [index, [name, age, sex, village]] of patientProfiles.entries()) {
    const patientData = {
      name,
      age,
      sex,
      phone: `+9100000000${String(index + 1).padStart(2, '0')}`,
      village,
      habitation: `Synthetic Habitation ${String(index + 1).padStart(2, '0')}`,
      gramPanchayat: `Synthetic GP ${String((index % 5) + 1).padStart(2, '0')}`,
      mandal: 'Synthetic Paderu Mandal',
      phc: hospitals[0].name,
      hospitalRef: hospitals[0]._id,
      createdBy: healthWorker._id,
      isSynthetic: true,
    };

    if (index === 0) {
      patientData.userRef = patientAccount._id;
      patientData.symptoms = {
        whitePatch: { present: true, durationDays: 90, site: 'inner cheek' },
      };
      patientData.exposureHistory = {
        chewingTobacco: { status: 'current', durationYears: 12, frequency: 'daily' },
      };
    }

    const duplicateDetectionHash = createPatientDuplicateHash(patientData);
    const patient = await findOrCreateSynthetic(
      Patient,
      { duplicateDetectionHash },
      { ...patientData, duplicateDetectionHash },
    );
    if (!patient.hospitalRef) {
      patient.hospitalRef = hospitals[0]._id;
      await patient.save();
    }
    if (index === 0) {
      if (patient.userRef && String(patient.userRef) !== String(patientAccount._id)) {
        throw new Error('Refusing to reassign the synthetic demo patient to a different account.');
      }
      if (!patient.userRef) {
        patient.userRef = patientAccount._id;
        await patient.save();
      }
    }
    seededPatients.push(patient);
  }

  for (const [index, patient] of seededPatients.entries()) {
    const sameHospitalDoctors = doctorUsers.filter(
      (doctor) => String(doctor.hospitalRef) === String(patient.hospitalRef),
    );
    const assignees = [
      healthWorker,
      sameHospitalDoctors[index % sameHospitalDoctors.length],
    ].filter(Boolean);
    for (const assignee of assignees) {
      await findOrCreateSynthetic(
        CareAssignment,
        { patientRef: patient._id, assigneeRef: assignee._id, status: 'active' },
        {
          patientRef: patient._id,
          assigneeRef: assignee._id,
          assignedBy: healthWorker._id,
          status: 'active',
        },
      );
    }
  }

  const demoAccounts = areDemoAccountsEnabled() ? await seedDemoAccounts() : undefined;

  return {
    users: users.length,
    hospitals: hospitals.length,
    doctors: doctorUsers.length,
    patients: patientProfiles.length,
    demoPatient: 'Synthetic Demo Case (46, G. Madugula)',
    temporaryCredentials,
    demoAccounts,
  };
}
