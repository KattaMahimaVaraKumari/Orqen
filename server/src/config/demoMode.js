export const DEMO_LIMITS = Object.freeze({
  workflows: 25,
  runs: 1000,
});

export class DemoModeConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DemoModeConfigurationError';
  }
}

export function isDemoMode() {
  const configuredMode = process.env.DEMO_MODE;
  if (configuredMode === undefined || configuredMode === 'false') return false;
  if (configuredMode === 'true') return true;
  throw new DemoModeConfigurationError('DEMO_MODE must be set to true or false.');
}

export function assertDemoDatabaseName(databaseName) {
  if (!isDemoMode()) return;

  const expectedName = process.env.DEMO_DATABASE_NAME?.trim();
  if (!expectedName || (
    expectedName !== 'orqen' &&
    !expectedName.toLowerCase().includes('demo')
  )) {
    throw new DemoModeConfigurationError(
      'DEMO_MODE requires DEMO_DATABASE_NAME to identify a dedicated demo database.'
    );
  }
  if (databaseName !== expectedName) {
    throw new DemoModeConfigurationError(
      'Connected database does not match DEMO_DATABASE_NAME.'
    );
  }
}
