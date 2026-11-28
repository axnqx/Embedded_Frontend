/**
 * Application configuration.
 * Keep environment-specific switches here rather than scattering them through the UI.
 */
export const APP_CONFIG = Object.freeze({
  dataSource: 'api', // Change to 'mock' to use the offline demo simulator.
  apiBaseUrl: 'http://localhost:8000',
  apiPollIntervalMs: 1_000,
  mockSampleIntervalMs: 1_000,
  defaultWarningThreshold: 150,
  defaultDangerThreshold: 200,
  adcMax: 255,
  defaultStaleAfterMs: 10_000,
});
