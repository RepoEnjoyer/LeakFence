export const SEVERITY_ORDER = Object.freeze({
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
});

export function severityAtLeast(actual, threshold) {
  if (threshold === "never") return false;
  return SEVERITY_ORDER[actual] >= SEVERITY_ORDER[threshold];
}

export function assertSeverity(value, { allowNever = false } = {}) {
  if (Object.hasOwn(SEVERITY_ORDER, value)) return value;
  if (allowNever && value === "never") return value;
  throw new Error(`Invalid severity "${value}"`);
}
