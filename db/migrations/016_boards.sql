-- Boards: a signed-in user's named collections of saved designs. Items use the
-- same keys as `likes` ("site:<site id>" or "page:<page id>:<platform>") and
-- are independent of likes: adding to a board does not like the design.
-- `share_id` is the random, unguessable part of a public link (#/b/<share_id>);
-- it answers only while `is_public` is true.
CREATE TABLE boards (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  share_id   TEXT NOT NULL UNIQUE,
  is_public  BOOLEAN NOT NULL DEFAULT false,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX boards_user ON boards(user_id, created_at);

CREATE TABLE board_items (
  board_id   TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  target     TEXT NOT NULL,
  site_id    TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  page_id    TEXT REFERENCES pages(id) ON DELETE CASCADE,
  platform   TEXT CHECK (platform IN ('desktop', 'mobile')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (board_id, target),
  CHECK ((page_id IS NULL) = (platform IS NULL))
);

CREATE INDEX board_items_site ON board_items(site_id);
CREATE INDEX board_items_page ON board_items(page_id);
