# Comments Feature Migration

## Overview
This migration adds support for fediverse comments and Mastodon OAuth authentication.

## What's Added
- **replies** table - Stores comments/replies from the fediverse
- **oauth_apps** table - Stores OAuth client credentials for Mastodon instances
- **oauth_tokens** table - Stores user access tokens for posting comments

## Running the Migration

### Local Development (D1 local)
```bash
wrangler d1 execute <YOUR_DATABASE_NAME> --file=migrations/0001_add_comments_oauth.sql --local
```

### Production (D1 remote)
```bash
wrangler d1 execute <YOUR_DATABASE_NAME> --file=migrations/0001_add_comments_oauth.sql --remote
```

### Alternative: Manual SQL
If you prefer to run the SQL manually, copy the contents of `0001_add_comments_oauth.sql` and execute it in your D1 database console.

## Verification
After running the migration, verify the tables were created:

```bash
# Local
wrangler d1 execute <YOUR_DATABASE_NAME> --command="SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%oauth%' OR name='replies'" --local

# Remote
wrangler d1 execute <YOUR_DATABASE_NAME> --command="SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%oauth%' OR name='replies'" --remote
```

You should see:
- replies
- oauth_apps
- oauth_tokens

## Rollback (if needed)
To remove these tables:

```sql
DROP TABLE IF EXISTS oauth_tokens;
DROP TABLE IF EXISTS oauth_apps;
DROP TABLE IF EXISTS replies;
DROP INDEX IF EXISTS idx_replies_post_id;
DROP INDEX IF EXISTS idx_replies_ap_id;
DROP INDEX IF EXISTS idx_oauth_tokens_instance;
```

## Next Steps
After running the migration:
1. Restart your development server
2. Navigate to a video page
3. Try the "Login with Mastodon" button
4. Post a test comment

The API endpoints should now work correctly!
