# Thiskicks deployment and automatic sign-in

The active Worker source is `game-worker/thiskicks.mjs`, recovered from production because the previous `~/mvp/gain-recreation/thiskicks` checkout is absent. This baseline retains first pitch free / later pitches 5 tokens, dynamic `/api/games.json` targeting, localization, voting and monthly rewards. Do not replace it with an older template.

Deploy from this directory with `wrangler deploy -c wrangler.thiskicks.json`. It retains the existing shared D1 database, pitch-media bucket, account service binding and hourly settlement schedule. Existing Worker secrets remain in Cloudflare; they are not downloaded or copied into source.

`/auth/restore` checks the existing hub session without showing a credentials form. Existing local sessions bypass another handoff. `/api/me` reports verified identity. Every page loads a small account module which restores once per tab and refreshes on mobile return; a true guest returns without forced registration. Draft input marks the page dirty, preventing an automatic redirect from discarding work. Cookies remain host-scoped, Secure, HttpOnly and SameSite=Lax.

Tests use synthetic sessions only. Public checks exercise anonymous redirect chains without creating or charging accounts.
