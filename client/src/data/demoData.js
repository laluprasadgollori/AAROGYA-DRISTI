export const demoDepartments = [
  { id: 'oral-oncology', titleKey: 'oralOncology', icon: 'stethoscope' },
  { id: 'oral-medicine', titleKey: 'oralMedicine', icon: 'heartPulse' },
  { id: 'oral-surgery', titleKey: 'oralSurgery', icon: 'cross' },
  { id: 'ent', titleKey: 'ent', icon: 'ear' },
  { id: 'dental-care', titleKey: 'dentalCare', icon: 'smile' },
  { id: 'general-medicine', titleKey: 'generalMedicine', icon: 'briefcaseMedical' },
  { id: 'dermatology', titleKey: 'dermatology', icon: 'scanFace' },
  { id: 'pathology', titleKey: 'pathology', icon: 'microscope' },
  { id: 'oncology', titleKey: 'oncology', icon: 'ribbon' },
  { id: 'nutrition', titleKey: 'nutrition', icon: 'apple' },
  { id: 'preventive-healthcare', titleKey: 'preventiveHealthcare', icon: 'shieldCheck' },
  { id: 'psychology', titleKey: 'psychology', icon: 'brain' },
];

export const demoDoctors = [
  { name: 'Dr. Ananya Sharma', department: 'oralOncology', experience: 8 },
  { name: 'Dr. Vikram Rao', department: 'oralMedicine', experience: 12 },
  { name: 'Dr. Meera Nair', department: 'oralSurgery', experience: 9 },
  { name: 'Dr. Arjun Patel', department: 'ent', experience: 11 },
  { name: 'Dr. Kavya Reddy', department: 'dentalCare', experience: 7 },
  { name: 'Dr. Rahul Menon', department: 'generalMedicine', experience: 14 },
  { name: 'Dr. Isha Kapoor', department: 'pathology', experience: 10 },
  { name: 'Dr. Sana Khan', department: 'nutrition', experience: 6 },
];

export const demoHospitals = [
  'Oral Care Demo Hospital',
  'Riverside Demo Medical Centre',
  'Northstar Demo Hospital',
  'Community Wellness Demo Clinic',
  'Central Demo Health Institute',
].map((name, index) => ({ id: `demo-hospital-${index + 1}`, name, isDemo: true }));

export const demoPatients = [
  ['Rahul Kumar', 28, 'PAT1001'],
  ['Priya Reddy', 34, 'PAT1002'],
  ['Arun Kumar', 42, 'PAT1003'],
  ['Meena Rao', 51, 'PAT1004'],
  ['Sanjay Patel', 37, 'PAT1005'],
  ['Lakshmi Nair', 46, 'PAT1006'],
  ['Kiran Das', 29, 'PAT1007'],
  ['Asha Menon', 63, 'PAT1008'],
  ['Ravi Kapoor', 55, 'PAT1009'],
  ['Nisha Khan', 31, 'PAT1010'],
].map(([name, age, id]) => ({ name, age, id, isDemo: true }));

export const demoAppointments = Array.from({ length: 15 }, (_, index) => ({
  id: `DEMO-APT-${String(index + 1).padStart(3, '0')}`,
  patient: demoPatients[index % demoPatients.length].name,
  doctor: demoDoctors[index % demoDoctors.length].name,
  department: demoDepartments[index % demoDepartments.length].id,
  dayOffset: index % 8,
  status: ['scheduled', 'requested', 'completed'][index % 3],
  isDemo: true,
}));

export const demoPrescriptions = Array.from({ length: 10 }, (_, index) => ({
  id: `DEMO-RX-${String(index + 1).padStart(3, '0')}`,
  patient: demoPatients[index % demoPatients.length].name,
  author: demoDoctors[index % demoDoctors.length].name,
  instructions: 'Demo record only. Follow the directions in your clinician-authored care plan.',
  isDemo: true,
}));

export const demoScreenings = Array.from({ length: 10 }, (_, index) => ({
  id: `DEMO-SCR-${String(index + 1).padStart(3, '0')}`,
  patient: demoPatients[index % demoPatients.length].name,
  status: index % 3 === 0 ? 'awaitingReview' : 'recorded',
  note: 'Demo screening record. A clinician review is required; this is not a diagnosis.',
  isDemo: true,
}));

export const demoHospitalsCount = demoHospitals.length;
export const demoPatientDirectoryCount = demoPatients.length;
export const demoDoctorDirectoryCount = demoDoctors.length;
