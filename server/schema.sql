-- player is a hash of the key only that player's browser has.
CREATE TABLE players (player TEXT PRIMARY KEY, joined TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE plays (
  player TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, day TEXT NOT NULL, play TEXT NOT NULL,
  PRIMARY KEY (player, id)
) WITHOUT ROWID;
-- How often something happened today. Networks are hashed with that day's salt, and both go the next day.
CREATE TABLE counts (day TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, what)) WITHOUT ROWID;
CREATE TABLE salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL) WITHOUT ROWID;
