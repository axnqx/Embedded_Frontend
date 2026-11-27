/**
 * Application configuration.
 * Keep environment-specific switches here rather than scattering them through the UI.
 */
export const APP_CONFIG = Object.freeze({
  dataSource: 'mock', // Change to 'api' when your backend is available.
  apiBaseUrl: 'http://localhost:3000',
  apiPollIntervalMs: 1_000,
  mockSampleIntervalMs: 1_000,
  defaultWarningThreshold: 150,
  defaultDangerThreshold: 200,
  adcMax: 255,
  defaultStaleAfterMs: 10_000,
});
