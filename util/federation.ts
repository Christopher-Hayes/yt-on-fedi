import {
  Accept,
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
} from "@fedify/fedify";
import type { Context } from "@fedify/fedify";
import { Temporal } from "@js-temporal/polyfill";
import {
  userQueries,
  postQueries,
  followerQueries,
  replyQueries,
  type User,
  type Post,
  type Video as DbVideo,
} from "./databaseD1";
import { sanitizeHtml } from "./sanitize";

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

    // Use MP4 URL for Mastodon compatibility
    // Mastodon can only play MP4 videos, not HLS streams
    // Fallback to local file path for legacy videos
    const videoUrl = post.mp4_url || post.file_path;

    if (videoUrl) {
      // If it's a Cloudflare MP4 URL, use it directly. Otherwise, construct local URL
      const finalUrl = post.mp4_url
        ? videoUrl
        : `https://${SERVER_DOMAIN}/api/video/${post.video_id}`;

      attachments.push(
        new Document({
          url: new URL(finalUrl),
          mediaType: "video/mp4",
          name: post.title,
        }),
      );
    }

    // Add link to web player at the end of the content
    const webPlayerUrl = `https://${SERVER_DOMAIN}/watch/${post.video_id}`;
    const contentWithLink = `<p>${post.content}</p><p><a href="${webPlayerUrl}" target="_blank" rel="nofollow noopener">Web player</a></p>`;

    // Create the Note object for the post
    return new Note({
      id: new URL(post.ap_id),
      url: new URL(post.ap_url),
      attribution: ctx.getActorUri(user.username),
      content: contentWithLink,
      published: publishedInstant,
      attachments: attachments.length > 0 ? attachments : undefined,
      to: new URL("https://www.w3.org/ns/activitystreams#Public"),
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

      const items = publishedPosts.map((post) => {
        // Convert published_at string to Temporal.Instant
        // Use current time if published_at is not set
        const publishedInstant = post.published_at
          ? Temporal.Instant.from(new Date(post.published_at).toISOString())
          : Temporal.Now.instant();

        // Prepare attachments array
        const attachments: Document[] = [];

        // Use MP4 URL for Mastodon compatibility
        // Mastodon can only play MP4 videos, not HLS streams
        // Fallback to local file path for legacy videos
        const videoUrl = post.mp4_url || post.file_path;

        if (videoUrl) {
          // If it's a Cloudflare MP4 URL, use it directly. Otherwise, construct local URL
          const finalUrl = post.mp4_url
            ? videoUrl
            : `https://${SERVER_DOMAIN}/api/video/${post.video_id}`;

          attachments.push(
            new Document({
              url: new URL(finalUrl),
              mediaType: "video/mp4",
              name: post.title,
            }),
          );
        }

        // Add link to web player at the end of the content
        const webPlayerUrl = `https://${SERVER_DOMAIN}/watch/${post.video_id}`;
        const contentWithLink = `<p>${post.content}</p><p><a href="${webPlayerUrl}" target="_blank" rel="nofollow noopener">Web player</a></p>`;

        // Create the Note object for the post
        const note = new Note({
          id: new URL(post.ap_id),
          url: new URL(post.ap_url),
          content: contentWithLink,
          published: publishedInstant,
          attachments: attachments.length > 0 ? attachments : undefined,
          to: new URL("https://www.w3.org/ns/activitystreams#Public"),
          // Add replies collection so other servers know where to send replies
          replies: new Collection({
            id: new URL(`${post.ap_id}/replies`),
            totalItems: 0, // We'll update this when we have actual replies
          }),
        });

        // Wrap in Create activity
        return new Create({
          id: new URL(`${post.ap_id}/activity`),
          actor: ctx.getActorUri(identifier),
          object: note,
          published: publishedInstant,
          to: new URL("https://www.w3.org/ns/activitystreams#Public"),
        });
      });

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
  federation
    .setInboxListeners("/users/{identifier}/inbox", "/inbox")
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

      // Get the follower's actor information with documentLoader
      const followerActor = await follow.getActor({
        documentLoader: ctx.documentLoader,
      });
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
        // Pass documentLoader to get the object
        const object = await create.getObject({
          documentLoader: ctx.documentLoader,
        });

        // Check if it's a Note (typical for replies)
        if (!(object instanceof Note)) {
          console.log("Create activity object is not a Note, skipping");
          return;
        }

        const note = object;

        // Get inReplyTo - Fedify exposes this properly on Note objects
        const inReplyToId = note.replyTargetId;

        if (!inReplyToId) {
          console.log("Note is not a reply, skipping");
          return;
        }

        const inReplyToUrl = inReplyToId.href;
        console.log(`Received reply to: ${inReplyToUrl}`);

        // Check if this is a reply to one of our posts
        const post = (await postQueries.getByApId.get(inReplyToUrl)) as
          | Post
          | undefined;
        if (!post) {
          console.log(`Reply not for our post: ${inReplyToUrl}`);
          return;
        }

        // Get actor information with documentLoader
        const actor = await note.getAttribution({
          documentLoader: ctx.documentLoader,
        });
        if (!actor || !(actor instanceof Person)) {
          console.error("Could not retrieve actor for reply");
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

        // Get avatar from icon property with documentLoader
        const iconObj = await actor.getIcon({
          documentLoader: ctx.documentLoader,
        });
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
        const content = await sanitizeHtml(rawContent);
        const published =
          note.published?.toString() || new Date().toISOString();

        if (!actorId || !noteId || !actorUrl) {
          console.error("Reply missing required fields");
          return;
        }

        // Store the reply in the database
        await replyQueries.create.run(
          post.id,
          noteId,
          actorId,
          actorUsername,
          actorDisplayName,
          actorAvatarUrl,
          actorUrl,
          content,
          published,
        );

        console.log(`✅ Stored reply from ${actorUsername} to post ${post.id}`);

        // Revalidate the video page to show the new comment
        // We need to import this at the top of the file
        const { revalidatePath } = await import("next/cache");
        const videoId = (post as unknown as { video_id: number }).video_id;
        revalidatePath(`/watch/${videoId}`);
        console.log(`🔄 Revalidated /watch/${videoId} to show new comment`);
      } catch (error) {
        console.error("Error handling Create activity:", error);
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
    });
}
