export type ConfigSource = 'override' | 'environment' | 'default';

/**
 * Reports where each effective value came from. Overrides win; otherwise a
 * value that differs from the built-in default came from the environment.
 * Arrays are compared structurally so `corsOrigins` is not always "environment".
 */
export function configSourceMap(
  base: Record<string, unknown>,
  defaults: Record<string, unknown>,
  overrides: Record<string, unknown>,
): Record<string, ConfigSource> {
  const sources: Record<string, ConfigSource> = {};
  for (const key of Object.keys(defaults)) {
    if (Object.prototype.hasOwnProperty.call(overrides, key)) {
      sources[key] = 'override';
    } else if (JSON.stringify(base[key]) !== JSON.stringify(defaults[key])) {
      sources[key] = 'environment';
    } else {
      sources[key] = 'default';
    }
  }
  return sources;
}
