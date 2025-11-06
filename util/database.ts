import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const DB_PATH =
  process.env.DATABASE_PATH || path.join(process.cwd(), "data", "app.db");

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(DB_PATH);

// Enable foreign keys
db.pragma("foreign_keys = ON");

export type VideoStatus =
  | "pending"
  | "downloading"
  | "processing"
  | "ready"
  | "error";

export interface Video {
  id: number;
  youtube_url: string;
  youtube_id: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  duration: number | null;
  uploader: string | null;
  channel: string | null;
  channel_id: string | null;
  channel_url: string | null;
  channel_avatar_url: string | null;
  upload_date: string | null;
  file_path: string | null;
  file_size: number | null;
  cloudflare_uid: string | null;
  cloudflare_playback_hls: string | null;
  cloudflare_playback_dash: string | null;
  cloudflare_thumbnail: string | null;
  status: VideoStatus;
  download_progress: number | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface Post {
  id: number;
  video_id: number;
  content: string;
  published_at: string | null;
  ap_id: string;
  ap_url: string;
  is_published: boolean;
  created_at: string;
}

export interface User {
  id: number;
  username: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface Follower {
  id: number;
  actor_id: string;
  inbox_url: string;
  shared_inbox_url: string | null;
  followed_at: string;
}

export interface Chapter {
  id: number;
  video_id: number;
  title: string;
  start_time: number;
  end_time: number;
  created_at: string;
}

export interface Subtitle {
  id: number;
  video_id: number;
  language: string;
  language_name: string;
  file_path: string;
  is_auto_generated: boolean;
  created_at: string;
}

export interface Reply {
  id: number;
  post_id: number;
  ap_id: string;
  actor_id: string;
  actor_username: string;
  actor_display_name: string;
  actor_avatar_url: string | null;
  actor_url: string;
  content: string;
  published_at: string;
  created_at: string;
}

export interface OAuthApp {
  id: number;
  instance_url: string;
  client_id: string;
  client_secret: string;
  created_at: string;
}

export interface OAuthToken {
  id: number;
  oauth_app_id: number;
  access_token: string;
  username: string;
  instance_url: string;
  created_at: string;
  expires_at: string | null;
}

// Initialize database schema
export function initDatabase() {
  // Users table (single user system)
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      bio TEXT,
      avatar_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // Videos table
  db.exec(`
    CREATE TABLE IF NOT EXISTS videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      youtube_url TEXT NOT NULL,
      youtube_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT,
      thumbnail_url TEXT,
      duration INTEGER,
      uploader TEXT,
      channel TEXT,
      upload_date TEXT,
      file_path TEXT,
      file_size INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      download_progress INTEGER,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // Migration: Add download_progress column if it doesn't exist
  try {
    db.exec(`
      ALTER TABLE videos ADD COLUMN download_progress INTEGER
    `);
    console.log("✅ Added download_progress column to videos table");
  } catch (_error) {
    // Column already exists, ignore error
  }

  // Migration: Add channel metadata columns if they don't exist
  try {
    db.exec(`
      ALTER TABLE videos ADD COLUMN channel_id TEXT
    `);
    console.log("✅ Added channel_id column to videos table");
  } catch (_error) {
    // Column already exists, ignore error
  }

  try {
    db.exec(`
      ALTER TABLE videos ADD COLUMN channel_url TEXT
    `);
    console.log("✅ Added channel_url column to videos table");
  } catch (_error) {
    // Column already exists, ignore error
  }

  try {
    db.exec(`
      ALTER TABLE videos ADD COLUMN channel_avatar_url TEXT
    `);
    console.log("✅ Added channel_avatar_url column to videos table");
  } catch (_error) {
    // Column already exists, ignore error
  }

  // Posts table
  db.exec(`
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      published_at TEXT,
      ap_id TEXT NOT NULL UNIQUE,
      ap_url TEXT NOT NULL,
      is_published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
    )
  `);

  // Followers table
  db.exec(`
    CREATE TABLE IF NOT EXISTS followers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id TEXT NOT NULL UNIQUE,
      inbox_url TEXT NOT NULL,
      shared_inbox_url TEXT,
      followed_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // Chapters table
  db.exec(`
    CREATE TABLE IF NOT EXISTS chapters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      start_time REAL NOT NULL,
      end_time REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
    )
  `);

  // Subtitles table
  db.exec(`
    CREATE TABLE IF NOT EXISTS subtitles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id INTEGER NOT NULL,
      language TEXT NOT NULL,
      language_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      is_auto_generated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
      UNIQUE(video_id, language)
    )
  `);

  // Replies table
  db.exec(`
    CREATE TABLE IF NOT EXISTS replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      ap_id TEXT NOT NULL UNIQUE,
      actor_id TEXT NOT NULL,
      actor_username TEXT NOT NULL,
      actor_display_name TEXT NOT NULL,
      actor_avatar_url TEXT,
      actor_url TEXT NOT NULL,
      content TEXT NOT NULL,
      published_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  // OAuth apps table (for Mastodon OAuth)
  db.exec(`
    CREATE TABLE IF NOT EXISTS oauth_apps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      instance_url TEXT NOT NULL UNIQUE,
      client_id TEXT NOT NULL,
      client_secret TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // OAuth tokens table
  db.exec(`
    CREATE TABLE IF NOT EXISTS oauth_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      oauth_app_id INTEGER NOT NULL,
      access_token TEXT NOT NULL,
      username TEXT NOT NULL,
      instance_url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT,
      FOREIGN KEY (oauth_app_id) REFERENCES oauth_apps(id) ON DELETE CASCADE
    )
  `);

  // Create indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_videos_status ON videos(status);
    CREATE INDEX IF NOT EXISTS idx_videos_youtube_id ON videos(youtube_id);
    CREATE INDEX IF NOT EXISTS idx_posts_video_id ON posts(video_id);
    CREATE INDEX IF NOT EXISTS idx_posts_published ON posts(is_published);
    CREATE INDEX IF NOT EXISTS idx_followers_actor_id ON followers(actor_id);
    CREATE INDEX IF NOT EXISTS idx_chapters_video_id ON chapters(video_id);
    CREATE INDEX IF NOT EXISTS idx_subtitles_video_id ON subtitles(video_id);
    CREATE INDEX IF NOT EXISTS idx_replies_post_id ON replies(post_id);
    CREATE INDEX IF NOT EXISTS idx_replies_ap_id ON replies(ap_id);
    CREATE INDEX IF NOT EXISTS idx_oauth_tokens_instance ON oauth_tokens(instance_url, username);
  `);

  // Create default user if not exists
  const userExists = db
    .prepare("SELECT COUNT(*) as count FROM users")
    .get() as { count: number };
  if (userExists.count === 0) {
    const username = process.env.ACTOR_USERNAME || "videos";
    const displayName = process.env.ACTOR_DISPLAY_NAME || "Video Bot";
    db.prepare(
      "INSERT INTO users (username, display_name, bio) VALUES (?, ?, ?)",
    ).run(username, displayName, "Sharing YouTube videos on the fediverse 🎥");
    console.log(`Created default user: @${username}`);
  }
}

// Initialize database first before preparing queries
initDatabase();

// Video operations
export const videoQueries = {
  create: db.prepare(`
    INSERT INTO videos (youtube_url, youtube_id, title, description, thumbnail_url, duration, uploader, channel, upload_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),

  getById: db.prepare("SELECT * FROM videos WHERE id = ?"),

  getByYoutubeId: db.prepare("SELECT * FROM videos WHERE youtube_id = ?"),

  getAll: db.prepare(`
    SELECT * FROM videos 
    ORDER BY created_at DESC
  `),

  updateStatus: db.prepare(`
    UPDATE videos 
    SET status = ?, error_message = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateProgress: db.prepare(`
    UPDATE videos 
    SET download_progress = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateFileInfo: db.prepare(`
    UPDATE videos 
    SET file_path = ?, file_size = ?, status = 'ready', download_progress = 100, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateCloudflareInfo: db.prepare(`
    UPDATE videos 
    SET cloudflare_uid = ?, cloudflare_playback_hls = ?, cloudflare_playback_dash = ?, cloudflare_thumbnail = ?, status = 'ready', download_progress = 100, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateMetadata: db.prepare(`
    UPDATE videos 
    SET title = ?, description = ?, thumbnail_url = ?, duration = ?, uploader = ?, channel = ?, channel_id = ?, channel_url = ?, channel_avatar_url = ?, upload_date = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  resetToPending: db.prepare(`
    UPDATE videos 
    SET status = 'pending', error_message = NULL, updated_at = datetime('now')
    WHERE id = ?
  `),

  delete: db.prepare("DELETE FROM videos WHERE id = ?"),
};

// Post operations
export const postQueries = {
  create: db.prepare(`
    INSERT INTO posts (video_id, content, ap_id, ap_url)
    VALUES (?, ?, ?, ?)
  `),

  getById: db.prepare("SELECT * FROM posts WHERE id = ?"),

  getByApId: db.prepare("SELECT * FROM posts WHERE ap_id = ?"),

  getByVideoId: db.prepare("SELECT * FROM posts WHERE video_id = ?"),

  getPublished: db.prepare(`
    SELECT p.*, v.* 
    FROM posts p
    JOIN videos v ON p.video_id = v.id
    WHERE p.is_published = 1
    ORDER BY p.published_at DESC
  `),

  updateContent: db.prepare(`
    UPDATE posts 
    SET content = ?
    WHERE video_id = ?
  `),

  publish: db.prepare(`
    UPDATE posts 
    SET is_published = 1, published_at = datetime('now')
    WHERE id = ?
  `),

  unpublish: db.prepare(`
    UPDATE posts 
    SET is_published = 0, published_at = NULL
    WHERE id = ?
  `),

  delete: db.prepare("DELETE FROM posts WHERE id = ?"),
};

// User operations
export const userQueries = {
  get: db.prepare("SELECT * FROM users LIMIT 1"),

  update: db.prepare(`
    UPDATE users 
    SET username = ?, display_name = ?, bio = ?, avatar_url = ?
    WHERE id = ?
  `),
};

// Follower operations
export const followerQueries = {
  add: db.prepare(`
    INSERT INTO followers (actor_id, inbox_url, shared_inbox_url)
    VALUES (?, ?, ?)
    ON CONFLICT(actor_id) DO NOTHING
  `),

  remove: db.prepare("DELETE FROM followers WHERE actor_id = ?"),

  getAll: db.prepare("SELECT * FROM followers ORDER BY followed_at DESC"),

  getByActorId: db.prepare("SELECT * FROM followers WHERE actor_id = ?"),

  count: db.prepare("SELECT COUNT(*) as count FROM followers"),
};

// Chapter operations
export const chapterQueries = {
  create: db.prepare(`
    INSERT INTO chapters (video_id, title, start_time, end_time)
    VALUES (?, ?, ?, ?)
  `),

  getByVideoId: db.prepare(`
    SELECT * FROM chapters 
    WHERE video_id = ? 
    ORDER BY start_time ASC
  `),

  deleteByVideoId: db.prepare("DELETE FROM chapters WHERE video_id = ?"),
};

// Subtitle operations
export const subtitleQueries = {
  create: db.prepare(`
    INSERT INTO subtitles (video_id, language, language_name, file_path, is_auto_generated)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(video_id, language) DO UPDATE SET
      language_name = excluded.language_name,
      file_path = excluded.file_path,
      is_auto_generated = excluded.is_auto_generated
  `),

  getByVideoId: db.prepare(`
    SELECT * FROM subtitles 
    WHERE video_id = ? 
    ORDER BY is_auto_generated ASC, language ASC
  `),

  getByVideoIdAndLanguage: db.prepare(`
    SELECT * FROM subtitles 
    WHERE video_id = ? AND language = ?
  `),

  deleteByVideoId: db.prepare("DELETE FROM subtitles WHERE video_id = ?"),
};

// Reply operations
export const replyQueries = {
  create: db.prepare(`
    INSERT INTO replies (post_id, ap_id, actor_id, actor_username, actor_display_name, actor_avatar_url, actor_url, content, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ap_id) DO NOTHING
  `),

  getByPostId: db.prepare(`
    SELECT * FROM replies
    WHERE post_id = ?
    ORDER BY published_at ASC
  `),

  getByApId: db.prepare("SELECT * FROM replies WHERE ap_id = ?"),

  deleteByPostId: db.prepare("DELETE FROM replies WHERE post_id = ?"),
};

// OAuth app operations
export const oauthAppQueries = {
  create: db.prepare(`
    INSERT INTO oauth_apps (instance_url, client_id, client_secret)
    VALUES (?, ?, ?)
    ON CONFLICT(instance_url) DO UPDATE SET
      client_id = excluded.client_id,
      client_secret = excluded.client_secret
  `),

  getByInstance: db.prepare("SELECT * FROM oauth_apps WHERE instance_url = ?"),
};

// OAuth token operations
export const oauthTokenQueries = {
  create: db.prepare(`
    INSERT INTO oauth_tokens (oauth_app_id, access_token, username, instance_url, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `),

  getByInstanceAndUsername: db.prepare(`
    SELECT * FROM oauth_tokens
    WHERE instance_url = ? AND username = ?
    ORDER BY created_at DESC
    LIMIT 1
  `),

  delete: db.prepare("DELETE FROM oauth_tokens WHERE id = ?"),
};

export default db;
