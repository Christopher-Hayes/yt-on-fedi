# Federation TODO - ActivityPub Integration

This document outlines the remaining tasks to fully integrate ActivityPub federation using Fedify.

## ✅ Completed Tasks

All core federation features have been implemented! Here's what's been completed:

### 1. ✅ WebFinger Support (`app/.well-known/webfinger/route.ts`)

**Status**: ✅ **COMPLETE**

WebFinger endpoint enables discoverability of your ActivityPub actor. Remote servers can now discover your account by searching for `@videos@your-domain.com` (or whatever username you configured).

**Implementation**:
- Parses `acct:username@domain` resource queries
- Returns proper WebFinger JSON with links to the ActivityPub actor
- Validates against the configured username and domain

**Test**:
```bash
curl "https://your-domain.com/.well-known/webfinger?resource=acct:videos@your-domain.com"
```

---

### 2. ✅ Actor Dispatcher (`util/federation.ts`)

**Status**: ✅ **COMPLETE**

Both the instance actor and the user actor are now properly configured.

**Implementation**:
- Instance actor for server-to-server lookups
- User actor (Person) with full profile information from database
- Proper inbox, outbox, and followers URIs
- Cryptographic key management for HTTP Signatures

**Test**:
```bash
curl -H "Accept: application/activity+json" "https://your-domain.com/users/videos"
```

---

### 3. ✅ Inbox Handler (`util/federation.ts`)

**Status**: ✅ **COMPLETE**

Handles incoming ActivityPub activities from remote servers.

**Implemented Activities**:
- **Follow**: Accepts follow requests, stores followers in database, sends Accept activity back
- **Undo Follow**: Handles unfollows, removes followers from database

**Database Integration**:
- Stores follower actor ID, inbox URL, and shared inbox URL
- Followers can be queried for broadcasting posts

**Test**: Follow the account from Mastodon and check the `followers` table in the database.

---

### 4. ✅ Outbox Handler (`util/federation.ts`)

**Status**: ✅ **COMPLETE**

Serves published video posts as ActivityPub Create activities.

**Implementation**:
- Retrieves all published posts from database
- Wraps each post in a Create activity containing a Note object
- Includes video attachments with proper metadata
- Sets proper visibility (Public to, Followers cc)
- Handles Temporal.Instant timestamps

**Test**:
```bash
curl -H "Accept: application/activity+json" "https://your-domain.com/users/videos/outbox"
```

---

### 5. ✅ Actor Profile Page (`app/@[username]/page.tsx`)

**Status**: ✅ **COMPLETE**

Dual-purpose page with content negotiation.

**Implementation**:
- **For ActivityPub clients**: Redirects to `/users/{username}` (handled by Fedify)
- **For browsers**: Shows user profile with published videos list
- Content negotiation based on `Accept` header

**Test**:
- Browser: Visit `https://your-domain.com/@videos`
- ActivityPub: `curl -H "Accept: application/activity+json" https://your-domain.com/@videos`

---

### 6. ✅ Create Activity Broadcasting (`app/api/admin/post/[id]/publish/route.ts`)

**Status**: ✅ **COMPLETE**

When a video post is published, it's now broadcast to all followers!

**Implementation**:
- Retrieves all followers from database
- Creates a Create activity with the video post as a Note
- Includes video attachment with proper URL and metadata
- Sends to each follower's inbox
- Uses shared inbox when available for efficiency
- Gracefully handles failures (continues with other followers)
- Logs success and failure for debugging

**Test**: Publish a video post from the admin dashboard and check followers' timelines on Mastodon.

---

## 🚧 Remaining Tasks (Optional Enhancements)

All core federation functionality is complete! The following are optional enhancements:

### 1. Followers Collection Dispatcher

**Priority**: Medium

Currently followers are stored in the database and used for broadcasting, but there's no public followers collection endpoint. You could add:

```typescript
federation.setFollowersDispatcher(
  "/users/{identifier}/followers",
  async (ctx, identifier, cursor) => {
    if (cursor == null) {
      // Return all followers for one-shot gathering (used by sendActivity)
      const followers = followerQueries.getAll.all() as Follower[];
      return {
        items: followers.map(f => ({
          id: new URL(f.actor_id),
          inboxId: new URL(f.inbox_url),
        })),
      };
    }
    // Implement pagination if needed
  }
);
```

---

### 2. Delete Activity Support

**Priority**: Medium

Allow unpublishing posts to send Delete activities to followers.

Update `app/api/admin/post/[id]/unpublish/route.ts`:
```typescript
import { Delete, Tombstone } from "@fedify/fedify";

// Create Delete activity
const deleteActivity = new Delete({
  id: new URL(`${post.ap_id}/delete`),
  actor: actorUri,
  object: new Tombstone({
    id: new URL(post.ap_id),
  }),
});

// Send to all followers
```

---

### 3. Update Activity Support

**Priority**: Low

When editing a video post's content, send Update activities to followers.

---

### 4. Like/Announce Activity Handling

**Priority**: Low

Handle incoming Like and Announce (boost/reblog) activities from followers.

Add to inbox handlers in `util/federation.ts`:
```typescript
.on(Like, async (ctx, like) => {
  // Store like in database
  // Optionally show like count on video posts
})
.on(Announce, async (ctx, announce) => {
  // Track boosts/shares
})
```

---

### 5. Video Streaming Optimization

**Priority**: Medium

Currently videos are served via `/api/video/[id]`. Consider:
- Adding Range request support for better streaming
- Implementing video transcoding for different qualities
- Adding thumbnail generation for better preview in fediverse clients

---

### 6. Production Deployment Checklist

**Priority**: HIGH (before going live)

- [ ] Replace `MemoryKvStore` with persistent storage (Redis, PostgreSQL, etc.)
  ```typescript
  import { RedisKvStore } from "@fedify/redis";
  const kv = new RedisKvStore(redisClient);
  ```
- [ ] Set up proper HTTPS with valid SSL certificate
- [ ] Configure environment variables in production
- [ ] Set up reverse proxy (nginx/Caddy) for proper forwarding
- [ ] Implement rate limiting for federation endpoints
- [ ] Add monitoring and logging for federation activities
- [ ] Set up database backups
- [ ] Test federation with multiple ActivityPub platforms (Mastodon, Pixelfed, Pleroma, etc.)

---

## ✅ When Complete

You now have a fully federated video sharing platform where:
- ✅ Users can follow your bot from any ActivityPub client (Mastodon, Pleroma, etc.)
- ✅ Published videos appear in followers' timelines automatically
- ✅ Videos can be watched without leaving the fediverse client
- ✅ The bot can accept and manage followers
- ✅ Posts include proper video attachments with metadata

---

## 🔧 Configuration Needed

### Environment Variables

Ensure these are set in `.env.local`:

```bash
SERVER_DOMAIN=your-domain.com  # MUST be public domain for federation
ADMIN_PASSWORD_HASH=...        # Your admin password hash
JWT_SECRET=...                  # Your JWT secret
ACTOR_USERNAME=videos          # The username for your video bot
ACTOR_DISPLAY_NAME=Video Bot   # Display name
```

### HTTPS Requirement

ActivityPub requires HTTPS. For development:
- Use a tunneling service (ngrok, cloudflared, etc.)
- Or use localhost with self-signed certs (but real federation won't work)

For production:
- Set up proper HTTPS with Let's Encrypt
- Configure reverse proxy (nginx, Caddy)

---

## 📝 Testing Federation

Once deployed, test with:

1. **WebFinger**: 
   ```bash
   curl "https://your-domain.com/.well-known/webfinger?resource=acct:videos@your-domain.com"
   ```

2. **Actor endpoint**:
   ```bash
   curl -H "Accept: application/activity+json" "https://your-domain.com/users/videos"
   ```

3. **Follow from Mastodon**:
   - Search for `@videos@your-domain.com` on Mastodon
   - Follow the account
   - Check if it appears in your followers table: `SELECT * FROM followers;`

4. **Post federation**:
   - Publish a video from the admin dashboard
   - Check if it appears in followers' timelines on Mastodon/Pleroma
   - Verify the video attachment is playable

5. **Outbox**:
   ```bash
   curl -H "Accept: application/activity+json" "https://your-domain.com/users/videos/outbox"
   ```

---

## 🐛 Known Issues

### The `rdf-canonize-native` Warning

You might see this warning during build:

```
Module not found: Can't resolve 'rdf-canonize-native'
```

This is expected and harmless. It's an optional native dependency for performance improvements. You can:
- Ignore it (won't affect functionality)
- Or suppress it in `next.config.ts`:

```typescript
const nextConfig = {
  webpack: (config) => {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      'rdf-canonize-native': false,
    };
    return config;
  },
};
```

### Temporal Polyfill Version Conflicts

The codebase uses `@ts-ignore` comments for Temporal.Instant types due to version mismatches between the project's polyfill and Fedify's. This is a TypeScript-only issue and doesn't affect runtime behavior.

---

## 📚 Resources

- **Fedify Documentation**: https://fedify.dev/
- **ActivityPub Spec**: https://www.w3.org/TR/activitypub/
- **WebFinger Spec**: https://webfinger.net/
- **Fedify Actor Guide**: https://fedify.dev/manual/actor
- **Fedify Inbox/Outbox**: https://fedify.dev/manual/inbox
- **Fedify Collections**: https://fedify.dev/manual/collections

---

## 🎯 Architecture Overview

### Federation Flow

1. **Discovery** (WebFinger):
   - Remote server queries `/.well-known/webfinger?resource=acct:videos@domain.com`
   - Returns actor URI: `https://domain.com/users/videos`

2. **Follow Request**:
   - Remote server fetches actor from `/users/videos`
   - Sends Follow activity to inbox
   - Server stores follower and sends Accept

3. **Publishing**:
   - Admin publishes video via dashboard
   - Server creates Create activity with Note + Video attachment
   - Broadcasts to all followers' inboxes

4. **Timeline Display**:
   - Followers see video post in their timeline
   - Video is playable via `/api/video/[id]`

### Key Files

- `app/.well-known/webfinger/route.ts` - WebFinger discovery
- `util/federation.ts` - Fedify configuration, actor/inbox/outbox
- `app/@[username]/page.tsx` - Profile page with content negotiation  
- `app/[fedify]/[[...catchAll]]/route.ts` - Federation request handler
- `app/api/admin/post/[id]/publish/route.ts` - Broadcast Create activities
- `util/database.ts` - Database schema and queries

---

## 💡 Tips

- Start with WebFinger - without it, nobody can find your account
- Test each component individually before moving to the next
- Use Mastodon's development tools to debug federation issues
- Keep the Fedify documentation handy
- Monitor server logs when testing federation
- Consider adding logging to track federation activities

---

## 🎊 Congratulations!

You've successfully implemented a fully functional ActivityPub-federated video sharing platform!

Your videos can now be shared across the entire fediverse. Anyone on Mastodon, Pleroma, Pixelfed, or any other ActivityPub platform can follow your bot and receive video updates directly in their timeline.

Good luck with your federated video sharing! 🚀
