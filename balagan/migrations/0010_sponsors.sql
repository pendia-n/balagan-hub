CREATE TABLE IF NOT EXISTS ad_campaigns (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), format TEXT NOT NULL CHECK(format IN ('image','video')),
 sponsor TEXT NOT NULL, copy TEXT NOT NULL, link TEXT NOT NULL, hours INTEGER NOT NULL, cents INTEGER NOT NULL,
 starts INTEGER NOT NULL, ends INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'review', hold_until INTEGER, session TEXT,
 assets TEXT NOT NULL, created INTEGER NOT NULL DEFAULT(unixepoch()), cleaned INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ads_rotation ON ad_campaigns(format,state,starts,ends);
CREATE TABLE IF NOT EXISTS ad_views (campaign TEXT NOT NULL, day TEXT NOT NULL, event TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(campaign,day,event));
CREATE TABLE IF NOT EXISTS ad_settings (owner TEXT PRIMARY KEY, hidden INTEGER NOT NULL DEFAULT 0);
