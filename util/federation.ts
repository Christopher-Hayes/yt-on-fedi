import {
  Accept,
  Application,
  Create,
  Endpoints,
  Follow,
  Note,
  Person,
  Undo,
  Video as FedifyVideo,
  createFederation,
  exportJwk,
  generateCryptoKeyPair,
  importJwk,
  MemoryKvStore,
} from "@fedify/fedify";
import type { Context } from "@fedify/fedify";
import { Temporal } from "@js-temporal/polyfill";
import {
  userQueries,
  postQueries,
  followerQueries,
  type User,
  type Post,
  type Video as DbVideo,
} from "./databaseD1";

const SERVER_DOMAIN = process.env.SERVER_DOMAIN;
// The instance actor is required for object lookups for some Mastodon servers
// More info: https://seb.jambor.dev/posts/understanding-activitypub-part-4-threads/#the-instance-actor
export const INSTANCE_ACTOR = SERVER_DOMAIN ?? "username";
const ORIGIN = `https://${SERVER_DOMAIN}/`;

// Temp KV store for development
const kv = new MemoryKvStore();

export const federation = createFederation<void>({
  // For production, a more persistent KV store should be used
  kv,
  signatureTimeWindow: { minutes: 5 },
});

export const context = federation.createContext(new URL(ORIGIN));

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
    const user = await userQueries.get.get() as User | undefined;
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

// Outbox dispatcher to serve published posts
federation.setOutboxDispatcher(
  "/users/{identifier}/outbox",
  async (ctx, identifier) => {
    const user = await userQueries.get.get() as User | undefined;
    if (!user || user.username !== identifier) {
      return null;
    }

    // Get all published posts
    const publishedPosts = await postQueries.getPublished.all() as Array<
      Post & DbVideo
    >;

    const items = publishedPosts.map((post) => {
      // Convert published_at string to Temporal.Instant
      // @ts-ignore - Temporal polyfill version mismatch between dependencies
      const publishedInstant: Temporal.Instant | null = post.published_at
        ? Temporal.Instant.from(new Date(post.published_at).toISOString())
        : null;

      // Prepare attachments array
      const attachments: FedifyVideo[] = [];

      // Prefer Cloudflare Stream HLS URL, fallback to local file path for legacy videos
      const videoUrl = post.cloudflare_playback_hls || post.file_path;
      const videoType = post.cloudflare_playback_hls
        ? "application/x-mpegurl"
        : "video/mp4";

      if (videoUrl) {
        // If it's a Cloudflare URL, use it directly. Otherwise, construct local URL
        const finalUrl = post.cloudflare_playback_hls
          ? videoUrl
          : `https://${SERVER_DOMAIN}/api/video/${post.video_id}`;

        attachments.push(
          new FedifyVideo({
            url: new URL(finalUrl),
            mediaType: videoType,
            name: post.title,
          }),
        );
      }

      // Create the Note object for the post
      const note = new Note({
        id: new URL(post.ap_id),
        url: new URL(post.ap_url),
        content: post.content,
        // @ts-ignore - Temporal polyfill version mismatch
        published: publishedInstant,
        attachments: attachments.length > 0 ? attachments : undefined,
        to: new URL("https://www.w3.org/ns/activitystreams#Public"),
        cc: ctx.getFollowersUri(identifier),
      });

      // Wrap in Create activity
      return new Create({
        id: new URL(`${post.ap_id}/activity`),
        actor: ctx.getActorUri(identifier),
        object: note,
        // @ts-ignore - Temporal polyfill version mismatch
        published: publishedInstant,
        to: new URL("https://www.w3.org/ns/activitystreams#Public"),
        cc: ctx.getFollowersUri(identifier),
      });
    });

    return { items };
  },
);

// Inbox handler to process incoming activities
federation
  .setInboxListeners("/users/{identifier}/inbox", "/inbox")
  .on(Follow, async (ctx, follow) => {
    // Only handle follows for our actual user, not the instance actor
    const user = await userQueries.get.get() as User | undefined;
    if (!user) {
      console.error("No user found in database");
      return;
    }

    const followerActorId = follow.actorId;
    if (!followerActorId) {
      console.error("Follow activity missing actor ID");
      return;
    }

    // Get the follower's actor information
    const followerActor = await follow.getActor();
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
  .on(Undo, async (ctx, undo) => {
    // Handle Undo Follow (unfollow)
    const user = await userQueries.get.get() as User | undefined;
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
  });
