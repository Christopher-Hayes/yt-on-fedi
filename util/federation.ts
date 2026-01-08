import {
  Accept,
  Activity,
  Application,
  Create,
  Document,
  Endpoints,
  Follow,
  Note,
  Person,
  Undo,
  createFederation,
  exportJwk,
  generateCryptoKeyPair,
  importJwk,
  MemoryKvStore,
  Collection,
  signRequest,
  PUBLIC_COLLECTION,
} from "@fedify/fedify";
import type { Context } from "@fedify/fedify";
import { Temporal } from "@js-temporal/polyfill";
import {
  userQueries,
  postQueries,
  followerQueries,
  replyQueries,
  quoteAuthQueries,
  type User,
  type Post,
  type Video as DbVideo,
  type Follower,
  type Reply,
} from "./databaseD1";
import { extractCustomEmojis } from "./emoji";
import { sanitizeHtml } from "./sanitize";

// Mastodon prepends "RE:" when rendering quotes; strip that prefix so comments look clean
function stripQuotePrefix(html: string): string {
  return html.replace(/^[\s\n]*<p>\s*RE:\s*.*?<\/p>\s*/i, "");
}

// Fediverse replies often start with an automatic mention to the post author (e.g. @videos).
// Strip that leading self-mention so the rendered comment focuses on the actual message.
function stripLeadingSelfMention(html: string, username?: string): string {
  if (!username) return html;

  const pattern = new RegExp(
    // Allow optional whitespace/newlines, then the opening <p>, then a single mention link
    String.raw`^[\s\n]*<p>\s*(?:<span[^>]*class="h-card"[^>]*>\s*)?<a[^>]*class="u-url mention"[^>]*>@\s*<span>${username}<\/span><\/a>\s*(?:<\/span>)?\s*`,
    "i",
  );

  return html.replace(pattern, "<p>");
}

const SERVER_DOMAIN = process.env.NEXT_PUBLIC_SERVER_DOMAIN;
// The instance actor is required for object lookups for some Mastodon servers
// More info: https://seb.jambor.dev/posts/understanding-activitypub-part-4-threads/#the-instance-actor
export const INSTANCE_ACTOR = SERVER_DOMAIN ?? "username";
const ORIGIN = `https://${SERVER_DOMAIN}/`;

// Temp KV store for development
const kv = new MemoryKvStore();

// Use globalThis to prevent duplicate initialization across module reloads in Next.js
const globalForFederation = globalThis as unknown as {
  federation?: ReturnType<typeof createFederation<void>>;
  federationInitialized?: boolean;
};

export const federation =
  globalForFederation.federation ??
  createFederation<void>({
    // For production, a more persistent KV store should be used
    kv,
    signatureTimeWindow: { minutes: 5 },
  });

// Always cache the federation instance to prevent re-initialization
globalForFederation.federation = federation;

export const context = federation.createContext(new URL(ORIGIN));

// Only initialize federation setup once
if (!globalForFederation.federationInitialized) {
  globalForFederation.federationInitialized = true;

  // Set up NodeInfo (required for proper federation and WebFinger)
  federation.setNodeInfoDispatcher("/nodeinfo/2.1", async () => {
    return {
      software: {
        name: "yt-on-fedi",
        version: { major: 1, minor: 0, patch: 0 },
      },
      protocols: ["activitypub"],
      usage: {
        users: { total: 1 }, // Single-user server
        localPosts: 0,
        localComments: 0,
      },
    };
  });

  // Allow the remote server to fetch this server's instance actor
  federation
    .setActorDispatcher("/users/{identifier}", async (context, identifier) => {
      // Check if it's the instance actor
      if (identifier === INSTANCE_ACTOR) {
        const keyPairs = await context.getActorKeyPairs(identifier);
        const publicKey = keyPairs[0]?.cryptographicKey ?? undefined;

        return new Application({
          id: context.getActorUri(identifier),
          name: "Instance Actor",
          summary: "This is the server's instance actor.",
          preferredUsername: identifier,
          url: new URL("/", context.url),
          inbox: context.getInboxUri(identifier),
          endpoints: new Endpoints({
            sharedInbox: context.getInboxUri(),
          }),
          publicKey,
          assertionMethods: keyPairs.map((keyPair) => keyPair.multikey),
        });
      }

      // Handle the actual user actor
      const user = (await userQueries.get.get()) as User | undefined;
      if (!user || user.username !== identifier) {
        return null;
      }

      const keyPairs = await context.getActorKeyPairs(identifier);
      const publicKey = keyPairs[0]?.cryptographicKey ?? undefined;

      return new Person({
        id: context.getActorUri(identifier),
        name: user.display_name,
        preferredUsername: user.username,
        summary: user.bio ?? undefined,
        url: new URL(`/@${user.username}`, context.url),
        inbox: context.getInboxUri(identifier),
        outbox: context.getOutboxUri(identifier),
        followers: context.getFollowersUri(identifier),
        endpoints: new Endpoints({
          sharedInbox: context.getInboxUri(),
        }),
        // Add icon (avatar) if available - pass URL directly for better compatibility
        icon: user.avatar_url ? new URL(user.avatar_url) : undefined,
        publicKey,
        assertionMethods: keyPairs.map((keyPair) => keyPair.multikey),
      });
    })
    // Set the key pairs dispatcher to generate and store the key pair for actors
    .setKeyPairsDispatcher(async (context, identifier) => {
      const entry = await kv.get<{
        privateKey: JsonWebKey;
        publicKey: JsonWebKey;
      }>([identifier]);

      if (entry == null || entry.privateKey == null) {
        // Generate a new key pair at the first time:
        const { privateKey, publicKey } =
          await generateCryptoKeyPair("RSASSA-PKCS1-v1_5");
        // Store the generated key pair to the KV database in JWK format:
        await kv.set([identifier], {
          privateKey: await exportJwk(privateKey),
          publicKey: await exportJwk(publicKey),
        });

        return [{ privateKey, publicKey }];
      }
      // Load the key pair from the KV database:
      const privateKey = await importJwk(entry.privateKey, "private");
      const publicKey = await importJwk(entry.publicKey, "public");

      return [{ privateKey, publicKey }];
    });

  // Helper function to build a Note object for a post
  async function buildNoteForPost(
    ctx: Context<void>,
    post: Post & DbVideo,
    user: User,
  ): Promise<Note> {
    // Convert published_at string to Temporal.Instant
    // Use current time if published_at is not set
    const publishedInstant = post.published_at
      ? Temporal.Instant.from(new Date(post.published_at).toISOString())
      : Temporal.Now.instant();

    // Prepare attachments array
    const attachments: Document[] = [];

    // Use 720p embed MP4 URL for Mastodon compatibility (if available)
    // Mastodon can only play MP4 videos, not HLS streams
    // The embed video is compressed and optimized for Mastodon (under 100 MB)
    let hasVideoAttachment = false;

    if (post.mp4_url_embed) {
      // 720p embed MP4 download exists, attach it
      attachments.push(
        new Document({
          url: new URL(post.mp4_url_embed),
          mediaType: "video/mp4",
          name: post.title,
        }),
      );
      hasVideoAttachment = true;
    }

    // Add link to web player at the end of the content
    const webPlayerUrl = `https://${SERVER_DOMAIN}/watch/${post.video_id}`;

    // Use custom content if provided, otherwise use the video title
    const mainContent = post.content || post.title;
    let contentWithLink = `<p>${mainContent}</p>`;

    // If no video attachment, add a note about it
    if (!hasVideoAttachment) {
      contentWithLink += "<p>Video too large to attach to toot.</p>";
    }

    // Add links based on source type
    if (post.source_type === "youtube" && post.youtube_url) {
      contentWithLink += `<p><a href="${webPlayerUrl}" target="_blank" rel="nofollow noopener">Private web player</a> - <a href="${post.youtube_url}" target="_blank" rel="nofollow noopener">YouTube link</a></p>`;
    } else if (post.source_type === "url" && post.source_url) {
      contentWithLink += `<p><a href="${webPlayerUrl}" target="_blank" rel="nofollow noopener">Private web player</a> - <a href="${post.source_url}" target="_blank" rel="nofollow noopener">Source video</a></p>`;
    } else {
      contentWithLink += `<p><a href="${webPlayerUrl}" target="_blank" rel="nofollow noopener">Private web player</a></p>`;
    }

    // Add hashtags at the end (first 3 tags from YouTube)
    if (post.tags) {
      try {
        const tagsArray = JSON.parse(post.tags) as string[];
        const hashtagsToAdd = tagsArray.slice(0, 3);
        if (hashtagsToAdd.length > 0) {
          const hashtags = hashtagsToAdd
            .map((tag) => {
              // Convert to hashtag format: remove spaces, special chars, capitalize words
              const cleanTag = tag
                .replace(/[^\w\s]/g, "")
                .split(/\s+/)
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                .join("");
              return `#${cleanTag}`;
            })
            .join(" ");
          contentWithLink += `<p>${hashtags}</p>`;
        }
      } catch (error) {
        console.error("Error parsing tags for post:", error);
      }
    }

    // Create the Note object for the post
    return new Note({
      id: new URL(post.ap_id),
      url: new URL(post.ap_url),
      attribution: ctx.getActorUri(user.username),
      content: contentWithLink,
      published: publishedInstant,
      attachments: attachments.length > 0 ? attachments : undefined,
      to: PUBLIC_COLLECTION,
      // Add the actor to cc so replies are delivered to our inbox
      cc: ctx.getActorUri(user.username),
      // Add replies collection so other servers know where to send replies
      replies: new Collection({
        id: new URL(`${post.ap_id}/replies`),
        totalItems: 0, // We'll update this when we have actual replies
      }),
    });
  }

  // Object dispatcher to serve posts at /video/{id}
  // This makes videos discoverable when users paste the video URL into Mastodon
  federation.setObjectDispatcher(Note, "/video/{id}", async (ctx, values) => {
    const videoId = Number(values.id);
    if (Number.isNaN(videoId)) {
      return null;
    }

    // Get post by video_id
    const post = (await postQueries.getByVideoId.get(videoId)) as
      | (Post & DbVideo)
      | undefined;
    if (!post || !post.is_published) {
      return null;
    }

    const user = (await userQueries.get.get()) as User | undefined;
    if (!user) {
      return null;
    }

    return buildNoteForPost(ctx, post, user);
  });

  // Object dispatcher to serve QuoteAuthorization stamps at /users/{identifier}/stamps/{stampId}
  // This allows third-party servers to verify quote approvals (FEP-044f)
  // We use Activity type as a generic container since Fedify doesn't have QuoteAuthorization yet
  federation.setObjectDispatcher(
    Activity,
    "/users/{identifier}/stamps/{stampId}",
    async (ctx, values) => {
      const user = (await userQueries.get.get()) as User | undefined;
      if (!user || user.username !== values.identifier) {
        return null;
      }

      // Construct the full stamp ID from the path
      const stampId = `https://${SERVER_DOMAIN}/users/${values.identifier}/stamps/${values.stampId}`;

      // Look up the authorization in the database
      const auth = (await quoteAuthQueries.getByStampId.get(stampId)) as
        | import("./databaseD1").QuoteAuthorization
        | undefined;

      if (!auth) {
        return null;
      }

      // Return a generic Activity that will be serialized as QuoteAuthorization
      // We'll need to intercept the JSON-LD output to add the proper type and properties
      const activity = new Activity({
        id: new URL(stampId),
        actor: ctx.getActorUri(user.username),
      });

      return activity;
    },
  );

  // Outbox dispatcher to serve published posts
  federation.setOutboxDispatcher(
    "/users/{identifier}/outbox",
    async (ctx, identifier) => {
      const user = (await userQueries.get.get()) as User | undefined;
      if (!user || user.username !== identifier) {
        return null;
      }

      // Get all published posts
      const publishedPosts = (await postQueries.getPublished.all()) as Array<
        Post & DbVideo
      >;

      // Build items using async map
      const items = await Promise.all(
        publishedPosts.map(async (post) => {
          // Use the helper function to build the note
          const note = await buildNoteForPost(ctx, post, user);

          // Convert published_at string to Temporal.Instant
          const publishedInstant = post.published_at
            ? Temporal.Instant.from(new Date(post.published_at).toISOString())
            : Temporal.Now.instant();

          // Wrap in Create activity
          return new Create({
            id: new URL(`${post.ap_id}/activity`),
            actor: ctx.getActorUri(identifier),
            object: note,
            published: publishedInstant,
            to: PUBLIC_COLLECTION,
          });
        }),
      );

      return { items };
    },
  );

  // Followers collection dispatcher (empty collection since we don't support follows)
  federation.setFollowersDispatcher(
    "/users/{identifier}/followers",
    async (_ctx, identifier) => {
      const user = (await userQueries.get.get()) as User | undefined;
      if (!user || user.username !== identifier) {
        return null;
      }

      // Return empty collection - we don't support followers
      return {
        items: [],
      };
    },
  );

  // Inbox handler to process incoming activities
  console.log(
    "🔧 [FEDERATION] Setting up inbox listeners at /users/{identifier}/inbox and /inbox",
  );
  federation
    .setInboxListeners("/users/{identifier}/inbox", "/inbox")
    // Explicitly set idempotency to "per-inbox" to prepare for Fedify 2.0
    // This ensures activities are processed once per inbox, not globally
    .withIdempotency("per-inbox")
    .on(Follow, async (ctx, follow) => {
      // Only handle follows for our actual user, not the instance actor
      const user = (await userQueries.get.get()) as User | undefined;
      if (!user) {
        console.error("No user found in database");
        return;
      }

      const followerActorId = follow.actorId;
      if (!followerActorId) {
        console.error("Follow activity missing actor ID");
        return;
      }

      // Get the follower's actor information using the full context
      const followerActor = await follow.getActor(ctx);
      if (!followerActor) {
        console.error("Could not retrieve follower actor");
        return;
      }

      // Get inbox URLs
      const inbox = followerActor.inboxId;
      const sharedInbox = followerActor.endpoints?.sharedInbox;

      if (!inbox) {
        console.error("Follower actor missing inbox");
        return;
      }

      try {
        // Add to followers table
        await followerQueries.add.run(
          followerActorId.href,
          inbox.href,
          sharedInbox?.href ?? null,
        );
        console.log(`New follower: ${followerActorId.href}`);

        // Send Accept activity back
        const accept = new Accept({
          actor: follow.objectId,
          object: follow,
        });

        await ctx.sendActivity(
          { identifier: user.username },
          followerActor,
          accept,
        );
        console.log(`Sent Accept to ${followerActorId.href}`);
      } catch (error) {
        console.error("Error handling Follow activity:", error);
      }
    })
    .on(Create, async (ctx, create) => {
      // Handle Create activities (replies/comments)
      try {
        console.log("📥 [INBOX] Received Create activity");
        console.log(
          "📥 [INBOX] Create activity ID:",
          create.id?.href || "no ID",
        );
        console.log(
          "📥 [INBOX] Create actor:",
          create.actorId?.href || "no actor",
        );

        // Pass the entire context to get the object (not just documentLoader)
        const object = await create.getObject(ctx);

        console.log(
          "📥 [INBOX] Object type:",
          object?.constructor?.name || "unknown",
        );

        // Check if it's a Note (typical for replies)
        if (!(object instanceof Note)) {
          console.log(
            "📥 [INBOX] Create activity object is not a Note, skipping",
          );
          return;
        }

        const note = object;
        console.log("📥 [INBOX] Note ID:", note.id?.href || "no ID");

        // Load our user to detect self-mentions (e.g. @videos)
        const user = (await userQueries.get.get()) as User | undefined;

        // Get inReplyTo - Fedify exposes this properly on Note objects
        const inReplyToId = note.replyTargetId;
        console.log(
          "📥 [INBOX] InReplyTo ID:",
          inReplyToId?.href || "none (not a reply)",
        );

        // Check for quote posts (FEP-044f with automaticApproval)
        // When automaticApproval is set to "Public", Mastodon sends a direct Create
        // with a Note containing quoteUri/quoteUrl instead of sending a QuoteRequest
        try {
          const noteData = (await note.toJsonLd()) as Record<string, unknown>;

          // Log the FULL Note data to understand what Mastodon is sending
          console.log("🔍 [DEBUG] Full Note JSON-LD from Mastodon:");
          console.log(JSON.stringify(noteData, null, 2));

          const quoteUri = ((
            noteData["https://www.w3.org/ns/activitystreams#quoteUri"] as
              | { "@id": string }[]
              | undefined
          )?.[0]?.["@id"] ||
            (
              noteData["https://www.w3.org/ns/activitystreams#quoteUrl"] as
                | { "@id": string }[]
                | undefined
            )?.[0]?.["@id"] ||
            (noteData.quoteUri as string | undefined) ||
            (noteData.quoteUrl as string | undefined)) as string | undefined;

          console.log("🔍 [DEBUG] Extracted quoteUri:", quoteUri);
          console.log(
            "🔍 [DEBUG] Note has quote property?",
            "quote" in noteData,
          );
          console.log(
            "🔍 [DEBUG] Note has quoteAuthorization property?",
            "quoteAuthorization" in noteData,
          );
          if (noteData.quoteAuthorization) {
            console.log(
              "🔍 [DEBUG] quoteAuthorization value:",
              noteData.quoteAuthorization,
            );
          }

          if (quoteUri) {
            console.log("📥 [INBOX] Note is a quote post:", quoteUri);
            // Check if this is quoting one of our posts
            const post = (await postQueries.getByApId.get(quoteUri)) as
              | Post
              | undefined;
            if (post) {
              console.log(`📥 [INBOX] Quote is of our post ID: ${post.id}`);
              console.log(
                "📥 [INBOX] Automatically approved due to automaticApproval: Public",
              );

              // Treat quotes as comments so they appear in the watch page
              try {
                const actor = await note.getAttribution(ctx);
                if (!actor || !(actor instanceof Person)) {
                  console.error(
                    "📥 [INBOX] Could not retrieve actor for quote",
                  );
                } else {
                  const actorId = actor.id?.href;
                  const actorUrlObj = actor.url;
                  const actorUrl =
                    actorUrlObj instanceof URL
                      ? actorUrlObj.href
                      : actorUrlObj?.toString() || actorId;
                  const actorUsername = (
                    actor.preferredUsername || "unknown"
                  ).toString();
                  const actorDisplayName =
                    actor.name?.toString() || actorUsername;

                  // Get avatar from icon property using the full context
                  const iconObj = await actor.getIcon(ctx);
                  let actorAvatarUrl: string | null = null;
                  if (iconObj) {
                    const iconUrl = iconObj.url;
                    if (iconUrl instanceof URL) {
                      actorAvatarUrl = iconUrl.href;
                    } else if (typeof iconUrl === "string") {
                      actorAvatarUrl = iconUrl;
                    }
                  }

                  const noteId = note.id?.href;
                  const rawContent = note.content?.toString() || "";
                  const noteTags = (note as { tag?: unknown[] }).tag;
                  const tags: unknown[] = Array.isArray(noteTags)
                    ? noteTags
                    : [];

                  console.log(
                    "📥 [INBOX] Quote - Extracting emojis from tags:",
                    tags.length,
                    "tags",
                  );
                  const emojis = await extractCustomEmojis(tags, ctx);
                  console.log("📥 [INBOX] Quote - Extracted emojis:", emojis);

                  const emojisJson =
                    emojis.length > 0 ? JSON.stringify(emojis) : null;
                  console.log(
                    "📥 [INBOX] Quote - emojisJson to store:",
                    emojisJson,
                  );

                  const content = await sanitizeHtml(
                    stripLeadingSelfMention(
                      stripQuotePrefix(rawContent),
                      user?.username,
                    ),
                  );
                  const published =
                    note.published?.toString() || new Date().toISOString();

                  if (actorId && noteId && actorUrl) {
                    console.log("📥 [INBOX] Storing quote as comment...");
                    const result = await replyQueries.create.run(
                      post.id,
                      noteId,
                      actorId,
                      actorUsername,
                      actorDisplayName,
                      actorAvatarUrl,
                      actorUrl,
                      content,
                      emojisJson,
                      published,
                    );

                    console.log(
                      `✅ [INBOX] Stored quote from ${actorUsername} to post ${post.id} (changes: ${result.changes})`,
                    );

                    // Revalidate the video page to show the new quote comment
                    const { revalidatePath } = await import("next/cache");
                    const videoId = (post as unknown as { video_id: number })
                      .video_id;
                    revalidatePath(`/watch/${videoId}`);
                    console.log(
                      `🔄 [INBOX] Revalidated /watch/${videoId} to show new quote comment`,
                    );
                  } else {
                    console.error("📥 [INBOX] Quote missing required fields", {
                      actorId,
                      noteId,
                      actorUrl,
                    });
                  }
                }
              } catch (storeQuoteError) {
                console.error(
                  "❌ [INBOX] Error storing quote as comment:",
                  storeQuoteError,
                );
              }

              // Even with automaticApproval, Mastodon needs a QuoteAuthorization stamp
              // to display the quote. We need to proactively send an Accept activity.
              try {
                const user = (await userQueries.get.get()) as User | undefined;
                if (!user) {
                  console.error("❌ [INBOX] No user found in database");
                  return;
                }

                // Get the actor who created the quote
                const actor = await create.getActor(ctx);
                if (!actor) {
                  console.error(
                    "❌ [INBOX] Could not retrieve actor for quote",
                  );
                  return;
                }

                // Generate a unique stamp ID
                const stampId = `https://${SERVER_DOMAIN}/users/${user.username}/stamps/${Date.now()}-${Math.random().toString(36).substring(7)}`;

                // Get the quote post URI (the Note ID)
                const quotePostUri = note.id?.href;
                if (!quotePostUri) {
                  console.error("❌ [INBOX] Quote Note missing ID");
                  return;
                }

                // Store the authorization in database
                const result = await quoteAuthQueries.create.run(
                  stampId,
                  quotePostUri,
                  quoteUri,
                );

                console.log(
                  `✅ [INBOX] Created QuoteAuthorization stamp: ${stampId} (changes: ${result.changes})`,
                );
                console.log(`🔍 [DEBUG] Stamp details:`);
                console.log(`  - stampId: ${stampId}`);
                console.log(`  - quotePostUri (their post): ${quotePostUri}`);
                console.log(`  - quoteUri (our post): ${quoteUri}`);

                // Verify the stamp was stored
                const storedStamp =
                  await quoteAuthQueries.getByStampId.get(stampId);
                console.log(
                  `🔍 [DEBUG] Stamp stored in DB:`,
                  JSON.stringify(storedStamp, null, 2),
                );

                // Check if we can find it by quoted object URI
                const stampsByQuoted =
                  await quoteAuthQueries.getByQuotedObjectUri.all(quoteUri);
                console.log(
                  `🔍 [DEBUG] Stamps found by quoted URI (${quoteUri}):`,
                  stampsByQuoted?.length || 0,
                );

                // Send an Accept activity with the QuoteAuthorization stamp URI to Mastodon's inbox
                // Per FEP-044f: The 'result' should be just the stamp URI string
                // Mastodon will add this to their quoting post's quoteAuthorization property
                console.log(
                  "📤 [INBOX] Sending Accept activity with stamp URI to actor's inbox",
                );

                // Get the actor's inbox URI
                // Try shared inbox first (for better delivery), fall back to personal inbox
                const actorInboxId =
                  actor.endpoints?.sharedInbox ?? actor.inboxId;
                if (!actorInboxId) {
                  console.error("❌ [INBOX] Actor has no inbox URI");
                  return;
                }

                console.log(`📤 [INBOX] Actor inbox: ${actorInboxId.href}`);

                try {
                  // Per Mastodon's implementation, the Accept's object should be a QuoteRequest
                  // (not the full Create activity) with simplified object and instrument fields
                  const quoteRequest = {
                    type: "QuoteRequest",
                    id: `${note.id?.href}/quote`, // Generate a QuoteRequest ID
                    actor: actor.id?.href,
                    object: quoteUri, // The quoted post URI (our post)
                    instrument: note.id?.href, // The quoting post URI (Mastodon's post)
                  };

                  // Construct the Accept activity manually to match Mastodon's expectations
                  const acceptJsonLd = {
                    "@context": [
                      "https://www.w3.org/ns/activitystreams",
                      {
                        QuoteRequest: "https://w3id.org/fep/044f#QuoteRequest",
                      },
                    ],
                    type: "Accept",
                    id: `${stampId}/accept`,
                    actor: ctx.getActorUri(user.username).href,
                    to: actor.id?.href,
                    object: quoteRequest, // QuoteRequest, not Create activity
                    result: stampId, // Just the stamp URI string
                  };

                  console.log(
                    "📤 [INBOX] Accept activity (QuoteRequest format):",
                    JSON.stringify(acceptJsonLd, null, 2),
                  );

                  // Sign and send the activity manually
                  const keyPairs = await ctx.getActorKeyPairs(user.username);
                  if (keyPairs.length === 0) {
                    console.error("❌ [INBOX] No key pairs found for actor");
                    return;
                  }

                  // Create a signed HTTP request
                  const body = JSON.stringify(acceptJsonLd);
                  const request = new Request(actorInboxId.href, {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/activity+json",
                      Accept: "application/activity+json",
                    },
                    body,
                  });

                  // Sign the request using the first key pair
                  const signedRequest = await signRequest(
                    request,
                    keyPairs[0].privateKey,
                    ctx.getActorUri(user.username),
                  );

                  console.log(
                    `📤 [INBOX] Sending signed Accept to ${actorInboxId.href}`,
                  );

                  // Send the request
                  const response = await fetch(signedRequest);

                  console.log(`📤 [INBOX] Response status: ${response.status}`);

                  if (response.ok) {
                    console.log(
                      "✅ [INBOX] Accept activity sent successfully - Mastodon should update their post with quoteAuthorization",
                    );
                  } else {
                    const errorText = await response.text();
                    console.error(
                      `❌ [INBOX] Failed to send Accept: ${response.status} ${response.statusText}`,
                    );
                    console.error(`❌ [INBOX] Error response: ${errorText}`);
                  }
                } catch (sendError) {
                  console.error(
                    "❌ [INBOX] Error sending Accept activity:",
                    sendError,
                  );
                }
              } catch (error) {
                console.error(
                  "❌ [INBOX] Error processing quote authorization:",
                  error,
                );
              }
            } else {
              console.log(
                `📥 [INBOX] Quote is not of our content: ${quoteUri}, skipping`,
              );
            }
            return;
          }
        } catch (error) {
          console.error("❌ [INBOX] Error checking for quote post:", error);
          // Continue to check if it's a reply instead
        }

        if (!inReplyToId) {
          console.log("📥 [INBOX] Note is not a reply or quote, skipping");
          return;
        }

        const inReplyToUrl = inReplyToId.href;
        console.log(`📥 [INBOX] Received reply to: ${inReplyToUrl}`);

        // Check if this is a reply to one of our posts
        const post = (await postQueries.getByApId.get(inReplyToUrl)) as
          | Post
          | undefined;
        if (!post) {
          console.log(
            `📥 [INBOX] Reply not for our post: ${inReplyToUrl} (not found in database)`,
          );
          return;
        }

        console.log(`📥 [INBOX] Reply is for our post ID: ${post.id}`);

        // Get actor information using the full context
        const actor = await note.getAttribution(ctx);
        if (!actor || !(actor instanceof Person)) {
          console.error("📥 [INBOX] Could not retrieve actor for reply");
          return;
        }

        const actorId = actor.id?.href;
        const actorUrlObj = actor.url;
        const actorUrl =
          actorUrlObj instanceof URL
            ? actorUrlObj.href
            : actorUrlObj?.toString() || actorId;
        const actorUsername = (actor.preferredUsername || "unknown").toString();
        const actorDisplayName = actor.name?.toString() || actorUsername;

        console.log(`📥 [INBOX] Actor: ${actorUsername} (${actorId})`);

        // Get avatar from icon property using the full context
        const iconObj = await actor.getIcon(ctx);
        let actorAvatarUrl: string | null = null;
        if (iconObj) {
          const iconUrl = iconObj.url;
          if (iconUrl instanceof URL) {
            actorAvatarUrl = iconUrl.href;
          } else if (typeof iconUrl === "string") {
            actorAvatarUrl = iconUrl;
          }
        }

        const noteId = note.id?.href;
        const rawContent = note.content?.toString() || "";
        // Sanitize HTML content from federated sources to prevent XSS
        const noteTags = (note as { tag?: unknown[] }).tag;
        const tags: unknown[] = Array.isArray(noteTags) ? noteTags : [];

        console.log(
          "📥 [INBOX] Extracting emojis from tags:",
          tags.length,
          "tags",
        );
        const emojis = await extractCustomEmojis(tags, ctx);
        console.log("📥 [INBOX] Extracted emojis:", emojis);

        const content = await sanitizeHtml(
          stripLeadingSelfMention(rawContent, user?.username),
        );
        const published =
          note.published?.toString() || new Date().toISOString();

        if (!actorId || !noteId || !actorUrl) {
          console.error("📥 [INBOX] Reply missing required fields:", {
            actorId,
            noteId,
            actorUrl,
          });
          return;
        }

        console.log("📥 [INBOX] Attempting to store reply in database...");
        const emojisJson = emojis.length > 0 ? JSON.stringify(emojis) : null;
        console.log("📥 [INBOX] emojisJson to store:", emojisJson);

        // Store the reply in the database
        const result = await replyQueries.create.run(
          post.id,
          noteId,
          actorId,
          actorUsername,
          actorDisplayName,
          actorAvatarUrl,
          actorUrl,
          content,
          emojisJson,
          published,
        );

        console.log(
          `✅ [INBOX] Stored reply from ${actorUsername} to post ${post.id} (changes: ${result.changes})`,
        );

        // Revalidate the video page to show the new comment
        // We need to import this at the top of the file
        const { revalidatePath } = await import("next/cache");
        const videoId = (post as unknown as { video_id: number }).video_id;
        revalidatePath(`/watch/${videoId}`);
        console.log(
          `🔄 [INBOX] Revalidated /watch/${videoId} to show new comment`,
        );
      } catch (error) {
        console.error("❌ [INBOX] Error handling Create activity:", error);
        if (error instanceof Error) {
          console.error("❌ [INBOX] Error message:", error.message);
          console.error("❌ [INBOX] Error stack:", error.stack);
        }
      }
    })
    .on(Undo, async (ctx, undo) => {
      // Handle Undo Follow (unfollow)
      const user = (await userQueries.get.get()) as User | undefined;
      if (!user) {
        console.error("No user found in database");
        return;
      }

      const undoObject = await undo.getObject();
      if (undoObject instanceof Follow) {
        const followerActorId = undoObject.actorId;
        if (!followerActorId) {
          console.error("Undo Follow activity missing actor ID");
          return;
        }

        try {
          await followerQueries.remove.run(followerActorId.href);
          console.log(`Unfollowed: ${followerActorId.href}`);
        } catch (error) {
          console.error("Error handling Undo Follow activity:", error);
        }
      }
    })
    .on(Activity, async (ctx, activity) => {
      // Handle QuoteRequest activities (FEP-044f)
      // Fedify doesn't have a QuoteRequest type yet, so we check the type manually
      const activityData = (await activity.toJsonLd({
        contextLoader: ctx.documentLoader,
      })) as Record<string, unknown>;

      if (
        activityData.type !== "QuoteRequest" &&
        activityData.type !== "https://w3id.org/fep/044f#QuoteRequest"
      ) {
        return; // Not a QuoteRequest, ignore
      }

      console.log("📥 [INBOX] Received QuoteRequest activity");
      console.log("📥 [INBOX] QuoteRequest ID:", activity.id?.href || "no ID");
      console.log(
        "📥 [INBOX] QuoteRequest actor:",
        activity.actorId?.href || "no actor",
      );

      try {
        const user = (await userQueries.get.get()) as User | undefined;
        if (!user) {
          console.error("No user found in database");
          return;
        }

        // Get the quoted object URI (the object property)
        const quotedObjectUri = activityData.object as string;
        if (typeof quotedObjectUri !== "string") {
          console.error("📥 [INBOX] QuoteRequest missing object URI");
          return;
        }

        // Get the quote post URI (the instrument property)
        const instrument = activityData.instrument;
        const quotePostUri =
          typeof instrument === "string"
            ? instrument
            : ((instrument as Record<string, unknown>)?.id as string);

        if (!quotePostUri) {
          console.error("📥 [INBOX] QuoteRequest missing instrument URI");
          return;
        }

        console.log(`📥 [INBOX] Quote post: ${quotePostUri}`);
        console.log(`📥 [INBOX] Quoted object: ${quotedObjectUri}`);

        // Verify this is one of our posts
        const post = (await postQueries.getByApId.get(quotedObjectUri)) as
          | Post
          | undefined;
        if (!post) {
          console.log(
            `📥 [INBOX] QuoteRequest not for our post: ${quotedObjectUri}`,
          );
          return;
        }

        console.log(`📥 [INBOX] QuoteRequest is for our post ID: ${post.id}`);

        // Get the requester's actor
        const actor = await activity.getActor(ctx);
        if (!actor) {
          console.error("📥 [INBOX] Could not retrieve actor for QuoteRequest");
          return;
        }

        // Generate a unique stamp ID
        const stampId = `https://${SERVER_DOMAIN}/users/${user.username}/stamps/${Date.now()}-${Math.random().toString(36).substring(7)}`;

        // Store the authorization in database
        const result = await quoteAuthQueries.create.run(
          stampId,
          quotePostUri,
          quotedObjectUri,
        );

        console.log(
          `✅ [INBOX] Created QuoteAuthorization: ${stampId} (changes: ${result.changes})`,
        );

        // Send Accept activity with the stamp as result
        const acceptId = `https://${SERVER_DOMAIN}/activities/accept-${Date.now()}`;

        // Get the actor's inbox
        const inbox = actor.inboxId;
        if (!inbox) {
          console.error("📥 [INBOX] Actor missing inbox");
          return;
        }

        console.log(
          `📤 [INBOX] Sending Accept with result: ${stampId} to ${inbox.href}`,
        );

        // Send Accept activity with the result property pointing to the QuoteAuthorization stamp
        // This is REQUIRED by FEP-044f spec
        const accept = new Accept({
          id: new URL(acceptId),
          actor: ctx.getActorUri(user.username),
          to: actor.id,
          object: activity,
          result: new URL(stampId), // FEP-044f: MUST include result pointing to QuoteAuthorization
        });

        await ctx.sendActivity({ identifier: user.username }, actor, accept, {
          immediate: true,
        });

        console.log(
          `✅ [INBOX] Sent Accept for QuoteRequest to ${actor.id?.href}`,
        );
        console.log(`✅ [INBOX] Stamp URI available at: ${stampId}`);
        console.log(
          `✅ [INBOX] Accept includes result property pointing to QuoteAuthorization (FEP-044f compliant)`,
        );
      } catch (error) {
        console.error(
          "❌ [INBOX] Error handling QuoteRequest activity:",
          error,
        );
        if (error instanceof Error) {
          console.error("❌ [INBOX] Error message:", error.message);
          console.error("❌ [INBOX] Error stack:", error.stack);
        }
      }
    });
}
