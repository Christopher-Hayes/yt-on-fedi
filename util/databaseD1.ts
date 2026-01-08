/**
 * Cloudflare D1 Database Interface
 *
 * This module provides an async interface to D1 that mirrors the SQLite interface
 * from database.ts. All query methods return Promises.
 *
 * Usage:
 * ```typescript
 * import { videoQueries } from "@/util/databaseD1";
 *
 * const video = await videoQueries.getById.get(videoId);
 * const videos = await videoQueries.getAll.all();
 * ```
 */

import { createD1Client, type D1Query } from "./cloudflareD1";

export type VideoStatus =
  | "pending"
  | "downloading"
  | "processing"
  | "cloudflare_processing"
  | "ready"
  | "error";

export type VideoSourceType = "youtube" | "local" | "url";

export interface Video {
  id: number;
  youtube_url: string | null;
  youtube_id: string | null;
  source_type: VideoSourceType;
  source_url: string | null;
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
  width: number | null;
  height: number | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  format_note: string | null;
  view_count: number | null;
  like_count: number | null;
  comment_count: number | null;
  tags: string | null;
  categories: string | null;
  language: string | null;
  age_limit: number | null;
  license: string | null;
  cloudflare_uid: string | null;
  cloudflare_playback_hls: string | null;
  cloudflare_playback_dash: string | null;
  cloudflare_thumbnail: string | null;
  mp4_url: string | null;
  cloudflare_stream_id_embed: string | null;
  mp4_url_embed: string | null;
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
  emojis_json: string | null;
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

export interface QuoteAuthorization {
  id: number;
  stamp_id: string;
  quote_post_uri: string;
  quoted_object_uri: string;
  created_at: string;
}

export interface EmojiCache {
  id: number;
  server: string;
  shortcode: string;
  image_url: string;
  created_at: string;
}

/**
 * Helper to create a query executor
 */
interface QueryExecutor<T = unknown> {
  get: (
    ...params: Array<string | number | boolean | null>
  ) => Promise<T | undefined>;
  all: (...params: Array<string | number | boolean | null>) => Promise<T[]>;
  run: (
    ...params: Array<string | number | boolean | null>
  ) => Promise<{ lastInsertRowid: number; changes: number }>;
}

function createQueryExecutor<T = unknown>(sql: string): QueryExecutor<T> {
  const d1 = createD1Client();

  return {
    async get(...params) {
      const query: D1Query = { sql, params };
      const result = await d1.query<T>(query);
      return result.results[0];
    },

    async all(...params) {
      const query: D1Query = { sql, params };
      const result = await d1.query<T>(query);
      return result.results;
    },

    async run(...params) {
      const query: D1Query = { sql, params };
      const result = await d1.query(query);
      return {
        lastInsertRowid: result.meta.last_row_id,
        changes: result.meta.changes,
      };
    },
  };
}

/**
 * Initialize D1 database schema
 */
export async function initDatabase(): Promise<void> {
  const d1 = createD1Client();

  // Users table (single user system)
  await d1.exec(`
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
  await d1.exec(`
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
      channel_id TEXT,
      channel_url TEXT,
      channel_avatar_url TEXT,
      upload_date TEXT,
      file_path TEXT,
      file_size INTEGER,
      width INTEGER,
      height INTEGER,
      fps REAL,
      vcodec TEXT,
      acodec TEXT,
      format_note TEXT,
      view_count INTEGER,
      like_count INTEGER,
      comment_count INTEGER,
      tags TEXT,
      categories TEXT,
      language TEXT,
      age_limit INTEGER,
      license TEXT,
      cloudflare_uid TEXT,
      cloudflare_playback_hls TEXT,
      cloudflare_playback_dash TEXT,
      cloudflare_thumbnail TEXT,
      mp4_url TEXT,
      cloudflare_stream_id_embed TEXT,
      mp4_url_embed TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      download_progress INTEGER,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // Posts table
  await d1.exec(`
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
  await d1.exec(`
    CREATE TABLE IF NOT EXISTS followers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id TEXT NOT NULL UNIQUE,
      inbox_url TEXT NOT NULL,
      shared_inbox_url TEXT,
      followed_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // Chapters table
  await d1.exec(`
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
  await d1.exec(`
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
  await d1.exec(`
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
      emojis_json TEXT,
      published_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  // OAuth apps table (for Mastodon OAuth)
  await d1.exec(`
    CREATE TABLE IF NOT EXISTS oauth_apps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      instance_url TEXT NOT NULL UNIQUE,
      client_id TEXT NOT NULL,
      client_secret TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // OAuth tokens table
  await d1.exec(`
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

  // Emoji cache table
  await d1.exec(`
    CREATE TABLE IF NOT EXISTS emoji_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server TEXT NOT NULL,
      shortcode TEXT NOT NULL,
      image_url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(server, shortcode)
    )
  `);

  // Create indexes
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_videos_status ON videos(status)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_videos_youtube_id ON videos(youtube_id)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_posts_video_id ON posts(video_id)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_posts_published ON posts(is_published)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_followers_actor_id ON followers(actor_id)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_chapters_video_id ON chapters(video_id)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_subtitles_video_id ON subtitles(video_id)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_replies_post_id ON replies(post_id)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_replies_ap_id ON replies(ap_id)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_oauth_tokens_instance ON oauth_tokens(instance_url, username)",
  );
  await d1.exec(
    "CREATE INDEX IF NOT EXISTS idx_emoji_cache_lookup ON emoji_cache(server, shortcode)",
  );

  // Create default user if not exists
  const userCount = await d1.query<{ count: number }>({
    sql: "SELECT COUNT(*) as count FROM users",
  });

  if (userCount.results[0]?.count === 0) {
    const username = process.env.ACTOR_USERNAME || "videos";
    const displayName = process.env.ACTOR_DISPLAY_NAME || "Video Bot";
    await d1.query({
      sql: "INSERT INTO users (username, display_name, bio) VALUES (?, ?, ?)",
      params: [
        username,
        displayName,
        "Sharing YouTube videos on the fediverse 🎥",
      ],
    });
    console.log(`Created default user: @${username}`);
  }
}

// Video operations
export const videoQueries = {
  create: createQueryExecutor(`
    INSERT INTO videos (youtube_url, youtube_id, title, description, thumbnail_url, duration, uploader, channel, upload_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),

  getById: createQueryExecutor("SELECT * FROM videos WHERE id = ?"),

  getByYoutubeId: createQueryExecutor(
    "SELECT * FROM videos WHERE youtube_id = ?",
  ),

  getAll: createQueryExecutor(`
    SELECT * FROM videos 
    ORDER BY created_at DESC
  `),

  updateStatus: createQueryExecutor(`
    UPDATE videos 
    SET status = ?, error_message = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateProgress: createQueryExecutor(`
    UPDATE videos 
    SET download_progress = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateFileInfo: createQueryExecutor(`
    UPDATE videos 
    SET file_path = ?, file_size = ?, status = 'ready', download_progress = 100, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateCloudflareInfo: createQueryExecutor(`
    UPDATE videos 
    SET cloudflare_uid = ?, cloudflare_playback_hls = ?, cloudflare_playback_dash = ?, cloudflare_thumbnail = ?, status = 'ready', download_progress = 100, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateMp4Url: createQueryExecutor(`
    UPDATE videos 
    SET mp4_url = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateEmbedVideoInfo: createQueryExecutor(`
    UPDATE videos 
    SET cloudflare_stream_id_embed = ?, mp4_url_embed = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateFileSize: createQueryExecutor(`
    UPDATE videos 
    SET file_size = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  updateMetadata: createQueryExecutor(`
    UPDATE videos 
    SET title = ?, 
        description = ?, 
        thumbnail_url = ?, 
        duration = ?, 
        uploader = ?, 
        channel = ?, 
        channel_id = ?, 
        channel_url = ?, 
        channel_avatar_url = ?, 
        upload_date = ?, 
        width = ?, 
        height = ?, 
        fps = ?, 
        vcodec = ?, 
        acodec = ?, 
        format_note = ?, 
        view_count = ?, 
        like_count = ?, 
        comment_count = ?, 
        tags = ?, 
        categories = ?, 
        language = ?, 
        age_limit = ?, 
        license = ?, 
        updated_at = datetime('now')
    WHERE id = ?
  `),

  updateTitleAndDescription: createQueryExecutor(`
    UPDATE videos 
    SET title = ?, description = ?, updated_at = datetime('now')
    WHERE id = ?
  `),

  resetToPending: createQueryExecutor(`
    UPDATE videos 
    SET status = 'pending', error_message = NULL, updated_at = datetime('now')
    WHERE id = ?
  `),

  delete: createQueryExecutor("DELETE FROM videos WHERE id = ?"),
};

// Post operations
export const postQueries = {
  create: createQueryExecutor(`
    INSERT INTO posts (video_id, content, ap_id, ap_url)
    VALUES (?, ?, ?, ?)
  `),

  getById: createQueryExecutor("SELECT * FROM posts WHERE id = ?"),

  getByApId: createQueryExecutor("SELECT * FROM posts WHERE ap_id = ?"),

  getByVideoId: createQueryExecutor(`
    SELECT p.id, p.video_id, p.content, p.published_at, p.ap_id, p.ap_url, p.is_published, p.created_at as post_created_at,
           v.youtube_url, v.youtube_id, v.source_type, v.source_url, v.title, v.description, v.thumbnail_url, v.duration, 
      v.uploader, v.channel, v.channel_id, v.channel_url, v.channel_avatar_url, v.upload_date, v.tags, v.categories,
           v.file_path, v.file_size, v.cloudflare_uid, v.cloudflare_playback_hls, v.cloudflare_playback_dash, 
           v.cloudflare_thumbnail, v.mp4_url, v.cloudflare_stream_id_embed, v.mp4_url_embed, 
           v.status, v.download_progress, v.error_message, v.created_at as video_created_at, v.updated_at
    FROM posts p
    JOIN videos v ON p.video_id = v.id
    WHERE p.video_id = ?
  `),

  getPublished: createQueryExecutor(`
    SELECT p.id, p.video_id, p.content, p.published_at, p.ap_id, p.ap_url, p.is_published, p.created_at as post_created_at,
           v.youtube_url, v.youtube_id, v.source_type, v.source_url, v.title, v.description, v.thumbnail_url, v.duration, 
      v.uploader, v.channel, v.channel_id, v.channel_url, v.channel_avatar_url, v.upload_date, v.tags, v.categories,
           v.file_path, v.file_size, v.cloudflare_uid, v.cloudflare_playback_hls, v.cloudflare_playback_dash, 
           v.cloudflare_thumbnail, v.mp4_url, v.cloudflare_stream_id_embed, v.mp4_url_embed, 
           v.status, v.download_progress, v.error_message, v.created_at as video_created_at, v.updated_at
    FROM posts p
    JOIN videos v ON p.video_id = v.id
    WHERE p.is_published = 1
    ORDER BY p.published_at DESC
  `),

  updateContent: createQueryExecutor(`
    UPDATE posts 
    SET content = ?
    WHERE video_id = ?
  `),

  publish: createQueryExecutor(`
    UPDATE posts 
    SET is_published = 1, published_at = datetime('now')
    WHERE id = ?
  `),

  unpublish: createQueryExecutor(`
    UPDATE posts 
    SET is_published = 0, published_at = NULL
    WHERE id = ?
  `),

  delete: createQueryExecutor("DELETE FROM posts WHERE id = ?"),
};

// User operations
export const userQueries = {
  get: createQueryExecutor("SELECT * FROM users LIMIT 1"),

  update: createQueryExecutor(`
    UPDATE users 
    SET username = ?, display_name = ?, bio = ?, avatar_url = ?
    WHERE id = ?
  `),
};

// Follower operations
export const followerQueries = {
  add: createQueryExecutor(`
    INSERT INTO followers (actor_id, inbox_url, shared_inbox_url)
    VALUES (?, ?, ?)
    ON CONFLICT(actor_id) DO NOTHING
  `),

  remove: createQueryExecutor("DELETE FROM followers WHERE actor_id = ?"),

  getAll: createQueryExecutor(
    "SELECT * FROM followers ORDER BY followed_at DESC",
  ),

  getByActorId: createQueryExecutor(
    "SELECT * FROM followers WHERE actor_id = ?",
  ),

  count: createQueryExecutor("SELECT COUNT(*) as count FROM followers"),
};

// Chapter operations
export const chapterQueries = {
  create: createQueryExecutor(`
    INSERT INTO chapters (video_id, title, start_time, end_time)
    VALUES (?, ?, ?, ?)
  `),

  getByVideoId: createQueryExecutor(`
    SELECT * FROM chapters 
    WHERE video_id = ? 
    ORDER BY start_time ASC
  `),

  deleteByVideoId: createQueryExecutor(
    "DELETE FROM chapters WHERE video_id = ?",
  ),
};

// Subtitle operations
export const subtitleQueries = {
  create: createQueryExecutor(`
    INSERT INTO subtitles (video_id, language, language_name, file_path, is_auto_generated)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(video_id, language) DO UPDATE SET
      language_name = excluded.language_name,
      file_path = excluded.file_path,
      is_auto_generated = excluded.is_auto_generated
  `),

  getByVideoId: createQueryExecutor(`
    SELECT * FROM subtitles 
    WHERE video_id = ? 
    ORDER BY is_auto_generated ASC, language ASC
  `),

  getByVideoIdAndLanguage: createQueryExecutor(`
    SELECT * FROM subtitles 
    WHERE video_id = ? AND language = ?
  `),

  deleteByVideoId: createQueryExecutor(
    "DELETE FROM subtitles WHERE video_id = ?",
  ),
};

// Reply operations
export const replyQueries = {
  create: createQueryExecutor(`
    INSERT INTO replies (post_id, ap_id, actor_id, actor_username, actor_display_name, actor_avatar_url, actor_url, content, emojis_json, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ap_id) DO NOTHING
  `),

  getByPostId: createQueryExecutor(`
    SELECT * FROM replies
    WHERE post_id = ?
    ORDER BY published_at ASC
  `),

  getByApId: createQueryExecutor("SELECT * FROM replies WHERE ap_id = ?"),

  deleteByPostId: createQueryExecutor("DELETE FROM replies WHERE post_id = ?"),
};

// OAuth app operations
export const oauthAppQueries = {
  create: createQueryExecutor(`
    INSERT INTO oauth_apps (instance_url, client_id, client_secret)
    VALUES (?, ?, ?)
    ON CONFLICT(instance_url) DO UPDATE SET
      client_id = excluded.client_id,
      client_secret = excluded.client_secret
  `),

  getByInstance: createQueryExecutor(
    "SELECT * FROM oauth_apps WHERE instance_url = ?",
  ),
};

// OAuth token operations
export const oauthTokenQueries = {
  create: createQueryExecutor(`
    INSERT INTO oauth_tokens (oauth_app_id, access_token, username, instance_url, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `),

  getByInstanceAndUsername: createQueryExecutor(`
    SELECT * FROM oauth_tokens
    WHERE instance_url = ? AND username = ?
    ORDER BY created_at DESC
    LIMIT 1
  `),

  delete: createQueryExecutor("DELETE FROM oauth_tokens WHERE id = ?"),

  deleteExpired: createQueryExecutor(`
    DELETE FROM oauth_tokens
    WHERE expires_at IS NOT NULL 
    AND datetime(expires_at) < datetime('now')
  `),

  countActive: createQueryExecutor(`
    SELECT COUNT(*) as count 
    FROM oauth_tokens 
    WHERE expires_at IS NULL OR datetime(expires_at) >= datetime('now')
  `),
};

// Quote authorization operations (FEP-044f)
export const quoteAuthQueries = {
  create: createQueryExecutor(`
    INSERT INTO quote_authorizations (stamp_id, quote_post_uri, quoted_object_uri)
    VALUES (?, ?, ?)
  `),

  getByStampId: createQueryExecutor(
    "SELECT * FROM quote_authorizations WHERE stamp_id = ?",
  ),

  getByQuotePostUri: createQueryExecutor(
    "SELECT * FROM quote_authorizations WHERE quote_post_uri = ?",
  ),

  getByQuotedObjectUri: createQueryExecutor(
    "SELECT * FROM quote_authorizations WHERE quoted_object_uri = ?",
  ),

  delete: createQueryExecutor(
    "DELETE FROM quote_authorizations WHERE stamp_id = ?",
  ),
};

// Emoji cache operations
export const emojiCacheQueries = {
  get: createQueryExecutor<EmojiCache>(
    "SELECT * FROM emoji_cache WHERE server = ? AND shortcode = ?",
  ),

  create: createQueryExecutor(`
    INSERT INTO emoji_cache (server, shortcode, image_url)
    VALUES (?, ?, ?)
    ON CONFLICT(server, shortcode) DO UPDATE SET image_url = excluded.image_url
  `),
};

/**
 * Execute a transaction using D1 batch API
 *
 * Note: Unlike SQLite transactions, you must return the queries to execute,
 * not execute them directly.
 *
 * @example
 * ```typescript
 * const result = await transaction(async (d1) => {
 *   return [
 *     { sql: "INSERT INTO videos (...) VALUES (?, ?)", params: [val1, val2] },
 *     { sql: "INSERT INTO posts (...) VALUES (?, ?)", params: [val3, val4] }
 *   ];
 * });
 * ```
 */
export async function transaction(
  fn: () => Promise<D1Query[]>,
): Promise<{ lastInsertRowid: number; changes: number }[]> {
  const d1 = createD1Client();
  const queries = await fn();
  const results = await d1.batch(queries);

  return results.map((r) => ({
    lastInsertRowid: r.meta.last_row_id,
    changes: r.meta.changes,
  }));
}
