# YouTube on Fediverse

A single-user ActivityPub server for federating YouTube videos. Downloads videos via [yt-dlp](https://github.com/yt-dlp/yt-dlp), hosts them on [Cloudflare Stream](https://www.cloudflare.com/developer-platform/products/cloudflare-stream/), and federates posts across the fediverse.

**Note:**

- This is not like [Invidious](https://invidious.io/), which forwards video chunks from YouTube.
- Video streaming/hosting is not through YouTube, but by re-hosting videos on Cloudflare Stream.
- This does not automatically mirror all YouTube content, only videos you individually add in the admin dashboard.

❌ Video mirroring based on YouTube subscriptions, and multi-user support are not goals on this project. Due to high video hosting costs, this project is not intended to replace Invidious or YouTube.

❤️ This project is only meant as a personal server for sharing your favorite YouTube videos on the fediverse.

## Screenshots

Video player:
![Screenshot of video player.](./screenshots/screenshot-player.webp)
Fediverse comments:
![Screenshot of comment section showing a reply from the fediverse and instructions for how to comment.](./screenshots/screenshot-comments.webp)
Admin dashboard:
![Screenshot of admin dashboard for managing video posts.](./screenshots/screenshot-admin.webp)
Admin profile settings:
![Screenshot of admin profile settings for updating the user's name, bio and avatar.](./screenshots/screenshot-admin-profile.webp)
The federated post showing on Mastodon:
![Screenshot of mastodon showing the post.](./screenshots/screenshot-mastodon.webp)

The screenshot above shows the video embedded in the Mastodon post, so users do not need to leave Mastodon to watch the video. However, due to Mastodon's video size limits, bigger videos will not be embedded.

## Stack

- **Federation:**
  - [Fedify](https://fedify.dev/) - It makes the complexities of ActivityPub much easier to manage.
- **Web Server:**
  - [Next.js](https://nextjs.org/) with [ShadCN](https://www.shadcn.io/) components and [Tailwind CSS](https://tailwindcss.com/) - which together make building a complex web app fast and easy.
- **Database:**
  - [Cloudflare D1 (SQLite)](https://developers.cloudflare.com/d1/) - SQLite chosen for simplicity, and D1 just makes hosting easier.
- **Videos:**
  - [Cloudflare Stream](https://www.cloudflare.com/developer-platform/products/cloudflare-stream/) - Video hosting is pretty complicated and annoying, Stream makes it relatively easy. [Mux](https://mux.com/) is another option, but keeping everything on Cloudflare simplifies things.
- **Storage:**
  - [Cloudflare R2](https://www.cloudflare.com/developer-platform/products/r2/) - For static assets like avatars. Not used much though.
- **YouTube Downloads:**
  - [yt-dlp](https://github.com/yt-dlp/yt-dlp) - basically the go-to tool for downloading YouTube videos.
- **Video Player:**
  - [Vidstack](https://vidstack.io/) - a modern, modular video player.
- **Authentication:**
  - [NextAuth v5](https://next-auth.js.org/) - for admin authentication.

Cloudflare stream also offers an MP4 download URL for embedding the video in toots. Mastodon does not yet support HLS/DASH streaming.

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
