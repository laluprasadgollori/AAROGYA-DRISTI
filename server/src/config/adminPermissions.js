export const adminPermissionMatrix = [
  {
    key: 'admin.dashboard.read',
    description: 'Read dashboard totals and non-clinical activity for the assigned scope.',
    roles: ['hospital_admin', 'super_admin'],
  },
  {
    key: 'admin.reports.read',
    description: 'Read aggregated reports for the assigned scope.',
    roles: ['hospital_admin', 'super_admin'],
  },
  {
    key: 'hospital.patients.read',
    description: 'Read the hospital patient directory without clinical record details.',
    roles: ['hospital_admin'],
  },
  {
    key: 'platform.operations.read',
    description: 'Read platform doctor, patient, appointment, QR, and video summaries.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.hospitals.verify',
    description: 'Verify or revoke verification for a hospital.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.doctors.verify',
    description: 'Verify or revoke verification for a doctor.',
    roles: ['super_admin'],
  },
  {
    key: 'hospital.profile.read',
    description: 'Read the authenticated administrator’s hospital profile.',
    roles: ['hospital_admin'],
  },
  {
    key: 'hospital.profile.write',
    description: 'Edit the authenticated administrator’s hospital profile.',
    roles: ['hospital_admin'],
  },
  {
    key: 'hospital.staff.create',
    description: 'Create staff accounts at the authenticated hospital.',
    roles: ['hospital_admin', 'super_admin'],
  },
  {
    key: 'hospital.doctors.manage',
    description: 'Create and deactivate doctors assigned to the authenticated hospital.',
    roles: ['hospital_admin', 'super_admin'],
  },
  {
    key: 'hospital.slots.manage',
    description: 'Manage appointment slot templates and blocks for the authenticated hospital.',
    roles: ['hospital_admin'],
  },
  {
    key: 'hospital.appointments.manage',
    description: 'View and manage appointments belonging to the authenticated hospital.',
    roles: ['hospital_admin', 'super_admin'],
  },
  {
    key: 'hospital.statistics.read',
    description: 'Read non-clinical appointment statistics for the authenticated hospital.',
    roles: ['hospital_admin'],
  },
  {
    key: 'platform.hospitals.manage',
    description: 'Create, edit, deactivate hospitals, and assign hospital administrators.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.users.manage',
    description: 'Search users and administer roles, account state, passwords, and MFA.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.settings.manage',
    description: 'Configure versioned AI safety text, emergency settings, and feature flags.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.health.read',
    description: 'Read API, database, storage, AI, video, and recent error status.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.audit.read',
    description: 'Search the append-only audit log.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.audit.export',
    description: 'Export filtered audit log entries. Exports are themselves audited.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.demo.reset',
    description: 'Reset and reseed synthetic demo records only.',
    roles: ['super_admin'],
  },
  {
    key: 'platform.permissions.read',
    description: 'Read this permission matrix generated from server route authorization.',
    roles: ['super_admin'],
  },
];
