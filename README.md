# YouTube on Fediverse

A single-user ActivityPub server for federating YouTube videos. Downloads videos via yt-dlp, hosts them on Cloudflare Stream, and federates posts across the fediverse.

## Stack

- **Next.js 15** (App Router), **React 19**, **TypeScript**, **Tailwind CSS**
- **Fedify** - ActivityPub federation
- **Cloudflare Stream** - Video hosting and streaming
- **Cloudflare D1** - SQLite database
- **Cloudflare R2** - Static asset storage
- **yt-dlp** - YouTube video downloads
- **Vidstack** - Video player with HLS/DASH
- **NextAuth v5** - Admin authentication
- **Mastodon OAuth** - Federated comments

## Features

- Admin dashboard for adding YouTube videos
- Automatic video download, metadata extraction, and Cloudflare Stream upload
- ActivityPub federation (auto-accept follows, federate posts with Video attachments)
- Federated comments (view replies, Mastodon OAuth login to post)
- Chapter markers and subtitle support
- Rate limiting and HTML sanitization for security

## Setup

```bash
# Install dependencies
pnpm install

# Generate admin password hash
pnpm generate-password

# Configure environment variables (see below)
cp .env.example .env.local

# Initialize D1 database
pnpm init-db

# Run development server
pnpm dev
```

Visit `http://localhost:4000/admin/login`

## Required Environment Variables

```env
SERVER_DOMAIN=your-domain.com
CLOUDFLARE_ACCOUNT_ID=<account-id>
CLOUDFLARE_API_TOKEN=<api-token>  # Needs Stream, D1, R2 permissions
CLOUDFLARE_R2_BUCKET_NAME=yt-on-fedi-assets
ADMIN_PASSWORD_HASH=<bcrypt-hash>
NEXTAUTH_SECRET=<random-secret>
NEXTAUTH_URL=https://your-domain.com
```

See `.env.example` for optional variables.

## Production Deployment

- HTTPS required for ActivityPub federation
- Set `NODE_ENV=production`
- Run `pnpm build && pnpm start`
- Set up daily cron: `pnpm cleanup-tokens` (removes expired OAuth tokens)

**Note:** Because the videos and database are on Cloudflare, it's perfectly okay run the local dev server for using the admin dashboard. And then just use the production server for the video player and federation capabilities.

## Documentation

- **AGENTS.md** - Comprehensive project documentation and architecture
- **FEDIVERSE-COMMENTS.md** - Federated comments system details
