# Deployment Guide

This project supports deployment via **Nixpacks** (Coolify) or **Docker** directly.

## Prerequisites

- Node.js 20+ runtime
- System dependencies: `yt-dlp`, `ffmpeg`, `python3`, `build-essential`
- Environment variables configured (see main README.md)

## Option 1: Nixpacks (Coolify/Railway)

The project includes a `nixpacks.toml` configuration file that automatically:
- Installs Node.js 20
- Installs system dependencies (yt-dlp, ffmpeg, build tools)
- Enables pnpm via corepack
- Builds the Next.js application
- Starts the production server

### Deployment Steps

1. **Push to Git repository** (Codeberg, GitHub, etc.)
2. **Connect to Coolify/Railway**
3. **Set environment variables** in the platform dashboard
4. **Deploy** - Nixpacks will automatically detect the configuration

### Required Environment Variables

```env
# Server Configuration
SERVER_DOMAIN=your-domain.com
NEXTAUTH_URL=https://your-domain.com
NEXTAUTH_SECRET=<random-secret>

# Cloudflare
CLOUDFLARE_ACCOUNT_ID=<account-id>
CLOUDFLARE_API_TOKEN=<api-token>
CLOUDFLARE_R2_BUCKET_NAME=yt-on-fedi-assets

# Admin Authentication
ADMIN_PASSWORD_HASH=<bcrypt-hash>

# Optional: Override defaults
DATABASE_PATH=/app/data/app.db
TEMP_VIDEOS_DIRECTORY=/app/temp/videos
SUBTITLES_DIRECTORY=/app/public/subtitles
YT_DLP_PATH=/usr/bin/yt-dlp
```

### Persistent Storage

Ensure the following directories are persistent volumes:
- `/app/data` - SQLite database
- `/app/temp/videos` - Temporary video downloads
- `/app/public/subtitles` - Subtitle files (if not using Cloudflare Stream)

## Option 2: Docker

The project includes a multi-stage `Dockerfile` optimized for Next.js standalone output.

### Build and Run

```bash
# Build the image
docker build -t yt-on-fedi .

# Run the container
docker run -d \
  --name yt-on-fedi \
  -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  -v $(pwd)/temp:/app/temp \
  -v $(pwd)/public/subtitles:/app/public/subtitles \
  --env-file .env \
  yt-on-fedi
```

### Docker Compose

```yaml
version: '3.8'

services:
  app:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data
      - ./temp:/app/temp
      - ./public/subtitles:/app/public/subtitles
    env_file:
      - .env
    restart: unless-stopped
    environment:
      - NODE_ENV=production
      - NEXT_TELEMETRY_DISABLED=1
```

### Volume Management

The Docker setup creates the following directories:
- `/app/data` - SQLite database (must be persistent)
- `/app/temp/videos` - Temporary video downloads (can be ephemeral)
- `/app/public/subtitles` - Subtitle files (persistent if not using Cloudflare Stream)

Ensure proper permissions:
```bash
mkdir -p data temp/videos public/subtitles
chown -R 1001:1001 data temp public/subtitles
```

## Next.js Configuration

The `next.config.ts` has been updated with `output: "standalone"` to enable optimized production builds. This creates a minimal standalone server that includes only the necessary dependencies.

### What This Means

- ✅ Smaller Docker images (~150MB vs ~500MB)
- ✅ Faster startup times
- ✅ Only production dependencies included
- ✅ Better security (fewer packages)

## Troubleshooting

### yt-dlp Not Found

If you see errors about `yt-dlp` not being available:

**Nixpacks**: Ensure `aptPkgs = ['yt-dlp']` is in `nixpacks.toml`
**Docker**: The Dockerfile installs it via `apk add yt-dlp`

You can verify installation:
```bash
docker exec -it yt-on-fedi yt-dlp --version
```

### Database Permission Issues

If the database can't be created or written:

```bash
# Ensure the data directory is writable by the nextjs user (UID 1001)
chown -R 1001:1001 data
```

### Native Dependencies (bcrypt) Build Failures

The setup includes build tools:
- **Nixpacks**: `aptPkgs = ['build-essential']`
- **Docker**: `python3 make g++` in deps stage

If bcrypt fails to build, ensure these are installed.

### Video Downloads Failing

1. Check yt-dlp is installed and accessible
2. Verify disk space in temp directory
3. For age-restricted videos, set `YT_DLP_COOKIES_BROWSER` env var
4. Check logs for detailed yt-dlp error messages

### Port Conflicts

The app runs on port 3000 by default. To change:

**Nixpacks**: Set `PORT` environment variable in platform dashboard
**Docker**: Map to different host port: `-p 8080:3000`

## Performance Optimization

### Recommended Settings

```env
# Enable caching
NEXT_CACHE_HANDLER=filesystem

# Set appropriate memory limits for Node
NODE_OPTIONS="--max-old-space-size=2048"
```

### Reverse Proxy (Nginx/Caddy)

Configure your reverse proxy to:
1. Enable gzip/brotli compression
2. Set appropriate cache headers for static assets
3. Buffer large video uploads
4. Enable HTTP/2

Example Nginx config:
```nginx
server {
    listen 443 ssl http2;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # Increase buffer sizes for large uploads
        client_max_body_size 2G;
        proxy_buffering off;
    }
}
```

## Monitoring

### Health Check Endpoint

The app responds to health checks at:
```
GET /api/health
```

### Docker Health Check

Add to `docker-compose.yml`:
```yaml
healthcheck:
  test: ["CMD", "wget", "--quiet", "--tries=1", "--spider", "http://localhost:3000/"]
  interval: 30s
  timeout: 10s
  retries: 3
  start_period: 40s
```

## Scaling Considerations

This is a **single-user ActivityPub server**. For high-traffic scenarios:

1. **Cloudflare Stream** handles video CDN and transcoding
2. **SQLite** works well for single-user (consider PostgreSQL for multi-user)
3. **Stateless design** allows horizontal scaling with shared storage
4. **Background jobs** (video processing) should run in separate worker containers

## Security Checklist

- [ ] HTTPS enabled (required for ActivityPub federation)
- [ ] `NEXTAUTH_SECRET` is a strong random value
- [ ] `ADMIN_PASSWORD_HASH` uses bcrypt with cost factor 10+
- [ ] Cloudflare API token has minimal permissions (Stream + R2 only)
- [ ] Database file is not publicly accessible
- [ ] Environment variables are not committed to Git
- [ ] Regular backups of SQLite database
- [ ] OAuth token cleanup cron job running daily

## Backup Strategy

### Database Backup

```bash
# Manual backup
docker exec yt-on-fedi sqlite3 /app/data/app.db ".backup /app/data/backup.db"

# Automated daily backup (cron)
0 2 * * * docker exec yt-on-fedi sqlite3 /app/data/app.db ".backup /app/data/backup-$(date +\%Y\%m\%d).db"
```

### Full Backup

```bash
# Backup entire data directory
tar -czf backup-$(date +%Y%m%d).tar.gz data/
```

## Migration from Development

1. **Export data**: Backup `data/app.db`
2. **Configure environment**: Set production env vars
3. **Deploy**: Use Nixpacks or Docker
4. **Restore data**: Copy database to persistent volume
5. **Verify**: Check admin login, video streaming, federation

## Support

For deployment issues:
1. Check container logs: `docker logs yt-on-fedi`
2. Verify environment variables are set correctly
3. Ensure persistent volumes are mounted
4. Test yt-dlp availability: `docker exec yt-on-fedi yt-dlp --version`
5. Check Next.js build output for errors
