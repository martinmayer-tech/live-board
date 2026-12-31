import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

export const ISSUER = "https://issuer.test/realms/live-board";
export const AUDIENCE = "proximity-chat";

export interface TokenOptions {
  audience?: string | string[];
  /** A `jose` span such as `5m`. */
  expires?: string;
  name?: string;
}

/** A local key server that stands in for Keycloak and signs tokens for tests. */
export interface Issuer {
  settings: { issuer: string; audience: string; jwksUrl: string };
  /** Signs a token for a client id. The name defaults to the subject. */
  token(azp: string, subject: string, options?: TokenOptions): Promise<string>;
  close(): Promise<void>;
}

export async function startIssuer(): Promise<Issuer> {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "RS256", use: "sig" };
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    settings: { issuer: ISSUER, audience: AUDIENCE, jwksUrl: `http://127.0.0.1:${port}/certs` },
    token: (azp, subject, { audience = AUDIENCE, expires = "5m", name = subject } = {}) =>
      new SignJWT({ azp, name })
        .setProtectedHeader({ alg: "RS256", kid: "test-key" })
        .setIssuedAt()
        .setSubject(subject)
        .setIssuer(ISSUER)
        .setAudience(audience)
        .setExpirationTime(expires)
        .sign(privateKey),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
