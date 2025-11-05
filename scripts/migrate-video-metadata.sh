#!/bin/bash

# Migration script for adding video metadata columns
# Run this script from the project root directory

DB_PATH="data/app.db"

echo "Starting database migration..."

# Check if database exists
if [ ! -f "$DB_PATH" ]; then
    echo "Error: Database not found at $DB_PATH"
    exit 1
fi

# Add new columns
echo "Adding uploader column..."
sqlite3 "$DB_PATH" "ALTER TABLE videos ADD COLUMN uploader TEXT;" 2>/dev/null || echo "  Column may already exist, skipping..."

echo "Adding channel column..."
sqlite3 "$DB_PATH" "ALTER TABLE videos ADD COLUMN channel TEXT;" 2>/dev/null || echo "  Column may already exist, skipping..."

echo "Adding upload_date column..."
sqlite3 "$DB_PATH" "ALTER TABLE videos ADD COLUMN upload_date TEXT;" 2>/dev/null || echo "  Column may already exist, skipping..."

# Clean up old post content format
echo "Cleaning up post content..."
sqlite3 "$DB_PATH" <<EOF
UPDATE posts 
SET content = (
    SELECT title 
    FROM videos 
    WHERE videos.id = posts.video_id
)
WHERE content LIKE 'Check out this video:%';
EOF

echo "Migration complete!"

# Show updated schema
echo -e "\nUpdated videos table schema:"
sqlite3 "$DB_PATH" ".schema videos"

# Show any remaining posts that might need manual review
echo -e "\nPosts updated:"
sqlite3 "$DB_PATH" "SELECT COUNT(*) FROM posts WHERE content NOT LIKE 'Check out this video:%';"
