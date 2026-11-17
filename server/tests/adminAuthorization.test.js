import test from 'node:test';
import assert from 'node:assert/strict';
import { adminPermissionMatrix } from '../src/config/adminPermissions.js';
import { requireAdminPermission } from '../src/middleware/requireAdminPermission.js';
import { scopeToHospital } from '../src/middleware/scopeToHospital.js';
import {
  doctorCreateSchema,
  doctorUpdateSchema,
  hospitalVerificationSchema,
} from '../src/validators/adminValidators.js';

function invoke(middleware, req) {
  const result = { statusCode: 200, body: null, nextCalled: false };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  middleware(req, res, () => {
    result.nextCalled = true;
  });
  return result;
}

test('all platform console permissions reject every role except super_admin', () => {
  const platformPermissions = adminPermissionMatrix.filter((entry) =>
    entry.key.startsWith('platform.'),
  );
  const otherRoles = [
    'patient',
    'health_worker',
    'doctor',
    'navigator',
    'hospital_admin',
    'district_officer',
  ];

  for (const permission of platformPermissions) {
    assert.deepEqual(permission.roles, ['super_admin']);
    for (const role of otherRoles) {
      const result = invoke(requireAdminPermission(permission.key), {
        user: { role },
        id: 'request',
      });
      assert.equal(result.statusCode, 403, `${role} must be denied ${permission.key}`);
      assert.equal(result.nextCalled, false);
      assert.equal(result.body.error.code, 'FORBIDDEN');
    }
  }
});

test('hospital scope rejects foreign hospital ids for doctors, slot templates, and appointments', () => {
  const hospitalAdmin = { role: 'hospital_admin', hospitalRef: '507f1f77bcf86cd799439011' };
  const foreignHospital = '507f1f77bcf86cd799439012';
  const requests = [
    { params: { hospitalId: foreignHospital } },
    { query: { hospitalRef: foreignHospital } },
    { body: { hospitalRef: foreignHospital } },
  ];

  for (const context of requests) {
    const result = invoke(scopeToHospital, {
      user: hospitalAdmin,
      params: {},
      query: {},
      body: {},
      ...context,
      id: 'request',
    });
    assert.equal(result.statusCode, 403);
    assert.equal(result.nextCalled, false);
    assert.equal(result.body.error.code, 'HOSPITAL_SCOPE_FORBIDDEN');
  }
});

test('hospital scope is derived from the signed-in administrator rather than request input', () => {
  const adminHospital = '507f1f77bcf86cd799439011';
  const result = invoke(scopeToHospital, {
    user: { role: 'hospital_admin', hospitalRef: adminHospital },
    params: {},
    query: { hospitalRef: adminHospital },
    body: { hospitalRef: adminHospital },
    id: 'request',
  });
  assert.equal(result.nextCalled, true);
});

test('dashboard and reports are scoped to administrator roles while platform operations stay super-admin only', () => {
  for (const permission of ['admin.dashboard.read', 'admin.reports.read']) {
    for (const role of ['hospital_admin', 'super_admin']) {
      const result = invoke(requireAdminPermission(permission), {
        user: { role },
        id: 'request',
      });
      assert.equal(result.nextCalled, true, `${role} should be able to read ${permission}`);
    }
  }
  for (const permission of ['platform.operations.read', 'platform.hospitals.verify']) {
    assert.deepEqual(
      adminPermissionMatrix.find((entry) => entry.key === permission).roles,
      ['super_admin'],
    );
    const result = invoke(requireAdminPermission(permission), {
      user: { role: 'hospital_admin' },
      id: 'request',
    });
    assert.equal(result.statusCode, 403);
  }
});

test('hospital and doctor management schemas accept valid updates and reject invalid input', () => {
  assert.equal(hospitalVerificationSchema.safeParse({ isVerified: true }).success, true);
  assert.equal(hospitalVerificationSchema.safeParse({ isVerified: 'true' }).success, false);
  assert.equal(
    doctorCreateSchema.safeParse({
      name: 'Demo Doctor',
      email: 'doctor@example.test',
      doctorType: 'specialist',
      qualification: 'MBBS',
      specialities: ['General Medicine'],
      hospitalRef: '507f1f77bcf86cd799439011',
      experienceYears: 5,
    }).success,
    true,
  );
  assert.equal(doctorUpdateSchema.safeParse({ experienceYears: 81 }).success, false);
  assert.equal(doctorUpdateSchema.safeParse({ qualification: 'MD' }).success, true);
});
