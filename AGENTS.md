# AGENTS.md - YouTube on Fediverse

## Project Overview

**YouTube on Fediverse** is a federated video sharing platform that allows you to post YouTube videos from a single-user ActivityPub server. Videos are downloaded using yt-dlp, uploaded to **Cloudflare Stream** for hosting, and streamed to fediverse users via Cloudflare's global CDN. Built with Next.js, React, TypeScript, and Tailwind CSS, it uses Fedify for ActivityPub protocol integration and Cloudflare Stream for video delivery.

**Current Status**: This is a functional single-user video federation server with admin dashboard, video processing pipeline, Cloudflare Stream integration, ActivityPub integration, and federated comments with Mastodon OAuth.

## Technology Stack

### Core Framework
- **Next.js 15** - React framework with App Router
- **React 19 RC** - UI library with latest features
- **TypeScript** - Strict typing throughout the codebase
- **Tailwind CSS v3** - Utility-first CSS framework
- **Biome** - Linting and formatting (configured over ESLint/Prettier)

### Key Libraries
- **@fedify/fedify** - ActivityPub protocol implementation for fediverse integration
- **youtube-dl-exec** - YouTube video downloading via yt-dlp
- **cloudflare** - Cloudflare Stream API SDK for video hosting and delivery
- **@vidstack/react** - Advanced video player with HLS/DASH support, subtitles, and chapters
- **next-auth** - Authentication system for admin access
- **bcrypt** - Password hashing for admin security
- **html-react-parser** - Parse HTML content safely
- **x-forwarded-fetch** - Handle forwarded requests for federation
- **@js-temporal/polyfill** - Temporal API polyfill for date handling

### UI Components
- **Radix UI** - Accessible component primitives (Avatar, Label, Separator, Slot)
- **shadcn/ui** - Pre-built components (Button, Card, Input, Textarea, Badge)
- **Lucide React** - Icon library
- **class-variance-authority** - Type-safe component variants
- **tailwind-merge** - Intelligent Tailwind class merging
- **tailwindcss-animate** - Animation utilities

## Architecture Patterns

### File Structure
```
app/
├── [fedify]/                   # ActivityPub federation routes
│   └── [[...catchAll]]/        # Catch-all route handler
├── admin/                      # Admin dashboard and authentication
│   ├── AdminDashboard.tsx      # Main admin interface
│   ├── login/                  # Admin login page
│   └── layout.tsx              # Admin layout with auth provider
├── api/                        # API routes
│   ├── admin/                  # Admin API endpoints
│   │   ├── login/              # Login endpoint
│   │   ├── logout/             # Logout endpoint
│   │   ├── post/[id]/          # Post publish/unpublish
│   │   └── video/              # Video management
│   ├── auth/                   # NextAuth authentication
│   └── video/[id]/             # Video streaming and metadata
│       ├── route.ts            # Video file streaming
│       ├── chapters/           # Chapter data API
│       ├── chapters.vtt/       # WebVTT chapters
│       ├── subtitles/          # Subtitle listing and files
│       └── thumbnail/          # Thumbnail serving
├── video/[id]/                 # Public video viewing pages
│   ├── page.tsx                # Video page with player
│   └── VideoPlayer.tsx         # Vidstack player component
├── fonts/                      # Custom font assets
├── globals.css                 # Global styles and CSS variables
├── layout.tsx                  # Root layout with font loading
└── page.tsx                    # Homepage with video feed

components/
├── ui/                         # shadcn/ui components
│   ├── avatar.tsx
│   ├── badge.tsx
│   ├── button.tsx
│   ├── card.tsx
│   ├── input.tsx
│   ├── label.tsx
│   ├── separator.tsx
│   └── textarea.tsx
├── emojiText.tsx               # Client component for text with custom emojis
├── emojiHtml.tsx               # Client component for HTML with custom emojis
├── tagList.tsx                 # Hashtag rendering component
├── timeSince.tsx               # Relative time display
├── hashtagPostCard.tsx         # Post card with hashtags
├── batchedHashtagPosts.tsx     # Batched hashtag post loading
├── streamingPostCard.tsx       # Streaming post card component
└── homepagePostsLoader.tsx     # Homepage post loader

util/
├── auth.ts                     # Authentication utilities
├── database.ts                 # SQLite database queries and types
├── videoDownloader.ts          # yt-dlp video download logic
├── videoActions.ts             # Server actions for video management
├── federation.ts               # Fedify setup and ActivityPub handlers
├── serverActions.ts            # General server actions
├── hashtagSearch.ts            # Hashtag search functionality
├── emoji.ts                    # Custom emoji extraction utilities
└── emojiServer.ts              # Server actions for emoji processing

data/
└── app.db                      # SQLite database file

videos/                         # Downloaded video files directory

public/
├── subtitles/                  # Subtitle files (.vtt)
└── [SVG assets]                # Custom illustrations and UI elements

scripts/
├── generate-password.js        # Generate random admin passwords
├── hash-password.js            # Hash passwords for database
├── migrate-video-metadata.sh   # Database migration script
├── process-existing-subtitles.js  # Subtitle processing
└── reset-stuck-video.js        # Reset stuck video downloads
```

### Database Schema

The SQLite database (`data/app.db`) contains:

- **users** - Single user configuration (username, display_name, bio, avatar, banner)
- **videos** - Video metadata (youtube_url, title, description, file_path, status, duration, etc.)
- **posts** - ActivityPub posts linked to videos (content, published_at, ap_id)
- **followers** - Follower relationships (follower_uri, followed_at)
- **chapters** - Video chapters (video_id, title, start_time, end_time)
- **subtitles** - Video subtitles (video_id, language, language_name, file_path, is_auto_generated)
- **replies** - Fediverse comments/replies (post_id, ap_id, actor details, content, published_at)
- **oauth_apps** - Mastodon OAuth client credentials (instance_url, client_id, client_secret)
- **oauth_tokens** - User OAuth access tokens (oauth_app_id, access_token, username, instance_url)

### Video Processing Pipeline

1. **Admin submits YouTube URL** via dashboard
2. **Video record created** with "pending" status
3. **yt-dlp downloads video** temporarily with metadata extraction
4. **Metadata saved** (title, description, thumbnail, duration, chapters, subtitles)
5. **Video uploaded to Cloudflare Stream** via direct upload API
6. **Video status** updates: pending → downloading → processing → ready
7. **Temporary local file deleted** after successful upload
8. **Post created** and linked to video
9. **Admin publishes** post to federate via ActivityPub
10. **Video streams** to users via Cloudflare Stream HLS/DASH URLs

### ActivityPub Integration

#### Fedify Framework
- **Documentation**: https://fedify.dev/reference/
- **Core API**: https://fedify.dev/reference/fedify/
- **Vocabulary**: https://fedify.dev/reference/vocab/ - ActivityPub object types
- **Context API**: https://fedify.dev/reference/fedify/Context/
- **Federation Setup**: https://fedify.dev/manual/federation/

#### Key Federation Patterns

**Actor Setup** - Single-user server with instance actor
```typescript
// Instance actor for server identification (required for some Mastodon servers)
federation.setActorDispatcher("/users/{identifier}", async (context, identifier) => {
  if (identifier === INSTANCE_ACTOR) {
    return new Application({ /* instance actor config */ });
  }
  // Return actual user actor (Person)
  return new Person({ /* user config */ });
});
```

**Inbox Handler** - Accept follow requests automatically
```typescript
federation.setInboxListeners("/users/{identifier}/inbox", "/inbox")
  .on(Follow, async (context, follow) => {
    // Auto-accept all follow requests
    const accept = new Accept({ actor: followed, object: follow });
    await context.sendActivity({ /* send to follower */ });
  })
  .on(Create, async (context, create) => {
    // Handle incoming replies/comments
    const note = await create.getObject();
    if (note instanceof Note && note.inReplyTo) {
      // Store reply in database for display
    }
  })
  .on(Undo, async (context, undo) => {
    // Handle unfollows
  });
```

**Outbox Handler** - Serve published posts
```typescript
federation.setOutboxDispatcher("/users/{identifier}/outbox", async (context, identifier) => {
  const posts = postQueries.getPublished.all() as Post[];
  return {
    items: posts.map(post => new Create({
      actor: actorUri,
      object: new Note({ /* post content */ })
    }))
  };
});
```

**Post Publishing** - Create and federate video posts
```typescript
async function publishPost(postId: number) {
  const post = await context.sendActivity({
    actorId: username,
    recipients: followers,
    activity: new Create({
      actor: actorUri,
      object: new Note({
        content: post.content,
        attachment: new FedifyVideo({ /* video metadata */ })
      })
    })
  });
}
```

### Video Player Integration

**Vidstack Player** - https://vidstack.io/docs/player/components/core/player/?styling=tailwind-css

- **Range Request Support** - Proper HTTP range handling for seeking
- **Subtitles** - WebVTT subtitle tracks with auto-generated support
- **Chapters** - Video chapters from YouTube metadata
- **Responsive Design** - Mobile and desktop optimized
- **Controls** - Play, mute, captions, fullscreen, time slider, volume

### Fediverse Comments System

The app supports federated comments that work seamlessly across the fediverse:

#### Comment Features
- **View Comments** - Display all replies from the fediverse on video pages
- **Mastodon OAuth** - Users can authenticate with their Mastodon account
- **Post Comments** - Authenticated users can comment directly on the video page
- **Federation** - Comments posted via the UI are federated across the network
- **Real-time Updates** - Comments appear in real-time as they're received
- **Security** - 24-hour token expiration, rate limiting, HTML sanitization

#### How It Works

1. **Receiving Comments**
   - Inbox handler listens for Create activities with `inReplyTo` pointing to our posts
   - Reply metadata (actor, content, timestamp) is stored in the `replies` table
   - Comments are displayed on video pages in chronological order
   - HTML content is sanitized with DOMPurify to prevent XSS attacks

2. **Posting Comments**
   - Users click "Login with Mastodon" and enter their instance URL
   - OAuth app is registered dynamically with their instance
   - User authorizes the app and is redirected back with an access token
   - Token is stored with 24-hour expiration for security
   - Comments are posted as replies to the video's ActivityPub post
   - Rate limiting prevents spam (10 comments per 15 minutes)

3. **OAuth Flow & Security**
   - `POST /api/oauth/register` - Register app with Mastodon instance
   - User redirects to Mastodon for authorization
   - `GET /api/oauth/callback` - Exchange code for access token
   - Token stored in database with `expires_at` timestamp (24 hours)
   - Secure HTTP-only cookies set with 24-hour lifetime
   - Expired tokens automatically rejected and deleted on use
   - Users must re-authenticate after 24 hours

4. **Token Management**
   - Tokens expire after 24 hours for security
   - Manual revocation via logout endpoint
   - Automated cleanup script: `pnpm cleanup-tokens`
   - Recommended: run cleanup daily via cron

#### API Endpoints
- `GET /api/comments/[videoId]` - Fetch all comments for a video
- `POST /api/comments/[videoId]/post` - Post a new comment (requires auth, rate limited)
- `POST /api/oauth/register` - Register OAuth app with Mastodon instance
- `GET /api/oauth/callback` - OAuth callback handler
- `POST /api/oauth/logout` - Revoke token and clear cookies

#### Database Tables
- **replies** - Stores comment metadata from ActivityPub
- **oauth_apps** - Registered OAuth apps per Mastodon instance
- **oauth_tokens** - User access tokens with `expires_at` timestamp

#### Security Features
- **Token Expiration** - All tokens expire after 24 hours
- **HTML Sanitization** - DOMPurify whitelist-based sanitization
- **Rate Limiting** - 10 comments per 15 minutes per user
- **Secure Cookies** - HTTP-only, secure flag in production
- **Automatic Cleanup** - Expired tokens deleted on use and via script
- **Token Revocation** - Manual logout deletes token immediately

### Authentication System

- **NextAuth v5 (beta)** - Session-based authentication
- **Credentials Provider** - Username/password login
- **bcrypt Hashing** - Secure password storage
- **Protected Routes** - Middleware guards admin routes
- **Session Management** - Automatic session refresh
- **Mastodon OAuth** - User authentication for commenting

## Development Guidelines

### Code Style
- Use **TypeScript** with strict configuration
- Follow **Biome** formatting rules (double quotes, 2-space indentation)
- Prefer functional components with hooks over class components
- Use proper async/await patterns
- Import types explicitly with `import type`

### Component Development
- Use **Server Components** by default for better performance
- Add `"use client"` directive only when client-side interactivity is needed
- Use proper TypeScript props interfaces
- Handle loading and error states gracefully
- Implement proper accessibility with ARIA labels

### Styling Approach
- Use **Tailwind CSS** utility classes extensively
- Leverage CSS custom properties for theming (defined in `globals.css`)
- Use `classnames` or `clsx` utilities for conditional styling
- Create responsive designs with Tailwind breakpoints
- Follow shadcn/ui component patterns

### Database Patterns

```typescript
// Use prepared statements from database.ts
import { videoQueries, postQueries } from "@/util/database";

// Get single record
const video = videoQueries.get.get(videoId) as Video | undefined;

// Get multiple records
const videos = videoQueries.getAll.all() as Video[];

// Insert with transaction
db.transaction(() => {
  const result = videoQueries.insert.run({
    youtube_url: url,
    youtube_id: id,
    status: "pending"
  });
  return result.lastInsertRowid;
})();
```

### Video Download Best Practices

```typescript
// Extract YouTube ID
const youtubeId = extractYouTubeId(url);

// Download with progress tracking
await downloadVideo(videoId, (progress) => {
  // Update database with progress
  videoQueries.updateProgress.run({
    download_progress: progress,
    id: videoId
  });
});

// Handle errors and retry logic
try {
  await downloadVideo(videoId);
} catch (error) {
  videoQueries.updateStatus.run({
    status: "error",
    error_message: error.message,
    id: videoId
  });
}
```

### ActivityPub Best Practices

- Always handle ActivityPub operations errors gracefully
- Implement proper content sanitization when parsing HTML
- Use the instance actor for server identification
- Handle follower synchronization properly
- Implement caching strategies for production deployments
- Always pass `{ documentLoader }` to async Fedify methods
- Use `instanceof` checks for ActivityPub vocabulary objects
- Test with various fediverse platforms (Mastodon, Pixelfed, etc.)

### Error Handling

- Always wrap video download operations in try-catch
- Update video status to "error" on failure
- Log errors for debugging while showing user-friendly messages
- Handle network timeouts and server unavailability
- Gracefully handle malformed responses
- Provide retry functionality for failed operations

## Build and Test Commands

### Development
```bash
# Start development server on port 4000
pnpm dev

# Note: This is a long-running process - don't run in chat sessions
```

### Production
```bash
# Build for production
pnpm build

# Start production server
pnpm start
```

### Linting and Formatting
```bash
# Run Biome linter and formatter
pnpm lint
```

### Admin Utilities
```bash
# Generate random admin password
pnpm generate-password

# Hash a password for database
node scripts/hash-password.js "your-password"

# Reset a stuck video download
node scripts/reset-stuck-video.js <video-id>

# Process existing subtitle files
node scripts/process-existing-subtitles.js

# Migrate existing avatars to Cloudflare R2
pnpm migrate-avatars-to-r2
# Or with deletion of local files after successful upload:
pnpm migrate-avatars-to-r2 -- --delete-local

# Migrate existing captions/subtitles to Cloudflare Stream
pnpm migrate-captions-to-stream
# Or with deletion of local files after successful upload:
pnpm migrate-captions-to-stream -- --delete-local

# Security: Clean up expired OAuth tokens
pnpm cleanup-tokens
# Recommended: run daily via cron at 2 AM
# 0 2 * * * cd /path/to/app && pnpm cleanup-tokens
```

## Environment Configuration

### Required Environment Variables

```env
# Server domain for ActivityPub federation (REQUIRED)
SERVER_DOMAIN=your-domain.com

# Cloudflare Stream configuration for video hosting (REQUIRED)
CLOUDFLARE_ACCOUNT_ID=<your-cloudflare-account-id>
CLOUDFLARE_API_TOKEN=<your-cloudflare-api-token>

# Cloudflare R2 configuration for static assets (avatars, etc.) (REQUIRED)
# Uses the same CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN as Stream
CLOUDFLARE_R2_BUCKET_NAME=yt-on-fedi-assets  # Name of your R2 bucket (default: yt-on-fedi-assets)
CLOUDFLARE_R2_PUBLIC_URL=https://assets.your-domain.com  # Optional: Custom domain for R2 bucket

# Admin password hash (REQUIRED)
ADMIN_PASSWORD_HASH=<bcrypt-hash-of-password>

# NextAuth configuration (REQUIRED)
NEXTAUTH_SECRET=<random-secret-key>
NEXTAUTH_URL=https://your-domain.com

# Optional: Custom paths
DATABASE_PATH=/path/to/app.db
TEMP_VIDEOS_DIRECTORY=/path/to/temp/videos  # Temporary storage before Cloudflare upload
SUBTITLES_DIRECTORY=/path/to/subtitles
YT_DLP_PATH=/usr/bin/yt-dlp

# Optional: yt-dlp cookies for age-restricted videos
YT_DLP_COOKIES_BROWSER=firefox

# Optional: User configuration
DISPLAY_NAME="My Video Bot"
BIO="Sharing videos on the fediverse"
```

### Cloudflare Stream Setup

1. **Get Cloudflare Account ID**
   - Go to https://dash.cloudflare.com/
   - Select your account
   - Find Account ID in the URL or Overview page

2. **Create API Token**
   - Go to https://dash.cloudflare.com/profile/api-tokens
   - Click "Create Token"
   - Use "Edit Cloudflare Stream" template
   - Required permissions: Stream Write + Stream Read + Workers R2 Storage Write + Workers R2 Storage Read
   - Copy and save the token securely

See `CLOUDFLARE-STREAM-MIGRATION.md` for detailed setup instructions.

### Cloudflare R2 Setup

Cloudflare R2 is used to store static assets like channel avatars and thumbnails. It uses the same API token and account ID as Cloudflare Stream.

1. **Create R2 Bucket** (optional - the app will create it automatically)
   - Go to https://dash.cloudflare.com/
   - Navigate to R2
   - Click "Create bucket"
   - Name it (e.g., `yt-on-fedi-assets`)
   - Choose a location hint

2. **Enable Public Access** (optional - for custom domain)
   - Configure a custom domain for your R2 bucket
   - Set `CLOUDFLARE_R2_PUBLIC_URL` in `.env.local`
   - Or use the default R2.dev URL (public access must be enabled on bucket)

3. **Environment Variables**
   - `CLOUDFLARE_R2_BUCKET_NAME` - Name of your R2 bucket (default: `yt-on-fedi-assets`)
   - `CLOUDFLARE_R2_PUBLIC_URL` - (Optional) Custom domain for R2 bucket

### Setup Steps

1. **Install dependencies**
   ```bash
   pnpm install
   ```

2. **Create environment file**
   ```bash
   cp .env.example .env.local
   # Edit .env.local with your configuration
   ```

3. **Configure Cloudflare**
   - Add CLOUDFLARE_ACCOUNT_ID to .env.local
   - Add CLOUDFLARE_API_TOKEN to .env.local (with Stream + R2 permissions)
   - Add CLOUDFLARE_R2_BUCKET_NAME to .env.local (optional, defaults to `yt-on-fedi-assets`)
   - Add CLOUDFLARE_R2_PUBLIC_URL to .env.local (optional, for custom domain)

4. **Generate admin password**
   ```bash
   pnpm generate-password
   # Copy the hash to ADMIN_PASSWORD_HASH in .env.local
   ```

5. **Run database migration** (if upgrading from local storage)
   ```bash
   node scripts/migrate-cloudflare-stream.js
   ```

6. **Migrate existing avatars to R2** (if you have existing local avatars)
   ```bash
   pnpm migrate-avatars-to-r2
   # Or with deletion of local files: pnpm migrate-avatars-to-r2 -- --delete-local
   ```

7. **Initialize database** (automatic on first run)
   - Database and tables created automatically
   - User record seeded from environment variables

5. **Start server**
   ```bash
   pnpm dev
   ```

6. **Access admin dashboard**
   - Visit `http://localhost:4000/admin/login`
   - Login with username "admin" and your password

## API Routes

### Public Routes
- `GET /` - Homepage with video feed
- `GET /video/[id]` - Video player page
- `GET /api/video/[id]/route` - Video file streaming (range requests)
- `GET /api/video/[id]/chapters` - Chapter data
- `GET /api/video/[id]/chapters.vtt` - WebVTT chapters
- `GET /api/video/[id]/subtitles` - Available subtitles list
- `GET /api/video/[id]/subtitles/[lang]` - Subtitle file (VTT)
- `GET /api/video/[id]/thumbnail` - Video thumbnail

### Federation Routes
- `GET /[fedify]/[[...catchAll]]` - ActivityPub federation endpoint
- `GET /users/{username}` - Actor profile
- `GET /users/{username}/inbox` - Actor inbox
- `GET /users/{username}/outbox` - Actor outbox
- `POST /inbox` - Shared inbox for server

### Admin Routes (Protected)
- `GET /admin` - Admin dashboard
- `GET /admin/login` - Login page
- `POST /api/admin/login` - Login endpoint
- `POST /api/admin/logout` - Logout endpoint
- `POST /api/admin/video` - Create new video
- `DELETE /api/admin/video/[id]/delete` - Delete video
- `POST /api/admin/video/[id]/retry` - Retry failed download
- `POST /api/admin/post/[id]/publish` - Publish post to fediverse
- `POST /api/admin/post/[id]/unpublish` - Unpublish post

## Security Considerations

### Authentication
- Admin password stored as bcrypt hash (cost factor 10)
- Session-based authentication via NextAuth
- Protected admin routes via middleware
- Automatic session expiration and refresh

### OAuth Token Security ✅ **ENHANCED**
- **24-Hour Expiration** - All OAuth tokens expire 24 hours after creation
- **Automatic Cleanup** - Expired tokens rejected and deleted on use
- **Manual Revocation** - Users can logout to immediately delete tokens
- **Secure Storage** - Tokens stored in database, never exposed to client
- **HTTP-Only Cookies** - Session cookies with 24-hour lifetime
- **Cleanup Script** - `pnpm cleanup-tokens` removes expired tokens
- **Cron Recommendation** - Run cleanup daily at 2 AM

### Rate Limiting ✅ **IMPLEMENTED**
- **Comment Posting** - 10 comments per 15 minutes per user
- **In-Memory Tracking** - Resets on server restart
- **429 Status** - Returns Retry-After header when limit exceeded
- **Configuration** - Adjustable in `util/rateLimit.ts`

### Content Sanitization ✅ **IMPLEMENTED**
- **DOMPurify** - Whitelist-based HTML sanitization
- **XSS Prevention** - Prevents malicious federated content
- **Allowed Tags** - p, br, a, strong, em, b, i, u, span, ul, ol, li, blockquote, code, pre
- **Allowed Attributes** - href, rel, class, target only
- **Applied Everywhere** - All federated comment HTML sanitized

### Video Downloads
- URL validation for YouTube domains only
- File path sanitization to prevent directory traversal
- Disk space checks before downloads
- Rate limiting recommended for production

### Federation Security
- Signature verification via Fedify (5-minute time window)
- HTTP signature validation for incoming activities
- HTTPS required for production federation
- Content sanitization for remote posts

### Database Security
- Foreign key constraints enabled
- Prepared statements prevent SQL injection
- Transaction wrapping for data integrity
- Regular database backups recommended

### Security Best Practices
1. **Run token cleanup daily**: `0 2 * * * cd /path/to/app && pnpm cleanup-tokens`
2. **Monitor rate limits**: Check logs for 429 errors indicating abuse
3. **Review token usage**: Use database queries to audit active tokens
4. **Keep dependencies updated**: Especially DOMPurify and Fedify
5. **Enable HTTPS**: Required for OAuth and federation security
6. **Backup database regularly**: Includes sensitive OAuth app credentials

## Testing Instructions

### Manual Testing Workflow

1. **Test Video Upload**
   - Login to admin dashboard
   - Submit a YouTube URL
   - Verify status updates (pending → downloading → processing → ready)
   - Check video metadata extraction
   - Verify thumbnail, chapters, and subtitles

2. **Test Video Player**
   - Navigate to video page
   - Test playback controls
   - Verify subtitle tracks work
   - Test chapter navigation
   - Check responsive design on mobile

3. **Test Federation**
   - Publish a post from admin dashboard
   - Verify post appears in outbox
   - Check post federates to followers
   - Test follow/unfollow from remote servers
   - Verify video attachments in federated posts

4. **Test Authentication**
   - Test login with correct credentials
   - Test login with incorrect credentials
   - Verify protected routes redirect
   - Test session persistence
   - Test logout functionality

### Common Test URLs

- Homepage: `http://localhost:4000/`
- Admin login: `http://localhost:4000/admin/login`
- Admin dashboard: `http://localhost:4000/admin`
- Video page: `http://localhost:4000/video/1`
- Actor profile: `http://localhost:4000/users/{username}`
- Outbox: `http://localhost:4000/users/{username}/outbox`

## Deployment Considerations

### Production Requirements
- **HTTPS**: Required for ActivityPub federation
- **Domain**: Publicly accessible domain name
- **yt-dlp**: Installed system binary (not bundled Node package)
- **Storage**: Adequate disk space for video files
- **Memory**: Sufficient RAM for video processing
- **Database**: Persistent SQLite file or migrate to PostgreSQL

### Production Checklist
- [ ] Replace MemoryKvStore with persistent KV (Redis/PostgreSQL)
- [ ] Set up proper error monitoring (Sentry, etc.)
- [ ] Implement rate limiting for video downloads
- [ ] Configure proper CORS and security headers
- [ ] Set up automated backups for database and videos
- [ ] Configure reverse proxy (nginx/Caddy) for video streaming
- [ ] Enable CDN for video delivery (optional)
- [ ] Set up monitoring for disk space and video processing
- [ ] Implement proper logging with log rotation
- [ ] Configure systemd service for auto-restart

### Reverse Proxy Configuration

**nginx example:**
```nginx
location /api/video/ {
  proxy_pass http://localhost:4000;
  proxy_buffering off;
  proxy_request_buffering off;
  proxy_http_version 1.1;
  # Enable range requests for video seeking
  proxy_set_header Range $http_range;
  proxy_set_header If-Range $http_if_range;
}
```

## Common Patterns

### Server Actions Pattern
```typescript
"use server";

import { auth } from "@/auth";

export async function protectedAction() {
  const session = await auth();
  if (!session) {
    throw new Error("Unauthorized");
  }
  // Perform action
}
```

### Video Streaming Pattern
```typescript
// app/api/video/[id]/route.ts
export async function GET(req: Request) {
  const range = req.headers.get("range");
  // Implement proper range request handling
  return new Response(stream, {
    status: range ? 206 : 200,
    headers: {
      "Content-Type": "video/mp4",
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
    }
  });
}
```

### Database Transaction Pattern
```typescript
import { db } from "@/util/database";

const result = db.transaction(() => {
  const videoResult = videoQueries.insert.run({ /* ... */ });
  const videoId = videoResult.lastInsertRowid;
  
  postQueries.insert.run({ video_id: videoId, /* ... */ });
  
  return videoId;
})();
```

## File Naming Conventions
- Use kebab-case for directories and configuration files
- Use camelCase for TypeScript files and components
- Use PascalCase for React component files
- Use descriptive names that reflect component purpose
- Database migrations: `YYYY-MM-DD-description.sql` format

## Common Pitfalls

### Video Download Issues
- **Problem**: yt-dlp fails with age-restricted videos
  - **Solution**: Set `YT_DLP_COOKIES_BROWSER` environment variable
- **Problem**: Download gets stuck
  - **Solution**: Run `node scripts/reset-stuck-video.js <id>`
- **Problem**: Out of disk space
  - **Solution**: Monitor disk usage, clean up old videos

### Federation Issues
- **Problem**: Posts not federating
  - **Solution**: Check HTTPS is enabled, verify SERVER_DOMAIN is correct
- **Problem**: Followers not syncing
  - **Solution**: Check inbox handler, verify signature validation
- **Problem**: Instance actor not found
  - **Solution**: Ensure INSTANCE_ACTOR matches SERVER_DOMAIN

### Performance Issues
- **Problem**: Video uploads slow
  - **Solution**: Use faster yt-dlp binary, check network speed
- **Problem**: Database queries slow
  - **Solution**: Add indexes, consider PostgreSQL for production
- **Problem**: Video streaming buffering
  - **Solution**: Configure reverse proxy buffering, check disk I/O

## Resources

- **Fedify Documentation**: https://fedify.dev/
- **ActivityPub Spec**: https://www.w3.org/TR/activitypub/
- **Vidstack Documentation**: https://vidstack.io/
- **yt-dlp**: https://github.com/yt-dlp/yt-dlp
- **NextAuth.js**: https://next-auth.js.org/
- **shadcn/ui**: https://ui.shadcn.com/

## Support and Debugging

### Enable Debug Logging
```typescript
// Add to federation.ts for detailed ActivityPub logs
export const federation = createFederation<void>({
  kv,
  signatureTimeWindow: { minutes: 5 },
  logger: {
    debug: console.debug,
    info: console.info,
    warn: console.warn,
    error: console.error,
  }
});
```

### Check Video Processing Status
```bash
sqlite3 data/app.db "SELECT id, youtube_id, status, error_message FROM videos WHERE status = 'error';"
```

### Monitor Federation Activity
```bash
# Check outbox
curl https://your-domain.com/users/username/outbox

# Check actor profile
curl https://your-domain.com/users/username
```

## Collaboration Notes

- **Package manager**: Use `pnpm`. Avoid generating `package-lock.json` or `yarn.lock`.
- **Large artifacts**: Never commit `data/app.db`, anything under `videos/`, or downloaded media.
- **Tooling**: Run `pnpm lint` before opening a PR that changes TypeScript/TSX files.
- **Commits**: Prefer imperative messages (e.g., `Add video retry handler`). Group larger work into focused commits.
- **Docs**: Update this `AGENTS.md` whenever workflows, scripts, or env requirements change.
- **Secrets**: Redact or mock real credentials in examples. Use `.env.local` for local-only overrides.

## Remember
- This is a **single-user** ActivityPub server (one bot account)
- Videos are **downloaded and self-hosted** (not proxied from YouTube)
- Always **test federation** with real ActivityPub servers during development
- **HTTPS is required** for production federation
- Consider **disk space management** for video storage
- Implement **proper error handling** for yt-dlp failures
- **Database backups** are critical (videos + metadata)
