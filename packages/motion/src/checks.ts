/**
 * Checks of what callers pass in (internal). They always run, in production too, and throw
 * before anything changes. Coding agents correct their code from the message, so each one names
 * the option, the value received and what is valid. It is built only once a check fails.
 */

/** Throws for `value`, given as `name`: a RangeError for a number, a TypeError for anything else. */
export function invalid(name: string, value: unknown, valid: string): never {
  const message = `Invalid ${name}: ${typeof value === 'string' ? JSON.stringify(value) : String(value)}. It must be ${valid}.`;
  throw typeof value === 'number' ? new RangeError(message) : new TypeError(message);
}

/** Throws unless `value` is a finite number. In a Group, `key` is the member it is for. */
export function checkFinite(value: unknown, name: string, key?: string): void {
  if (!Number.isFinite(value)) invalid(key === undefined ? name : `${name} for "${key}"`, value, 'a finite number');
}

/** Throws unless `value` is a finite number above 0. `hint` ends the message. */
export function checkPositive(value: unknown, name: string, hint = ''): void {
  if (!(Number.isFinite(value) && (value as number) > 0)) invalid(name, value, `a finite number above 0${hint}`);
}
