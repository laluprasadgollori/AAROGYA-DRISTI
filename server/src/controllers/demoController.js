import { DemoConfiguration, demoStepKeys } from '../models/DemoConfiguration.js';
import { writeAuditLog } from '../services/auditService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

async function getOrCreateConfiguration() {
  let configuration = await DemoConfiguration.findOne({ key: 'global' });
  if (!configuration) configuration = await DemoConfiguration.create({ key: 'global' });
  return configuration;
}

function present(configuration) {
  return {
    enabled: configuration.enabled,
    steps: configuration.steps,
    simulations: configuration.simulations,
    updatedAt: configuration.updatedAt,
  };
}

export const getDemoMode = asyncHandler(async (_req, res) => {
  res.json({ demo: present(await getOrCreateConfiguration()) });
});

export const updateDemoMode = asyncHandler(async (req, res) => {
  const configuration = await getOrCreateConfiguration();
  configuration.enabled = req.body.enabled;
  configuration.updatedBy = String(req.user._id);
  if (!configuration.enabled) {
    configuration.steps = demoStepKeys.map((key) => ({ key }));
    configuration.simulations = [];
  }
  await configuration.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'GuidedDemoMode',
    metadata: { enabled: configuration.enabled },
  });
  res.json({ demo: present(configuration) });
});

export const updateDemoStep = asyncHandler(async (req, res) => {
  const configuration = await getOrCreateConfiguration();
  if (!configuration.enabled) {
    throw new HttpError(
      409,
      'Turn on guided demo mode before updating its checklist.',
      'DEMO_MODE_OFF',
    );
  }
  const step = configuration.steps.find(({ key }) => key === req.params.step);
  if (!step) throw new HttpError(404, 'Demo checklist step was not found.', 'NOT_FOUND');
  step.completedAt = req.body.completed ? new Date() : undefined;
  step.completedBy = req.body.completed ? String(req.user._id) : undefined;
  configuration.updatedBy = String(req.user._id);
  await configuration.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'update',
    resourceType: 'GuidedDemoStep',
    resourceId: req.params.step,
    metadata: { completed: req.body.completed },
  });
  res.json({ demo: present(configuration) });
});

export const runDemoSimulation = asyncHandler(async (req, res) => {
  const configuration = await getOrCreateConfiguration();
  if (!configuration.enabled) {
    throw new HttpError(
      409,
      'Turn on guided demo mode before running a simulator.',
      'DEMO_MODE_OFF',
    );
  }
  const now = new Date();
  const previous = configuration.simulations.find(({ key }) => key === req.body.scenario);
  if (previous) {
    previous.lastRunAt = now;
    previous.lastRunBy = String(req.user._id);
    previous.runCount += 1;
  } else {
    configuration.simulations.push({
      key: req.body.scenario,
      lastRunAt: now,
      lastRunBy: String(req.user._id),
      runCount: 1,
    });
  }
  configuration.updatedBy = String(req.user._id);
  await configuration.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'GuidedDemoSimulation',
    resourceId: req.body.scenario,
    metadata: { scenario: req.body.scenario, safeSimulationOnly: true },
  });
  res.status(201).json({
    demo: present(configuration),
    simulation: {
      scenario: req.body.scenario,
      simulated: true,
      changedPatientRecords: false,
      occurredAt: now,
    },
  });
});
