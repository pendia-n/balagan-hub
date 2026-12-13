# Balagan password recovery

New accounts receive a random 128-bit recovery code after registration. Save the 32 hexadecimal characters from the one-time screen. Existing eight-character codes remain valid. Only a salted, peppered PBKDF2 hash is stored; the code is never shown again. Existing signed-in accounts without a code can enroll one on Account.

Signed-out flow: `/recover` asks for username, verifies its configured secret code, and only then presents the new-password form. Verification creates a ten-minute, HttpOnly recovery cookie; the database stores its digest and account version. Neither the code nor verification token is placed in a URL.

Signed-in flow: Account accepts a new strong password directly. Both flows share one successful change per rolling 24 hours. An atomic account-version update prevents simultaneous requests from bypassing the limit. A successful change revokes all old sessions and outstanding recovery proofs; an authenticated user receives a replacement hub session.

New passwords require 12–128 characters, letters and digits, six distinct characters, and cannot begin with common password prefixes. Existing sign-in validation remains compatible with existing passwords.

`POST /api/security` accepts same-origin URL-encoded forms, capped at 4 KiB. Modes: `identify`, `verify`, `reset`, `change`, and `set-code`. Recovery attempts are limited by IP and by normalized username. Form failures never include submitted passwords or codes in redirects.

Deploy migration `0016_password_recovery.sql` before the application. No existing passwords, wallet balances, membership records, or recovery methods are overwritten by the migration. Existing accounts without a configured code cannot recover while signed out; they must first enroll while they can still sign in.

Validation: `node --test tests/password-recovery.test.mjs tests/ad-weight.test.mjs`, then `pnpm run build`.
