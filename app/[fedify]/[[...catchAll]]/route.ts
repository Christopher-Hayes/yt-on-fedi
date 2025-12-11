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

    // Intercept responses to add FEP-044f quote post support
    // 1. Add interaction policy to Note objects (tells Mastodon quotes are allowed)
    // 2. Transform Activity objects at /stamps/ paths into QuoteAuthorization objects
    // Only intercept specific paths to avoid ReadableStream locking issues
    const shouldIntercept =
      url.pathname.startsWith("/video/") || url.pathname.includes("/stamps/");

    if (
      shouldIntercept &&
      response.status === 200 &&
      response.headers
        .get("content-type")
        ?.includes("application/activity+json")
    ) {
      try {
        const jsonText = await response.text();
        const jsonLd = JSON.parse(jsonText) as Record<string, unknown>;

        let modified = false;

        // Handle Note objects for video posts - add interaction policy
        if (jsonLd.type === "Note" && url.pathname.startsWith("/video/")) {
          // Add FEP-044f and GoToSocial namespaces to context
          if (Array.isArray(jsonLd["@context"])) {
            jsonLd["@context"].push({
              quote: {
                "@id": "https://w3id.org/fep/044f#quote",
                "@type": "@id",
              },
              quoteAuthorization: {
                "@id": "https://w3id.org/fep/044f#quoteAuthorization",
                "@type": "@id",
              },
              gotosocial: "https://gotosocial.org/ns#",
            });
          }

          // Add interaction policy allowing anyone to quote
          // Mastodon looks for the plain 'interactionPolicy' property
          jsonLd.interactionPolicy = {
            canQuote: {
              automaticApproval: [
                "https://www.w3.org/ns/activitystreams#Public",
              ],
            },
          };

          // Check if there's a QuoteAuthorization stamp for this post
          // This allows Mastodon to discover the stamp when they refetch the quoted post
          try {
            const postId = jsonLd.id as string;
            const { quoteAuthQueries } = await import("@/util/databaseD1");

            // Get all stamps where this post is the quoted object
            const stamps = (await quoteAuthQueries.getByQuotedObjectUri.all(
              postId,
            )) as unknown[];

            // If there are stamps, include the first one
            // Note: In reality, each quote post should have its own stamp,
            // but Mastodon might refetch without context of which quote
            if (stamps && stamps.length > 0) {
              const stamp =
                stamps[0] as import("@/util/databaseD1").QuoteAuthorization;
              jsonLd.quoteAuthorization = stamp.stamp_id;
              console.log(
                `🔍 [ROUTE] Added quoteAuthorization to ${postId}: ${stamp.stamp_id}`,
              );
            }
          } catch (error) {
            console.error("Error fetching quote authorizations:", error);
            // Non-fatal, continue without quoteAuthorization
          }

          modified = true;
        }

        // Handle QuoteAuthorization stamps at /users/{identifier}/stamps/{stampId}
        if (jsonLd.type === "Activity" && url.pathname.includes("/stamps/")) {
          // Transform the generic Activity into a QuoteAuthorization object
          // Fetch the authorization data from database
          const stampId = jsonLd.id as string;

          // Dynamically import to avoid circular dependencies
          const { quoteAuthQueries } = await import("@/util/databaseD1");
          const auth = (await quoteAuthQueries.getByStampId.get(stampId)) as
            | import("@/util/databaseD1").QuoteAuthorization
            | undefined;

          if (auth) {
            // Replace the Activity with a QuoteAuthorization object
            jsonLd["@context"] = [
              "https://www.w3.org/ns/activitystreams",
              {
                QuoteAuthorization:
                  "https://w3id.org/fep/044f#QuoteAuthorization",
                gts: "https://gotosocial.org/ns#",
                interactingObject: {
                  "@id": "gts:interactingObject",
                  "@type": "@id",
                },
                interactionTarget: {
                  "@id": "gts:interactionTarget",
                  "@type": "@id",
                },
              },
            ];
            jsonLd.type = "QuoteAuthorization";
            // Use attributedTo instead of actor per FEP-044f spec
            jsonLd.attributedTo = jsonLd.actor;
            delete jsonLd.actor;
            jsonLd.interactingObject = auth.quote_post_uri;
            jsonLd.interactionTarget = auth.quoted_object_uri;
            modified = true;
          }
        }

        if (modified) {
          return new Response(JSON.stringify(jsonLd), {
            status: response.status,
            headers: response.headers,
          });
        }
      } catch (error) {
        console.error("Error intercepting federation response:", error);
        // Fall through to return original response
      }
    }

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
