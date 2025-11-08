# Coolify Deployment Quick Start

This guide covers deploying **YouTube on Fediverse** to Coolify using Nixpacks.

## Prerequisites

- Coolify instance with Docker support
- Git repository (Codeberg, GitHub, GitLab, etc.)
- Cloudflare account with Stream and R2 access
- Domain name pointing to your Coolify server

## Step 1: Prepare Repository

Ensure these files are committed to your repository:
- ✅ `nixpacks.toml` - Nixpacks configuration
- ✅ `Dockerfile` - Fallback Docker configuration
- ✅ `.dockerignore` - Optimizes build size
- ✅ `next.config.ts` - Configured with `output: "standalone"`

## Step 2: Create New Application in Coolify

1. **Go to Coolify Dashboard** → Resources → New Resource
2. **Select Application**
3. **Connect Git Repository**
   - Choose your Git provider (GitHub, GitLab, Codeberg, etc.)
   - Select the `yt-on-fedi` repository
   - Choose the branch to deploy (e.g., `main`)

## Step 3: Configure Build Settings

Coolify should auto-detect the Nixpacks configuration. Verify:

- **Build Pack**: Nixpacks (should be auto-selected)
- **Build Command**: Auto (uses `nixpacks.toml`)
- **Start Command**: Auto (uses `nixpacks.toml`)
- **Port**: 3000
- **Health Check Path**: `/`

## Step 4: Set Environment Variables

In Coolify's Environment Variables section, add:

### Required Variables

```env
SERVER_DOMAIN=your-domain.com
NEXTAUTH_URL=https://your-domain.com
NEXTAUTH_SECRET=<generate-random-secret>
CLOUDFLARE_ACCOUNT_ID=<your-account-id>
CLOUDFLARE_API_TOKEN=<your-api-token>
CLOUDFLARE_R2_BUCKET_NAME=yt-on-fedi-assets
ADMIN_PASSWORD_HASH=<bcrypt-hash>
```

### Optional Variables

```env
CLOUDFLARE_R2_PUBLIC_URL=https://assets.your-domain.com
DATABASE_PATH=/app/data/app.db
TEMP_VIDEOS_DIRECTORY=/app/temp/videos
SUBTITLES_DIRECTORY=/app/public/subtitles
YT_DLP_PATH=/usr/bin/yt-dlp
YT_DLP_COOKIES_BROWSER=firefox
DISPLAY_NAME=My Video Bot
BIO=Sharing videos on the fediverse
```

### Generate Admin Password

Run locally before deploying:
```bash
pnpm install
pnpm generate-password
# Follow prompts, copy the hash to ADMIN_PASSWORD_HASH
```

### Generate NextAuth Secret

```bash
openssl rand -base64 32
```

## Step 5: Configure Persistent Storage

Add persistent volumes in Coolify:

| Source Path (Host) | Destination Path (Container) | Description |
|-------------------|----------------------------|-------------|
| `/data/yt-on-fedi/db` | `/app/data` | SQLite database |
| `/data/yt-on-fedi/temp` | `/app/temp` | Temp video downloads |
| `/data/yt-on-fedi/subtitles` | `/app/public/subtitles` | Subtitle files |

**Important**: Ensure the container user (UID 1001) has write permissions:

```bash
ssh your-coolify-server
mkdir -p /data/yt-on-fedi/{db,temp,subtitles}
chown -R 1001:1001 /data/yt-on-fedi
```

## Step 6: Configure Domain

1. **Set Custom Domain** in Coolify
   - Enter your domain (e.g., `watch.yourdomain.com`)
   - Enable **Force HTTPS** (required for ActivityPub federation)
   - Enable **Auto SSL** (Let's Encrypt)

2. **DNS Configuration**
   - Add A record pointing to your Coolify server IP
   - Wait for DNS propagation (can take up to 48 hours)

## Step 7: Deploy

1. Click **Deploy** in Coolify
2. Monitor build logs for errors
3. Wait for deployment to complete (usually 5-10 minutes)

## Step 8: Verify Deployment

### Test Application
1. Visit `https://your-domain.com`
2. Login to admin at `https://your-domain.com/admin`
3. Add a test video to verify yt-dlp works

### Test Federation
```bash
# Test from another server
fedify lookup https://your-domain.com/users/yourusername

# Or use curl
curl -H "Accept: application/activity+json" https://your-domain.com/users/yourusername
```

## Troubleshooting

### Build Fails: yt-dlp Not Found

Check `nixpacks.toml` includes:
```toml
[phases.setup]
aptPkgs = ['yt-dlp', 'python3', 'build-essential', 'ffmpeg']
```

**Solution**: Ensure file is committed to Git and pushed.

### Build Fails: Node Version Too Old

Verify `nixpacks.toml`:
```toml
[phases.setup]
nixPkgs = ['nodejs_20', 'corepack']
```

**Fallback**: If Nixpacks fails, Coolify can use the Dockerfile instead.

### Runtime: Database Permission Denied

**Problem**: Container can't write to `/app/data`

**Solution**:
```bash
ssh your-coolify-server
chown -R 1001:1001 /data/yt-on-fedi/db
```

### Runtime: Video Downloads Fail

**Problem**: yt-dlp not executing properly

**Debug**:
1. Check Coolify logs for yt-dlp error messages
2. Verify disk space: `df -h`
3. Test yt-dlp in container:
```bash
coolify exec your-app-name yt-dlp --version
```

### Federation Not Working

**Checklist**:
- [ ] HTTPS is enabled (required)
- [ ] `SERVER_DOMAIN` matches actual domain
- [ ] Port 443 is accessible from internet
- [ ] DNS points to correct server
- [ ] ActivityPub signatures are valid (check Fedify logs)

**Test**:
```bash
curl -H "Accept: application/activity+json" https://your-domain.com/.well-known/webfinger?resource=acct:yourusername@your-domain.com
```

### High Memory Usage

**Solution**: Add memory limit in Coolify settings:
- Set container memory limit: 2GB recommended
- Monitor with `docker stats`

## Post-Deployment Maintenance

### Daily Token Cleanup (Recommended)

Add a cron job in Coolify:

**Schedule**: Daily at 2 AM
**Command**: 
```bash
node scripts/cleanup-expired-tokens.js
```

Or run manually when needed via Coolify's Execute Command feature.

### Database Backups

Set up automated backups:

```bash
# Create backup script on host
cat > /usr/local/bin/backup-yt-on-fedi.sh <<'EOF'
#!/bin/bash
DATE=$(date +%Y%m%d)
BACKUP_DIR=/backups/yt-on-fedi
mkdir -p $BACKUP_DIR
cp /data/yt-on-fedi/db/app.db $BACKUP_DIR/app-$DATE.db
find $BACKUP_DIR -mtime +7 -delete  # Keep 7 days
EOF

chmod +x /usr/local/bin/backup-yt-on-fedi.sh

# Add to crontab
echo "0 3 * * * /usr/local/bin/backup-yt-on-fedi.sh" | crontab -
```

### Monitor Disk Usage

Videos are stored in Cloudflare Stream, but temporary files can accumulate:

```bash
# Check disk usage
du -sh /data/yt-on-fedi/*

# Clean up old temp files (older than 7 days)
find /data/yt-on-fedi/temp -type f -mtime +7 -delete
```

### Update Application

1. **Push changes** to Git repository
2. **Trigger redeploy** in Coolify (automatic on push if enabled)
3. **Monitor deployment** logs
4. **Verify** application still works after update

## Performance Optimization

### Coolify Settings
- **Build Cache**: Enable to speed up rebuilds
- **Health Checks**: Enable with path `/`
- **Auto Deploy**: Enable for automatic updates on Git push

### Reverse Proxy
Coolify's Traefik handles most optimization automatically, but you can:
- Enable compression in Traefik config
- Set appropriate cache headers
- Configure rate limiting

### Cloudflare
Put your domain behind Cloudflare for:
- DDoS protection
- Global CDN
- Additional caching
- Analytics

**Important**: Keep Cloudflare in DNS-only mode (gray cloud) or configure SSL properly to avoid certificate issues.

## Scaling

For high traffic:
1. **Upgrade server resources** (more RAM/CPU)
2. **Optimize database** (consider PostgreSQL)
3. **Use Redis** for session storage
4. **Separate worker** for video processing

## Getting Help

- **Coolify Docs**: https://coolify.io/docs
- **Nixpacks Docs**: https://nixpacks.com/docs
- **Fedify Docs**: https://fedify.dev/manual
- **Project Issues**: Check your repository's issue tracker

## Security Reminders

- ✅ Always use HTTPS (enforced by Coolify)
- ✅ Strong `NEXTAUTH_SECRET` and `ADMIN_PASSWORD_HASH`
- ✅ Restrict Cloudflare API token to minimum permissions
- ✅ Regular security updates (redeploy on dependency updates)
- ✅ Monitor logs for suspicious activity
- ✅ Regular database backups

---

**Ready to deploy?** Follow the steps above and you'll have your federated video server running on Coolify in minutes! 🚀
