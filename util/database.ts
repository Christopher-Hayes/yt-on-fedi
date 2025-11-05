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
  file_path: string | null;
  file_size: number | null;
  status: VideoStatus;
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
      file_path TEXT,
      file_size INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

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

  // Create indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_videos_status ON videos(status);
    CREATE INDEX IF NOT EXISTS idx_videos_youtube_id ON videos(youtube_id);
    CREATE INDEX IF NOT EXISTS idx_posts_video_id ON posts(video_id);
    CREATE INDEX IF NOT EXISTS idx_posts_published ON posts(is_published);
    CREATE INDEX IF NOT EXISTS idx_followers_actor_id ON followers(actor_id);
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
    INSERT INTO videos (youtube_url, youtube_id, title, description, thumbnail_url, duration, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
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

  updateFileInfo: db.prepare(`
    UPDATE videos 
    SET file_path = ?, file_size = ?, status = 'ready', updated_at = datetime('now')
    WHERE id = ?
  `),

  updateMetadata: db.prepare(`
    UPDATE videos 
    SET title = ?, description = ?, thumbnail_url = ?, duration = ?, updated_at = datetime('now')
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

export default db;
