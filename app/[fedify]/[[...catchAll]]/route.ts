import { Federation } from "@fedify/fedify";
import { federation } from "@/util/federation";
import { getXForwardedRequest } from "x-forwarded-fetch";
import { webcrypto } from "node:crypto";

// Polyfill Web Crypto API for Node.js
if (!globalThis.crypto) {
  // @ts-expect-error - Node.js webcrypto to global
  globalThis.crypto = webcrypto;
}
if (!globalThis.CryptoKey) {
  // @ts-expect-error - Node.js CryptoKey to global
  globalThis.CryptoKey = webcrypto.CryptoKey;
}

// Polyfill ArrayBuffer.prototype.transfer for Node.js < 20
if (!ArrayBuffer.prototype.transfer) {
  // biome-ignore lint/suspicious/noExplicitAny: Polyfill for older Node versions
  (ArrayBuffer.prototype as any).transfer = function (newByteLength?: number) {
    const newLength = newByteLength ?? this.byteLength;
    const newBuffer = new ArrayBuffer(newLength);
    const copyLength = Math.min(this.byteLength, newLength);
    const sourceView = new Uint8Array(this);
    const targetView = new Uint8Array(newBuffer);
    targetView.set(sourceView.subarray(0, copyLength));
    return newBuffer;
  };
}

function integrateFederation<TContextData>(
  federation: Federation<TContextData>,
  contextDataFactory: (
    request: Request,
  ) => TContextData | Promise<TContextData>,
) {
  return async (request: Request) => {
    const forwardedRequest = await getXForwardedRequest(request);
    const contextData = await contextDataFactory(forwardedRequest);

    // Log all ActivityPub requests
    const url = new URL(forwardedRequest.url);
    const accept = forwardedRequest.headers.get("accept") || "";
    const isActivityPub =
      accept.includes("application/activity+json") ||
      accept.includes("application/ld+json");

    console.log(
      `🌐 [FEDERATION ROUTE] ${forwardedRequest.method} ${url.pathname}`,
    );

    if (isActivityPub || url.pathname.includes("/inbox")) {
      console.log(`🌐 [FEDERATION] ${forwardedRequest.method} ${url.pathname}`);
      console.log(`🌐 [FEDERATION] Accept: ${accept}`);
      console.log(
        `🌐 [FEDERATION] User-Agent: ${forwardedRequest.headers.get("user-agent") || "none"}`,
      );
    }

    const response = await federation.fetch(forwardedRequest, {
      contextData,
      onNotFound: () => {
        console.log(`❌ [FEDERATION] Not found: ${url.pathname}`);
        return new Response("Not found", { status: 404 }); // unused
      },
      onNotAcceptable: () => {
        console.log(`❌ [FEDERATION] Not acceptable: ${url.pathname}`);
        return new Response("Not acceptable", {
          status: 406,
          headers: {
            "Content-Type": "text/plain",
            Vary: "Accept",
          },
        });
      },
    });

    console.log(`🌐 [FEDERATION ROUTE] Response status: ${response.status}`);
    return response;
  };
}

const requestHandler = integrateFederation(federation, () => {});

export {
  requestHandler as DELETE,
  requestHandler as GET,
  requestHandler as PATCH,
  requestHandler as POST,
  requestHandler as PUT,
};
