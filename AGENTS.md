# AGENTS.md - YouTube on Fediverse

## Project Overview

**YouTube on Fediverse** is a federated video sharing platform that allows you to post YouTube videos from a single-user ActivityPub server. Videos are downloaded using yt-dlp, uploaded to **Cloudflare Stream** for hosting, and streamed to fediverse users via Cloudflare's global CDN.

**Current Status**: Functional single-user video federation server with admin dashboard, Cloudflare Stream integration, ActivityPub federation via Fedify, and federated comments with Mastodon OAuth.

**Key Resources**:
- Fedify Documentation: https://fedify.dev/manual/federation
- Vidstack Player: https://vidstack.io/docs/player/components/core/player/?styling=tailwind-css

## Technology Stack

### Core
- **Next.js 15** (App Router), **React 19 RC**, **TypeScript**, **Tailwind CSS v3**, **Biome** (linting/formatting)

### Key Libraries
- **@fedify/fedify** - ActivityPub protocol implementation
- **youtube-dl-exec** - YouTube video downloading via yt-dlp
- **cloudflare** - Stream API for video hosting and R2 for static assets
- **@vidstack/react** - Video player with HLS/DASH, subtitles, chapters
- **next-auth v5** - Session-based admin authentication
- **shadcn/ui + Radix UI** - Accessible UI components

## Architecture

### Key Directories
- **app/** - Next.js App Router pages and API routes
  - `[fedify]/` - ActivityPub federation endpoints (required by spec)
  - `admin/` - Admin dashboard (protected by NextAuth, uses server actions)
  - `api/` - Minimal API routes (OAuth callbacks, video streaming, NextAuth)
  - `watch/[id]/` - Public video pages with Vidstack player
- **util/** - Server utilities (database, federation, video processing, auth, **server actions**)
- **components/** - React components (UI library + custom components)
- **scripts/** - Admin utilities (password generation, migrations, cleanup)
- **public/** - Static assets (SVG illustrations)

### Database Schema (SQLite)
- **users** - Single user config (username, display_name, bio, avatar, banner)
- **videos** - Video metadata (youtube_url, title, description, status, duration, cloudflare_stream_id)
- **posts** - ActivityPub posts linked to videos (content, published_at, ap_id)
- **followers** - Follower relationships (follower_uri, followed_at)
- **chapters** - Video chapters (video_id, title, start_time, end_time)
- **subtitles** - Video subtitles (video_id, language, file_path, is_auto_generated)
- **replies** - Federated comments (post_id, ap_id, actor info, content, published_at)
- **oauth_apps** - Mastodon OAuth clients (instance_url, client_id, client_secret)
- **oauth_tokens** - User OAuth tokens (oauth_app_id, access_token, expires_at)

### Video Processing Pipeline
1. Admin submits YouTube URL → video record created (status: "pending")
2. yt-dlp downloads video temporarily + extracts metadata (title, description, thumbnail, duration, chapters, subtitles)
3. Video uploaded to Cloudflare Stream via direct upload API
4. Status updates: pending → downloading → processing → ready
5. Temporary local file deleted after successful upload
6. Post created and linked to video
7. Admin publishes post to federate via ActivityPub
8. Video streams to users via Cloudflare Stream HLS/DASH URLs

### ActivityPub Integration (Fedify)

**Key Concepts**:
- Single-user server with instance actor for identification
- Auto-accept all follow requests
- Handle incoming Create activities (replies/comments) and store in database
- Outbox serves published posts as ActivityPub Create activities
- Posts federate with Note objects + Video attachments
- See `util/federation.ts` for implementation

**Important Patterns**:
- Always pass `{ documentLoader }` to async Fedify methods
- Use `instanceof` checks for ActivityPub vocabulary objects (Note, Follow, etc.)
- Handle Follow → auto-send Accept response
- Handle Create → check for `inReplyTo` to identify comments
- Handle Undo → process unfollows

### Server Actions vs API Routes

**Server Actions** (in `util/`):
- **Admin Operations**: Video creation, deletion, retry, publish/unpublish (in `videoActions.ts`)
- **Comments**: Fetching comments for display (in `commentActions.ts`)
- **Benefits**: Better security (automatic CSRF protection), type safety, simpler code, automatic revalidation

**API Routes** (in `app/api/`):
- **OAuth**: Mastodon OAuth callbacks and registration (require external redirects)
- **Comment Posting**: `/api/comments/[videoId]/post` (complex OAuth flow, rate limiting)
- **NextAuth**: `/api/auth/[...nextauth]` (required by NextAuth)
- **Federation**: `app/[fedify]/` - ActivityPub endpoints (required by ActivityPub spec)

**When to Use**:
- Use **server actions** for all admin operations and data fetching
- Use **API routes** only when required (OAuth callbacks, external access, streaming)

### Fediverse Comments System

**Features**: View federated replies, Mastodon OAuth login, post comments directly, 24-hour token expiration, rate limiting, HTML sanitization

**Flow**:
1. **Receiving** - Inbox handler catches Create activities with `inReplyTo`, stores in `replies` table, sanitizes HTML
2. **Posting** - User logs in via Mastodon OAuth, app registers dynamically with their instance, posts comments as ActivityPub replies
3. **Security** - Tokens expire after 24 hours, rate limited (10 comments per 15 min), DOMPurify sanitization, HTTP-only cookies

**Cleanup**: Run `pnpm cleanup-tokens` daily (recommended: cron at 2 AM)

### Authentication
- **Admin**: NextAuth v5 with bcrypt hashed passwords, session-based, protected routes via middleware
- **User Comments**: Mastodon OAuth with dynamic app registration per instance

## Development Guidelines

### Code Style
- **TypeScript** strict mode, **Biome** formatting (double quotes, 2-space indent)
- Functional components with hooks, proper async/await
- Server Components by default, `"use client"` only when needed
- Tailwind CSS utilities, CSS custom properties in `globals.css`

### Key Patterns
- **Server Actions**: Admin operations (create, delete, retry, publish) use server actions in `util/videoActions.ts` and `util/commentActions.ts` for better security and type safety
- **Database**: Use prepared statements from `util/databaseD1.ts`, wrap multi-step ops in transactions
- **Video Downloads**: Always try-catch, update status to "error" on failure, provide retry functionality
- **ActivityPub**: Pass `{ documentLoader }` to Fedify methods, use `instanceof` checks for vocab objects
- **Error Handling**: Graceful failures, user-friendly messages, proper status updates

## Commands

- `pnpm dev` - Development server (port 4000)
- `pnpm build` / `pnpm start` - Production build and server
- `pnpm lint` - Biome linting and formatting
- `pnpm generate-password` - Generate admin password hash
- `pnpm cleanup-tokens` - Remove expired OAuth tokens (run daily)
- `node scripts/reset-stuck-video.js <id>` - Reset failed video download
- `pnpm migrate-avatars-to-r2` - Migrate avatars to Cloudflare R2
- `pnpm migrate-captions-to-stream` - Migrate subtitles to Cloudflare Stream

## Environment Variables

### Required
```env
SERVER_DOMAIN=your-domain.com
CLOUDFLARE_ACCOUNT_ID=<account-id>
CLOUDFLARE_API_TOKEN=<api-token>  # Needs Stream, D1, R2 permissions
CLOUDFLARE_R2_BUCKET_NAME=yt-on-fedi-assets
ADMIN_PASSWORD_HASH=<bcrypt-hash>  # Use pnpm generate-password
NEXTAUTH_SECRET=<random-secret>
NEXTAUTH_URL=https://your-domain.com
```

### Optional
```env
DATABASE_PATH=/path/to/app.db
TEMP_VIDEOS_DIRECTORY=/path/to/temp/videos
SUBTITLES_DIRECTORY=/path/to/subtitles
YT_DLP_PATH=/usr/bin/yt-dlp
YT_DLP_COOKIES_BROWSER=firefox  # For age-restricted videos
CLOUDFLARE_R2_PUBLIC_URL=https://assets.your-domain.com
DISPLAY_NAME="My Video Bot"
BIO="Sharing videos on the fediverse"
D1_MAX_RETRIES=3  # Max retries for D1 API timeout errors (default: 3)
D1_INITIAL_DELAY_MS=1000  # Initial retry delay in ms (default: 1000)
D1_DEBUG=true  # Enable D1 debug logging
```

### Cloudflare Setup
1. Get Account ID from https://dash.cloudflare.com/
2. Create API token with permissions: Stream Write/Read + R2 Write/Read
3. Create R2 bucket (or let app auto-create)
4. (Optional) Configure custom domain for R2 bucket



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

### Database (D1) Issues ✅ **FIXED**
- **Problem**: D1 API timeout errors (429 status)
  - **Solution**: Automatic retry with exponential backoff (default: 3 retries)
  - **Configuration**: Adjust `D1_MAX_RETRIES` and `D1_INITIAL_DELAY_MS` env vars
  - **Debug**: Enable `D1_DEBUG=true` to see retry attempts
- **Problem**: Transient database connection failures
  - **Solution**: Retries automatically handle 429, 502, 503, 504 errors
  - **Fallback**: If retries exhausted, error message advises user to try again

### Performance Issues
- **Problem**: Video uploads slow
  - **Solution**: Use faster yt-dlp binary, check network speed
- **Problem**: Database queries slow
  - **Solution**: Add indexes, monitor D1 performance metrics
- **Problem**: Video streaming buffering
  - **Solution**: Configure reverse proxy buffering, check disk I/O



## Collaboration Notes

- **Package manager**: Use `pnpm`. Avoid generating `package-lock.json` or `yarn.lock`.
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
