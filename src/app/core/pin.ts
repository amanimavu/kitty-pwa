import { base64UrlToBytes, bytesToBase64Url, randomBytes, utf8Bytes, type Bytes } from './bytes';

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;
export const NEW_PIN_LENGTH = 6;
export const PIN_PBKDF2_ITERATIONS = 150_000;
export const PIN_RULE_MESSAGE = 'PIN must be 4 to 6 digits.';
export const NEW_PIN_RULE_MESSAGE = 'New PIN must be 6 digits.';

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

export function isValidNewPin(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

async function derivePinHash(pin: string, salt: Bytes, iterations: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', utf8Bytes(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function hashPin(
  pin: string,
  salt: Bytes = randomBytes(16),
  iterations = PIN_PBKDF2_ITERATIONS,
): Promise<{ salt: string; hash: string; iterations: number }> {
  const hash = await derivePinHash(pin, salt, iterations);
  return {
    salt: bytesToBase64Url(salt),
    hash: bytesToBase64Url(hash),
    iterations,
  };
}

function constantTimeEqual(left: Bytes, right: Bytes): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

export async function verifyPinHash(
  pin: string,
  stored: { salt: string; hash: string; iterations: number },
): Promise<boolean> {
  const expected = base64UrlToBytes(stored.hash);
  const actual = await derivePinHash(pin, base64UrlToBytes(stored.salt), stored.iterations);
  return constantTimeEqual(actual, expected);
}
