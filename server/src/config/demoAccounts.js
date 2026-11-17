import { env } from './env.js';

export const demoAccounts = [
  {
    email: 'admin@oralcare.demo',
    role: 'super_admin',
    portal: 'admin',
    name: 'Synthetic Demo Administrator',
    password: 'Admin@123',
  },
  {
    email: 'doctor@oralcare.demo',
    role: 'doctor',
    portal: 'doctor',
    name: 'Dr. Ananya Sharma',
    doctorType: 'medical_officer',
    password: 'Doctor@123',
  },
  {
    email: 'patient@oralcare.demo',
    role: 'patient',
    portal: 'patient',
    name: 'Rahul Kumar',
    password: 'Patient@123',
  },
];

const demoAccountsByEmail = new Map(demoAccounts.map((account) => [account.email, account]));

export function getDemoAccount(email) {
  return demoAccountsByEmail.get(String(email).trim().toLowerCase());
}

export function areDemoAccountsEnabled(environment = env) {
  return environment.NODE_ENV === 'development' && environment.DEMO_ACCOUNTS_ENABLED === true;
}
