# YouTube on Fediverse

A federated video sharing platform that allows you to post YouTube videos from a single-user ActivityPub server. Videos are downloaded using yt-dlp and served locally, allowing fediverse users to watch them without visiting YouTube.

## Features

- **Admin Dashboard**: Easy interface to add videos by entering YouTube URLs
- **Video Processing**: Automatic download and conversion using yt-dlp  
- **Local Streaming**: Videos are served from your server with proper range request support
- **ActivityPub Integration**: Posts federate across the fediverse via Fedify
- **Single-User Server**: One bot account that posts all videos
- **Authentication**: Secure admin access with bcrypt password hashing
- **Responsive Design**: Works great on mobile and desktop

## Quick Start

```bash
# Install dependencies
pnpm install

# Set up environment
cp .env.example .env.local
# Edit .env.local with your settings

# Generate admin password hash
node -e "const bcrypt = require('bcrypt'); bcrypt.hash('your-password', 10).then(console.log);"

# Run development server
pnpm dev
```

Then visit `http://localhost:4000/admin/login`

## Documentation

See the full README-NEW.md for detailed setup, deployment, and usage instructions.
