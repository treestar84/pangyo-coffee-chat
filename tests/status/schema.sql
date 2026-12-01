-- Reference SQL for local tests. Generate the deploy migration from schema.ts
-- with the owning Sites checkout's db:generate; do not edit applied migrations.
PRAGMA foreign_keys = ON;
CREATE TABLE status_notes (
  visibility TEXT NOT NULL DEFAULT 'private',
  id TEXT PRIMARY KEY NOT NULL,
  author_id TEXT NOT NULL,
  area_id TEXT NOT NULL CHECK (area_id IN ('station','avenue','hwarang','museum','west_park','naksaeng')),
  status TEXT NOT NULL CHECK (status IN ('walk','rest','coffee','explore')),
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  building_id TEXT
);
CREATE INDEX status_notes_expiry_idx ON status_notes(expires_at);
CREATE INDEX status_notes_author_expiry_idx ON status_notes(author_id,expires_at);
CREATE TABLE status_reactions (
  note_id TEXT NOT NULL REFERENCES status_notes(id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL,
  reaction TEXT NOT NULL CHECK (reaction IN ('wave','leaf','coffee')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(note_id, viewer_id)
);
CREATE TABLE status_reports (
  note_id TEXT NOT NULL REFERENCES status_notes(id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('privacy','harassment','spam','unsafe')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(note_id, viewer_id)
);
CREATE TABLE status_blocks (
  viewer_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(viewer_id, blocked_id)
);
CREATE INDEX status_blocks_expiry_idx ON status_blocks(expires_at);
CREATE TABLE status_rate_events (
  id TEXT PRIMARY KEY NOT NULL,
  viewer_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('post','mutation')),
  created_at INTEGER NOT NULL
);
CREATE INDEX status_rate_viewer_time_idx ON status_rate_events(viewer_id,created_at);
CREATE INDEX status_rate_time_idx ON status_rate_events(created_at);
