# Database Migration - Video Metadata

## Changes

Added new columns to the `videos` table to store YouTube creator information:
- `uploader` (TEXT) - YouTube uploader name
- `channel` (TEXT) - YouTube channel name  
- `upload_date` (TEXT) - Original YouTube upload date

Added new query to `posts` table:
- `updateContent` - Updates post content after video metadata is fetched

## Migration for Existing Databases

If you have an existing database, you'll need to add these columns:

```sql
ALTER TABLE videos ADD COLUMN uploader TEXT;
ALTER TABLE videos ADD COLUMN channel TEXT;
ALTER TABLE videos ADD COLUMN upload_date TEXT;
```

## Automatic Migration

The database schema is automatically created/updated when the app starts via `initDatabase()` in `util/database.ts`. However, SQLite's `CREATE TABLE IF NOT EXISTS` won't add new columns to existing tables.

### Option 1: Fresh Start (Development)
Delete your `data/app.db` file and restart the app. The database will be recreated with the new schema.

### Option 2: Manual Migration (Production)
Run the SQL commands above using a SQLite client or add them to a migration script.

## Post Content Changes

The post content behavior has changed:
- Previously: `"Check out this video: Processing..."` then `"Check out this video: [Video Title]"`
- Now: Empty string initially, then updated to just the video title (or custom content if provided)

This provides a cleaner experience where the post content is simply the video title, matching YouTube's style.
