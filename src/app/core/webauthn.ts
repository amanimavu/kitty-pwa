import { base64UrlToBytes, bytesToBase64Url, randomBytes, utf8Bytes, type Bytes } from './bytes';

export interface ParsedRegistrationCredential {
  credentialId: string;
  publicKey: JsonWebKey;
  algorithm: number;
  signCount: number;
}

export type StoredCredential = ParsedRegistrationCredential;

export type CborValue = number | string | Bytes | boolean | null | CborValue[] | Map<CborValue, CborValue>;

const FLAG_USER_PRESENT = 0x01;
const FLAG_USER_VERIFIED = 0x04;
const FLAG_ATTESTED_CREDENTIAL_DATA = 0x40;

function decodeCborLength(bytes: Bytes, offset: number, additional: number): { length: number; next: number } {
  if (additional < 24) return { length: additional, next: offset };
  if (additional === 24) {
    if (offset + 1 > bytes.length) throw new Error('Incomplete CBOR length.');
    return { length: bytes[offset], next: offset + 1 };
  }
  if (additional === 25) {
    if (offset + 2 > bytes.length) throw new Error('Incomplete CBOR length.');
    return { length: ((bytes[offset] << 8) | bytes[offset + 1]) >>> 0, next: offset + 2 };
  }
  if (additional === 26) {
    if (offset + 4 > bytes.length) throw new Error('Incomplete CBOR length.');
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 4);
    return { length: view.getUint32(0), next: offset + 4 };
  }
  if (additional === 27) {
    if (offset + 8 > bytes.length) throw new Error('Incomplete CBOR length.');
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
    const value = view.getBigUint64(0);
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('CBOR value is too large.');
    return { length: Number(value), next: offset + 8 };
  }
  throw new Error('Unsupported indefinite CBOR length.');
}

function decodeCborItem(bytes: Bytes, offset: number): { value: CborValue; next: number } {
  if (offset >= bytes.length) throw new Error('Unexpected end of CBOR data.');
  const initial = bytes[offset];
  const major = initial >> 5;
  const additional = initial & 0x1f;
  let cursor = offset + 1;

  if (major === 7) {
    if (additional === 20) return { value: false, next: cursor };
    if (additional === 21) return { value: true, next: cursor };
    if (additional === 22) return { value: null, next: cursor };
    throw new Error('Unsupported CBOR simple value.');
  }

  if (major === 6) {
    const tagged = decodeCborLength(bytes, cursor, additional);
    cursor = tagged.next;
    return decodeCborItem(bytes, cursor);
  }

  const decodedLength = decodeCborLength(bytes, cursor, additional);
  cursor = decodedLength.next;
  const length = decodedLength.length;

  switch (major) {
    case 0: {
      if (!Number.isSafeInteger(length)) throw new Error('CBOR integer is too large.');
      return { value: length, next: cursor };
    }
    case 1: {
      const value = -1 - length;
      if (!Number.isSafeInteger(value)) throw new Error('CBOR integer is too large.');
      return { value, next: cursor };
    }
    case 2: {
      if (cursor + length > bytes.length) throw new Error('Incomplete CBOR byte string.');
      return { value: bytes.slice(cursor, cursor + length), next: cursor + length };
    }
    case 3: {
      if (cursor + length > bytes.length) throw new Error('Incomplete CBOR text string.');
      const value = new TextDecoder().decode(bytes.slice(cursor, cursor + length));
      return { value, next: cursor + length };
    }
    case 4: {
      const items: CborValue[] = [];
      for (let index = 0; index < length; index += 1) {
        const item = decodeCborItem(bytes, cursor);
        items.push(item.value);
        cursor = item.next;
      }
      return { value: items, next: cursor };
    }
    case 5: {
      const map = new Map<CborValue, CborValue>();
      for (let index = 0; index < length; index += 1) {
        const key = decodeCborItem(bytes, cursor);
        const value = decodeCborItem(bytes, key.next);
        map.set(key.value, value.value);
        cursor = value.next;
      }
      return { value: map, next: cursor };
    }
    default:
      throw new Error('Unsupported CBOR major type.');
  }
}

export function decodeCbor(bytes: Bytes): CborValue {
  return decodeCborItem(bytes, 0).value;
}

function ensureBytes(value: CborValue | undefined, label: string): Bytes {
  if (!(value instanceof Uint8Array)) throw new Error(`Invalid WebAuthn ${label}.`);
  return value as Bytes;
}

function ensureMap(value: CborValue | undefined, label: string): Map<CborValue, CborValue> {
  if (!(value instanceof Map)) throw new Error(`Invalid WebAuthn ${label}.`);
  return value;
}

function parseJwkFromCoseKey(cose: Map<CborValue, CborValue>): { algorithm: number; publicKey: JsonWebKey } {
  const kty = cose.get(1);
  const algorithm = cose.get(3);
  if (typeof algorithm !== 'number') throw new Error('WebAuthn credential is missing its algorithm.');

  if (kty === 2 && (algorithm === -7 || algorithm === -35 || algorithm === -36)) {
    const curveByAlgorithm: Record<number, { crv: string; xLength: number }> = {
      [-7]: { crv: 'P-256', xLength: 32 },
      [-35]: { crv: 'P-384', xLength: 48 },
      [-36]: { crv: 'P-521', xLength: 66 },
    };
    const curve = curveByAlgorithm[algorithm];
    const crv = cose.get(-1);
    const expectedCrv = algorithm === -7 ? 1 : algorithm === -35 ? 2 : 3;
    if (!curve || crv !== expectedCrv) throw new Error('Unsupported WebAuthn elliptic curve.');
    const x = ensureBytes(cose.get(-2), 'public key x coordinate');
    const y = ensureBytes(cose.get(-3), 'public key y coordinate');
    if (x.length !== curve.xLength || y.length !== curve.xLength) {
      throw new Error('Invalid WebAuthn public key coordinates.');
    }
    return {
      algorithm,
      publicKey: {
        kty: 'EC',
        crv: curve.crv,
        x: bytesToBase64Url(x),
        y: bytesToBase64Url(y),
        ext: true,
      },
    };
  }

  if (kty === 3 && algorithm === -257) {
    const n = ensureBytes(cose.get(-1), 'RSA modulus');
    const e = ensureBytes(cose.get(-2), 'RSA exponent');
    return {
      algorithm,
      publicKey: {
        kty: 'RSA',
        n: bytesToBase64Url(n),
        e: bytesToBase64Url(e),
        ext: true,
      },
    };
  }

  throw new Error(`Unsupported biometric credential algorithm (${algorithm}).`);
}

function parseAuthData(bytes: Bytes): {
  rpIdHash: Bytes;
  flags: number;
  signCount: number;
  credentialId?: Bytes;
  publicKey?: JsonWebKey;
  algorithm?: number;
} {
  if (bytes.length < 37) throw new Error('Incomplete WebAuthn authenticator data.');
  const rpIdHash = bytes.slice(0, 32);
  const flags = bytes[32];
  const signCountView = new DataView(bytes.buffer, bytes.byteOffset + 33, 4);
  const signCount = signCountView.getUint32(0);

  if ((flags & FLAG_ATTESTED_CREDENTIAL_DATA) === 0) {
    return { rpIdHash, flags, signCount };
  }
  if (bytes.length < 55) throw new Error('Incomplete WebAuthn attested credential data.');
  const credentialLengthView = new DataView(bytes.buffer, bytes.byteOffset + 53, 2);
  const credentialLength = credentialLengthView.getUint16(0);
  const credentialStart = 55;
  const credentialEnd = credentialStart + credentialLength;
  if (credentialEnd > bytes.length) throw new Error('Incomplete WebAuthn credential id.');
  const credentialId = bytes.slice(credentialStart, credentialEnd);
  const coseKey = ensureMap(decodeCbor(bytes.slice(credentialEnd)), 'credential public key');
  const { algorithm, publicKey } = parseJwkFromCoseKey(coseKey);
  return { rpIdHash, flags, signCount, credentialId, publicKey, algorithm };
}

function parseClientData(bytes: Bytes): {
  type?: string;
  challenge?: string;
  origin?: string;
  crossOrigin?: boolean;
} {
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as {
      type?: string;
      challenge?: string;
      origin?: string;
      crossOrigin?: boolean;
    };
  } catch {
    throw new Error('Invalid WebAuthn client data.');
  }
}

async function sha256(bytes: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

function equalBytes(left: Bytes, right: Bytes): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function checkRegistrationClientData(
  clientData: ReturnType<typeof parseClientData>,
  challenge: string,
  origin: string,
): void {
  if (clientData.type !== 'webauthn.create') throw new Error('Unexpected WebAuthn registration type.');
  if (clientData.challenge !== challenge) throw new Error('WebAuthn registration challenge does not match.');
  if (clientData.origin !== origin) throw new Error('WebAuthn registration origin does not match.');
  if (clientData.crossOrigin === true) throw new Error('Cross-origin WebAuthn registration is not allowed.');
}

export async function parseRegistrationCredential(
  credential: PublicKeyCredential,
  expected: { challenge: string; origin: string; rpId: string; credentialId: Bytes },
): Promise<ParsedRegistrationCredential> {
  if (credential.type !== 'public-key')
    throw new Error('Biometric registration did not return a public-key credential.');
  const response = credential.response as AuthenticatorAttestationResponse;
  if (!response?.attestationObject || !response.clientDataJSON) {
    throw new Error('Biometric registration response is incomplete.');
  }
  if (!equalBytes(new Uint8Array(credential.rawId), expected.credentialId)) {
    throw new Error('WebAuthn credential id does not match.');
  }

  const clientData = parseClientData(new Uint8Array(response.clientDataJSON));
  checkRegistrationClientData(clientData, expected.challenge, expected.origin);

  const attestation = ensureMap(decodeCbor(new Uint8Array(response.attestationObject)), 'attestation object');
  const authData = parseAuthData(ensureBytes(attestation.get('authData'), 'authenticator data'));
  if ((authData.flags & FLAG_USER_PRESENT) === 0) throw new Error('Biometric user presence was not verified.');
  if ((authData.flags & FLAG_USER_VERIFIED) === 0) throw new Error('Biometric user verification is required.');
  if (!authData.credentialId || !equalBytes(authData.credentialId, expected.credentialId)) {
    throw new Error('WebAuthn registration credential id is missing.');
  }
  const rpIdHash = await sha256(utf8Bytes(expected.rpId));
  if (!equalBytes(authData.rpIdHash, rpIdHash)) throw new Error('WebAuthn relying party does not match.');
  if (!authData.publicKey || authData.algorithm === undefined) {
    throw new Error('WebAuthn registration did not include a public key.');
  }

  return {
    credentialId: bytesToBase64Url(expected.credentialId),
    publicKey: authData.publicKey,
    algorithm: authData.algorithm,
    signCount: authData.signCount,
  };
}

export function buildAssertionRequestOptions(input: {
  challenge: Bytes;
  rpId: string;
  credentialId: string;
  transports?: AuthenticatorTransport[];
}): PublicKeyCredentialRequestOptions {
  return {
    challenge: input.challenge,
    rpId: input.rpId,
    allowCredentials: [
      {
        type: 'public-key',
        id: base64UrlToBytes(input.credentialId),
        ...(input.transports ? { transports: input.transports } : {}),
      },
    ],
    userVerification: 'required',
    timeout: 60_000,
  };
}

export function buildCreationOptions(input: {
  challenge: Bytes;
  rpId: string;
  userId: Bytes;
}): PublicKeyCredentialCreationOptions {
  return {
    challenge: input.challenge,
    rp: {
      id: input.rpId,
      name: 'Kitty',
    },
    user: {
      id: input.userId,
      name: 'Kitty local profile',
      displayName: 'Kitty',
    },
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 },
      { type: 'public-key', alg: -35 },
      { type: 'public-key', alg: -257 },
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'required',
    },
    timeout: 60_000,
    attestation: 'none',
  };
}

function derEcdsaToRaw(signature: Bytes, coordinateLength: number): Bytes {
  let offset = 0;
  if (signature[offset++] !== 0x30) throw new Error('Invalid ECDSA signature sequence.');
  if (offset >= signature.length) throw new Error('Invalid ECDSA signature.');
  let sequenceLength = signature[offset++];
  if ((sequenceLength & 0x80) !== 0) {
    const lengthBytes = sequenceLength & 0x7f;
    if (lengthBytes === 0 || lengthBytes > 2) throw new Error('Invalid ECDSA signature length.');
    sequenceLength = 0;
    for (let index = 0; index < lengthBytes; index += 1) {
      sequenceLength = (sequenceLength << 8) | signature[offset++];
    }
  }
  if (offset + sequenceLength !== signature.length) throw new Error('Invalid ECDSA signature length.');

  const readInteger = (): Bytes => {
    if (signature[offset++] !== 0x02) throw new Error('Invalid ECDSA signature integer.');
    const length = signature[offset++];
    if (length === undefined || offset + length > signature.length) {
      throw new Error('Invalid ECDSA signature integer length.');
    }
    let bytes = signature.slice(offset, offset + length);
    offset += length;
    while (bytes.length > coordinateLength && bytes[0] === 0) {
      bytes = bytes.slice(1);
    }
    if (bytes.length > coordinateLength) throw new Error('ECDSA signature coordinate is too large.');
    const padded = new Uint8Array(coordinateLength);
    padded.set(bytes, coordinateLength - bytes.length);
    return padded;
  };

  const r = readInteger();
  const s = readInteger();
  if (offset !== signature.length) throw new Error('Unexpected ECDSA signature bytes.');
  const raw = new Uint8Array(coordinateLength * 2);
  raw.set(r, 0);
  raw.set(s, coordinateLength);
  return raw;
}

async function importStoredPublicKey(credential: StoredCredential): Promise<CryptoKey> {
  if (credential.algorithm === -7) {
    return crypto.subtle.importKey('jwk', credential.publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'verify',
    ]);
  }
  if (credential.algorithm === -35) {
    return crypto.subtle.importKey('jwk', credential.publicKey, { name: 'ECDSA', namedCurve: 'P-384' }, false, [
      'verify',
    ]);
  }
  if (credential.algorithm === -36) {
    return crypto.subtle.importKey('jwk', credential.publicKey, { name: 'ECDSA', namedCurve: 'P-521' }, false, [
      'verify',
    ]);
  }
  if (credential.algorithm === -257) {
    return crypto.subtle.importKey('jwk', credential.publicKey, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
      'verify',
    ]);
  }
  throw new Error(`Unsupported biometric credential algorithm (${credential.algorithm}).`);
}

async function verifyAssertionSignature(
  credential: StoredCredential,
  signature: Bytes,
  signedData: Bytes,
): Promise<boolean> {
  const key = await importStoredPublicKey(credential);
  if (credential.algorithm === -7) {
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derEcdsaToRaw(signature, 32), signedData);
  }
  if (credential.algorithm === -35) {
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-384' }, key, derEcdsaToRaw(signature, 48), signedData);
  }
  if (credential.algorithm === -36) {
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-512' }, key, derEcdsaToRaw(signature, 66), signedData);
  }
  if (credential.algorithm === -257) {
    return crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, signature, signedData);
  }
  return false;
}

export async function verifyAssertion(
  credential: StoredCredential,
  assertion: PublicKeyCredential,
  expected: { challenge: string; origin: string; rpId: string },
): Promise<{ valid: boolean; signCount: number; reason?: string }> {
  try {
    if (assertion.type !== 'public-key')
      return { valid: false, signCount: credential.signCount, reason: 'invalid-type' };
    if (bytesToBase64Url(new Uint8Array(assertion.rawId)) !== credential.credentialId) {
      return { valid: false, signCount: credential.signCount, reason: 'credential-mismatch' };
    }
    const response = assertion.response as AuthenticatorAssertionResponse;
    if (!response?.authenticatorData || !response.clientDataJSON || !response.signature) {
      return { valid: false, signCount: credential.signCount, reason: 'incomplete-response' };
    }

    const clientData = parseClientData(new Uint8Array(response.clientDataJSON));
    if (clientData.type !== 'webauthn.get') {
      return { valid: false, signCount: credential.signCount, reason: 'invalid-type' };
    }
    if (clientData.challenge !== expected.challenge) {
      return { valid: false, signCount: credential.signCount, reason: 'challenge-mismatch' };
    }
    if (clientData.origin !== expected.origin || clientData.crossOrigin === true) {
      return { valid: false, signCount: credential.signCount, reason: 'origin-mismatch' };
    }

    const authenticatorData = new Uint8Array(response.authenticatorData);
    const authData = parseAuthData(authenticatorData);
    if ((authData.flags & FLAG_USER_PRESENT) === 0) {
      return { valid: false, signCount: credential.signCount, reason: 'user-not-present' };
    }
    if ((authData.flags & FLAG_USER_VERIFIED) === 0) {
      return { valid: false, signCount: credential.signCount, reason: 'user-not-verified' };
    }
    const rpIdHash = await sha256(utf8Bytes(expected.rpId));
    if (!equalBytes(authData.rpIdHash, rpIdHash)) {
      return { valid: false, signCount: credential.signCount, reason: 'rp-id-mismatch' };
    }
    if (credential.signCount > 0 && authData.signCount > 0 && authData.signCount <= credential.signCount) {
      return { valid: false, signCount: credential.signCount, reason: 'sign-count-rollback' };
    }

    const clientDataHash = await sha256(new Uint8Array(response.clientDataJSON));
    const signedData = new Uint8Array(authenticatorData.length + clientDataHash.length);
    signedData.set(authenticatorData, 0);
    signedData.set(clientDataHash, authenticatorData.length);

    const signature = new Uint8Array(response.signature);
    const valid = await verifyAssertionSignature(credential, signature, signedData);
    return valid
      ? { valid: true, signCount: authData.signCount }
      : { valid: false, signCount: credential.signCount, reason: 'invalid-signature' };
  } catch (error) {
    return {
      valid: false,
      signCount: credential.signCount,
      reason: error instanceof Error ? error.message : 'verification-error',
    };
  }
}

export function newChallenge(): Bytes {
  return randomBytes(32);
}

export async function isPlatformAuthenticatorAvailable(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.isSecureContext === false) return false;
  if (typeof PublicKeyCredential === 'undefined') return false;
  if (typeof navigator.credentials?.create !== 'function' || typeof navigator.credentials?.get !== 'function') {
    return false;
  }
  if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}
