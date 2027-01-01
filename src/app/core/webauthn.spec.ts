import { base64UrlToBytes, bytesToBase64Url, concatBytes, utf8Bytes, type Bytes } from './bytes';
import { buildAssertionRequestOptions, decodeCbor, parseRegistrationCredential, verifyAssertion } from './webauthn';

type TestCbor = number | string | Bytes | Map<TestCbor, TestCbor>;

function cborHeader(major: number, length: number): Bytes {
  if (length < 24) return new Uint8Array([(major << 5) | length]);
  if (length <= 0xff) return new Uint8Array([(major << 5) | 24, length]);
  if (length <= 0xffff) return new Uint8Array([(major << 5) | 25, length >> 8, length & 0xff]);
  return new Uint8Array([
    (major << 5) | 26,
    (length >>> 24) & 0xff,
    (length >>> 16) & 0xff,
    (length >>> 8) & 0xff,
    length & 0xff,
  ]);
}

function encodeCbor(value: TestCbor): Bytes {
  if (typeof value === 'number') {
    return value >= 0 ? cborHeader(0, value) : cborHeader(1, -1 - value);
  }
  if (typeof value === 'string') {
    const bytes = utf8Bytes(value);
    return concatBytes(cborHeader(3, bytes.length), bytes);
  }
  if (value instanceof Uint8Array) {
    return concatBytes(cborHeader(2, value.length), value);
  }
  const entries: Bytes[] = [cborHeader(5, value.size)];
  for (const [key, entryValue] of value) {
    entries.push(encodeCbor(key), encodeCbor(entryValue));
  }
  return concatBytes(...entries);
}

function rawEcdsaToDer(raw: Bytes): Bytes {
  const encodeInteger = (bytes: Bytes): Bytes => {
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0) start += 1;
    let value = bytes.slice(start);
    if ((value[0] & 0x80) !== 0) value = concatBytes(new Uint8Array([0]), value);
    return concatBytes(new Uint8Array([0x02, value.length]), value);
  };
  const r = encodeInteger(raw.slice(0, 32));
  const s = encodeInteger(raw.slice(32, 64));
  return concatBytes(new Uint8Array([0x30, r.length + s.length]), r, s);
}

async function sha256(bytes: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

describe('webauthn helpers', () => {
  const rpId = 'kitty.example.test';
  const origin = 'https://kitty.example.test';
  const challenge = bytesToBase64Url(new Uint8Array(32).fill(7));
  const credentialId = new Uint8Array(16).fill(3);

  async function registrationFixture(): Promise<{
    keyPair: CryptoKeyPair;
    credential: PublicKeyCredential;
    stored: Awaited<ReturnType<typeof parseRegistrationCredential>>;
  }> {
    const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    const coseKey = new Map<TestCbor, TestCbor>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, base64UrlToBytes(jwk.x ?? '')],
      [-3, base64UrlToBytes(jwk.y ?? '')],
    ]);
    const authData = concatBytes(
      await sha256(utf8Bytes(rpId)),
      new Uint8Array([0x45]),
      new Uint8Array([0, 0, 0, 0]),
      new Uint8Array(16),
      new Uint8Array([0, credentialId.length]),
      credentialId,
      encodeCbor(coseKey),
    );
    const attestationObject = encodeCbor(
      new Map<TestCbor, TestCbor>([
        ['fmt', 'none'],
        ['attStmt', new Map<TestCbor, TestCbor>()],
        ['authData', authData],
      ]),
    );
    const clientDataJSON = utf8Bytes(
      JSON.stringify({
        type: 'webauthn.create',
        challenge,
        origin,
        crossOrigin: false,
      }),
    );
    const credential = {
      type: 'public-key',
      rawId: credentialId.slice().buffer,
      response: {
        attestationObject: attestationObject.slice().buffer,
        clientDataJSON: clientDataJSON.slice().buffer,
        getTransports: () => ['internal'],
      },
    } as unknown as PublicKeyCredential;
    const stored = await parseRegistrationCredential(credential, {
      challenge,
      origin,
      rpId,
      credentialId,
    });
    return { keyPair, credential, stored };
  }

  async function assertionFixture(
    keyPair: CryptoKeyPair,
    options: { signCount?: number; flags?: number; assertionChallenge?: string; origin?: string } = {},
  ): Promise<PublicKeyCredential> {
    const authData = concatBytes(
      await sha256(utf8Bytes(rpId)),
      new Uint8Array([options.flags ?? 0x05]),
      new Uint8Array([
        ((options.signCount ?? 1) >>> 24) & 0xff,
        ((options.signCount ?? 1) >>> 16) & 0xff,
        ((options.signCount ?? 1) >>> 8) & 0xff,
        (options.signCount ?? 1) & 0xff,
      ]),
    );
    const clientDataJSON = utf8Bytes(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: options.assertionChallenge ?? challenge,
        origin: options.origin ?? origin,
        crossOrigin: false,
      }),
    );
    const signedData = concatBytes(authData, await sha256(clientDataJSON));
    const rawSignature = new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, signedData),
    );
    return {
      type: 'public-key',
      rawId: credentialId.slice().buffer,
      response: {
        authenticatorData: authData.slice().buffer,
        clientDataJSON: clientDataJSON.slice().buffer,
        signature: rawEcdsaToDer(rawSignature).slice().buffer,
      },
    } as unknown as PublicKeyCredential;
  }

  it('decodes CBOR maps and byte strings', () => {
    const encoded = encodeCbor(
      new Map<TestCbor, TestCbor>([
        ['fmt', 'none'],
        ['value', new Uint8Array([1, 2, 3])],
        [1, -7],
      ]),
    );
    const decoded = decodeCbor(encoded);
    expect(decoded).toBeInstanceOf(Map);
    const map = decoded as Map<TestCbor, TestCbor>;
    expect(map.get('fmt')).toBe('none');
    expect(Array.from(map.get('value') as Uint8Array)).toEqual([1, 2, 3]);
    expect(map.get(1)).toBe(-7);
  });

  it('parses a platform registration response and verifies its assertion', async () => {
    const { keyPair, stored } = await registrationFixture();
    expect(stored.credentialId).toBe(bytesToBase64Url(credentialId));
    expect(stored.algorithm).toBe(-7);
    expect(stored.publicKey.kty).toBe('EC');

    const assertion = await assertionFixture(keyPair);
    const result = await verifyAssertion(stored, assertion, { challenge, origin, rpId });
    expect(result).toEqual({ valid: true, signCount: 1 });
  });

  it('rejects tampered, wrong-challenge, wrong-origin, unverified, and rolled-back assertions', async () => {
    const { keyPair, stored } = await registrationFixture();

    await expect(
      verifyAssertion(stored, await assertionFixture(keyPair, { assertionChallenge: 'wrong' }), {
        challenge,
        origin,
        rpId,
      }),
    ).resolves.toMatchObject({ valid: false, reason: 'challenge-mismatch' });

    await expect(
      verifyAssertion(stored, await assertionFixture(keyPair, { origin: 'https://evil.example' }), {
        challenge,
        origin,
        rpId,
      }),
    ).resolves.toMatchObject({ valid: false, reason: 'origin-mismatch' });

    await expect(
      verifyAssertion(stored, await assertionFixture(keyPair, { flags: 0x01 }), {
        challenge,
        origin,
        rpId,
      }),
    ).resolves.toMatchObject({ valid: false, reason: 'user-not-verified' });

    await expect(
      verifyAssertion({ ...stored, signCount: 5 }, await assertionFixture(keyPair, { signCount: 2 }), {
        challenge,
        origin,
        rpId,
      }),
    ).resolves.toMatchObject({ valid: false, reason: 'sign-count-rollback' });

    const assertion = await assertionFixture(keyPair);
    const assertionResponse = assertion.response as AuthenticatorAssertionResponse;
    const tamperedResponse = new Uint8Array(assertionResponse.signature);
    tamperedResponse[5] ^= 0xff;
    const tampered = {
      ...assertion,
      response: { ...assertionResponse, signature: tamperedResponse.buffer },
    } as unknown as PublicKeyCredential;
    await expect(verifyAssertion(stored, tampered, { challenge, origin, rpId })).resolves.toMatchObject({
      valid: false,
      reason: 'invalid-signature',
    });
  });

  it('builds assertion request options with the stored credential id', () => {
    const challengeBytes = new Uint8Array([1, 2, 3]);
    const options = buildAssertionRequestOptions({
      challenge: challengeBytes,
      rpId,
      credentialId: bytesToBase64Url(credentialId),
      transports: ['internal'],
    });
    expect(options.rpId).toBe(rpId);
    expect(options.userVerification).toBe('required');
    const allowedId = options.allowCredentials?.[0]?.id;
    let allowedBytes: Uint8Array;
    if (allowedId instanceof ArrayBuffer) {
      allowedBytes = new Uint8Array(allowedId);
    } else if (allowedId) {
      allowedBytes = new Uint8Array(allowedId.buffer as ArrayBuffer, allowedId.byteOffset, allowedId.byteLength);
    } else {
      allowedBytes = new Uint8Array();
    }
    expect(Array.from(allowedBytes)).toEqual(Array.from(credentialId));
    expect(options.allowCredentials?.[0]?.transports).toEqual(['internal']);
  });
});
