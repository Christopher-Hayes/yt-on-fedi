# Fediverse Comments Implementation

## Overview

This implementation adds full fediverse comment support to the YouTube on Fediverse app, allowing users to:
- View comments made across the fediverse on any video page
- Authenticate with their Mastodon account using OAuth 2.0
- Post comments directly from the video page that federate across the network

## Architecture

### Database Schema

Three new tables were added to support comments:

1. **replies** - Stores fediverse comments/replies
   - post_id, ap_id (unique), actor details (username, display_name, avatar, url)
   - content (HTML), published_at timestamp
   - Foreign key to posts table with cascade delete

2. **oauth_apps** - Mastodon OAuth client registrations
   - instance_url (unique), client_id, client_secret
   - Dynamically registered per Mastodon instance

3. **oauth_tokens** - User authentication tokens
   - oauth_app_id, access_token, username, instance_url
   - Used to post comments on behalf of authenticated users

### Federation Integration

#### Incoming Replies (ActivityPub Inbox)

The federation inbox handler was extended to process Create activities:

```typescript
.on(Create, async (ctx, create) => {
  const note = await create.getObject();
  
  // Check if it's a reply to our post
  if (note.inReplyTo && note instanceof Note) {
    const post = await postQueries.getByApId.get(inReplyToUrl);
    
    // Extract actor information
    const actor = await note.getAttribution();
    
    // Store reply in database
    await replyQueries.create.run(/* actor and content details */);
  }
})
```

**How it works:**
1. Remote Mastodon/fediverse user replies to our video post
2. Their server sends a Create activity to our inbox
3. We extract the Note object and check if it's replying to one of our posts
4. Actor information (username, display name, avatar) is extracted
5. Reply is stored in the database with all metadata
6. Comments appear immediately on the video page

#### Outgoing Posts (ActivityPub Outbox)

Posts now include a replies collection:

```typescript
new Note({
  // ... other properties
  replies: new Collection({
    id: new URL(`${post.ap_id}/replies`),
    totalItems: 0,
  }),
})
```

This tells other servers where to send replies to our posts.

### OAuth 2.0 Flow

#### 1. OAuth App Registration

**Endpoint:** `POST /api/oauth/register`

```typescript
// User submits their instance URL
POST /api/oauth/register
{ "instanceUrl": "mastodon.social" }

// We register an OAuth app with their instance
POST https://mastodon.social/api/v1/apps
{
  "client_name": "YouTube on Fediverse - yourdomain.com",
  "redirect_uris": "https://yourdomain.com/api/oauth/callback",
  "scopes": "read:accounts write:statuses"
}

// Store client_id and client_secret in oauth_apps table
// Return authorization URL to client
```

**Response:**
```json
{
  "clientId": "abc123",
  "instanceUrl": "https://mastodon.social",
  "authUrl": "https://mastodon.social/oauth/authorize?client_id=..."
}
```

#### 2. User Authorization

User is redirected to their Mastodon instance to authorize the app:
- They see what permissions we're requesting (read account, write posts)
- They approve or deny the request
- On approval, they're redirected back to our callback with an authorization code

#### 3. Token Exchange

**Endpoint:** `GET /api/oauth/callback?code=...&state=...`

```typescript
// Exchange authorization code for access token
POST https://mastodon.social/oauth/token
{
  "client_id": "abc123",
  "client_secret": "secret",
  "code": "authorization_code",
  "grant_type": "authorization_code",
  "redirect_uri": "https://yourdomain.com/api/oauth/callback"
}

// Fetch user account info
GET https://mastodon.social/api/v1/accounts/verify_credentials
Authorization: Bearer access_token

// Store token in oauth_tokens table
// Set cookies for session management
// Redirect back to video page
```

#### 4. Posting Comments

**Endpoint:** `POST /api/comments/[videoId]/post`

```typescript
// Get token from cookies
const token = await oauthTokenQueries.getByInstanceAndUsername.get(
  instanceUrl, 
  username
);

// Post as reply to our ActivityPub post
POST https://mastodon.social/api/v1/statuses
Authorization: Bearer access_token
{
  "status": "User's comment text",
  "in_reply_to_id": "our_post_ap_id",
  "visibility": "public"
}
```

**Flow:**
1. User writes comment in textarea
2. Frontend sends POST request with comment content
3. Backend retrieves OAuth token from database
4. Comment is posted to user's Mastodon instance as a reply
5. Mastodon federates the reply to other servers including ours
6. Our inbox receives the Create activity and stores it
7. Comment appears on the video page

### API Endpoints

#### Comment Fetching
- `GET /api/comments/[videoId]` - Fetch all comments for a video
  - Returns array of Reply objects
  - Includes actor information, content, timestamps
  - Public endpoint, no authentication required

#### Comment Posting
- `POST /api/comments/[videoId]/post` - Post a new comment
  - Requires Mastodon OAuth authentication
  - Body: `{ "content": "comment text" }`
  - Returns comment URL and ID from Mastodon

#### OAuth Endpoints
- `POST /api/oauth/register` - Register OAuth app with instance
  - Body: `{ "instanceUrl": "mastodon.social" }`
  - Returns authorization URL
  
- `GET /api/oauth/callback` - OAuth callback handler
  - Query params: `code`, `state`, `video_id` (optional)
  - Exchanges code for token
  - Sets cookies and redirects to video page

### UI Components

**CommentSection.tsx** - Main comment interface component

Features:
- **Comment List** - Displays all federated replies with avatars, usernames, timestamps
- **Login Form** - Mastodon instance URL input with OAuth flow
- **Comment Form** - Textarea for authenticated users to post comments
- **Real-time Updates** - Automatically reloads comments after posting
- **Relative Timestamps** - Human-readable time display (e.g., "2h ago")
- **Error Handling** - User-friendly error messages
- **Loading States** - Spinners during async operations

Component State:
```typescript
- replies: Reply[] - List of comments
- loading: boolean - Initial load state
- posting: boolean - Comment submission state
- showLoginForm: boolean - Toggle login form
- instanceUrl: string - User's Mastodon instance
- commentText: string - Comment being written
- error: string | null - Error messages
- isAuthenticated: boolean - OAuth status
```

### Security Considerations

1. **OAuth Token Storage & Expiration** ✅ **IMPLEMENTED**
   - Tokens stored in database with automatic 24-hour expiration
   - Secure HTTP-only cookies for session management (24-hour lifetime)
   - Expired tokens automatically rejected and deleted on use
   - Instance URL and username validation
   - Users must re-authenticate after 24 hours for security

2. **Content Sanitization** ✅ **IMPLEMENTED**
   - HTML content from fediverse sanitized using DOMPurify
   - Whitelist-based approach: only safe HTML tags allowed
   - Prevents XSS attacks from malicious federated content
   - Allowed tags: p, br, a, strong, em, b, i, u, span, ul, ol, li, blockquote, code, pre
   - Allowed attributes: href, rel, class, target

3. **Rate Limiting** ✅ **IMPLEMENTED**
   - Comment posting limited to 10 comments per 15 minutes per user
   - In-memory rate limiting (per-instance, resets on restart)
   - Returns 429 status with Retry-After header when limit exceeded
   - Prevents spam and abuse effectively

4. **HTTPS Required**
   - OAuth flow requires HTTPS for security
   - Redirect URIs must match exactly
   - Cookies use secure flag in production

5. **Token Revocation** ✅ **IMPLEMENTED**
   - Users can manually logout to revoke tokens
   - Logout endpoint deletes token from database immediately
   - Automated cleanup script removes expired tokens
   - Run `pnpm cleanup-tokens` to purge expired tokens

### Testing Checklist

- [ ] User can view comments on a video page
- [ ] Login form appears for unauthenticated users
- [ ] OAuth registration works with various Mastodon instances
- [ ] Authorization redirect works correctly
- [ ] Callback handler exchanges code for token
- [ ] Cookies are set correctly after OAuth
- [ ] Authenticated users can post comments
- [ ] Posted comments appear in the list after federation
- [ ] Comments from other fediverse servers are received
- [ ] Error messages display for invalid input
- [ ] Comment timestamps format correctly
- [ ] Avatars display properly (with fallback)
- [ ] Links to fediverse profiles work
- [ ] HTML content renders safely

### Known Limitations

1. **Comment Editing** - Not supported (would require tracking edit activities)
2. **Comment Deletion** - Not implemented (would require Delete activity handling)
3. **Nested Replies** - Shows flat list only, no threading
4. **Reactions** - Likes/boosts not displayed
5. **Mentions** - No autocomplete or special handling
6. **Media Attachments** - Comments with images not fully supported
7. **Content Warnings** - Not displayed or supported in UI

### Security Maintenance

**Automated Token Cleanup**
Run this script periodically via cron to delete expired tokens:

```bash
# Daily at 2 AM
0 2 * * * cd /path/to/app && pnpm cleanup-tokens

# Or manually
pnpm cleanup-tokens
```

**Token Expiration Policy**
- Tokens expire 24 hours after creation
- Cookies expire 24 hours after login
- Expired tokens are automatically rejected on use
- Users see friendly message to re-authenticate

**Rate Limiting Configuration**
Adjust limits in `util/rateLimit.ts`:
- `RATE_LIMIT_WINDOW_MS` - Time window (default: 15 minutes)
- `MAX_COMMENTS_PER_WINDOW` - Max comments per window (default: 10)

### Future Enhancements

1. **Threaded Replies** - Show reply chains with proper nesting
2. **Like/Boost Counts** - Display engagement metrics
3. **Real-time Updates** - WebSocket or polling for live comments
4. **Moderation** - Block users, hide comments, report spam
5. **Rich Text Editor** - Formatting options, emoji picker
6. **Image Attachments** - Support images in comments
7. **Edit/Delete** - Allow users to edit or delete their comments
8. **Multiple Accounts** - Support logging in with multiple instances
9. **Notifications** - Notify when someone replies to your comment
10. **Comment Sorting** - Sort by newest, oldest, most popular

### Files Modified/Created

#### Database Layer
- `util/database.ts` - Added Reply, OAuthApp, OAuthToken types and queries
- `util/databaseD1.ts` - Added async query executors for new tables

#### Federation Layer
- `util/federation.ts` - Added Create activity handler for incoming replies

#### API Routes
- `app/api/comments/[videoId]/route.ts` - Fetch comments endpoint
- `app/api/comments/[videoId]/post/route.ts` - Post comment endpoint
- `app/api/oauth/register/route.ts` - OAuth app registration
- `app/api/oauth/callback/route.ts` - OAuth callback handler

#### UI Components
- `components/commentSection.tsx` - Main comment interface
- `app/video/[id]/page.tsx` - Integrated CommentSection component

#### Documentation
- `AGENTS.md` - Added Fediverse Comments System section

### Environment Variables

No new environment variables required. Uses existing:
- `SERVER_DOMAIN` - For OAuth redirect URIs

### Database Migrations

Run the app once to automatically create new tables:
- `replies` table with indexes
- `oauth_apps` table
- `oauth_tokens` table with composite index

### Deployment Notes

1. **HTTPS Required** - OAuth will not work over HTTP
2. **Database Backup** - New tables will be created on first run
3. **Testing** - Test OAuth flow with real Mastodon instance
4. **Cookie Security** - Secure cookies enabled automatically in production
5. **Token Cleanup** - Set up cron job to run `pnpm cleanup-tokens` daily
6. **Rate Limiting** - In-memory limits reset on server restart
7. **CORS** - No special CORS configuration needed

### Security Checklist

- ✅ OAuth tokens expire after 24 hours
- ✅ Cookies expire after 24 hours
- ✅ Expired tokens automatically deleted on use
- ✅ HTML content sanitized with DOMPurify
- ✅ Rate limiting prevents spam (10 per 15 min)
- ✅ Manual token revocation via logout
- ✅ Automated cleanup script available
- ✅ Secure HTTP-only cookies
- ✅ HTTPS enforced in production

## Summary

This implementation provides a complete federated comment system that:
- Seamlessly integrates with existing ActivityPub infrastructure
- Allows users to comment without leaving the video page
- Works with any Mastodon-compatible instance
- Maintains user privacy (OAuth tokens never exposed to frontend)
- Provides real-time comment display as federation occurs
- Follows ActivityPub standards for interoperability

The comment system enhances engagement while maintaining the federated, decentralized nature of the platform.
