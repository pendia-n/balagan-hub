# Balagan

Balagan is a browser-game hub, a shared account and wallet, and an advertising storefront. Games are separate Workers. Balagan centralizes sign-in, token purchases, advertising, and the reward guide.

## Player and advertiser journeys

- Browse games from the hub. Games with free modes let people evaluate the controls and tone before spending. A Balagan account is used where a game charges tokens, awards tokens, or saves account-linked progress.
- Check the shared wallet for balances, offers, and the latest 100 credits and settled charges. Use the public [reward guide](https://balagan.live/earn) to compare activity fees and rewards.
- In Tiny Roamy, open a seeded room, complete daily chores, visit another room, leave a letter, or use tokens to furnish your space. The daily deck ranges from 20 to 56 chores.
- Buy an ad slot at [Balagan Ads](https://balagan.live/ads). Signed-in users choose a numbered image carriage before opening its six packages. Video purchases require an active Balagan subscription. Checkout reserves inventory, so two buyers cannot pay for the same carriage. On confirmation, the booked carriage appears in My Ads, where the buyer adds creative and submits it for review. Cancelling Stripe Checkout releases the carriage when Stripe confirms expiry. The storefront also reconciles overdue sessions when a webhook arrives late. Purchased time starts when the approved campaign is activated.
- The image train uses the first uploaded image as the cover and a title up to 35 characters. An ad can carry five images of up to 5 MB each. Video accepts one MP4 up to 180 seconds. Inventory caps are 323 numbered image carriages and 232 video placements, including reservations and campaigns waiting to go live. Expired media is removed from R2 by the scheduled cleanup. Empty carriages offer available slots. They have no preview or paid impression.

## Gameplay updates

- Echo Deep and Drift Liner have first-person and chase cameras. Echo Deep restores 10% health after two minutes of movement without damage and awards five tokens per ten active minutes. Drift Liner uses hull damage and lets the river and obstacles build in intensity over an endless run.
- Parcel Fly uses one angled 2.5D scene throughout the run. A failed courier asset request leaves a fallback character, and the menu offers a retry if WebGL fails. The longer routes use both axes and progress to a lift for the final summit.
- Snow Rescue continues beyond the first five ridges. A run allows up to two lantern revives for ten coins each. Clearing 50 ridges without a revive pays five tokens once.
- No Telegram City now generates a larger city, traffic and successive delivery and pickup stops. Word Magic varies its rival silhouettes and health by level band and carries the player's remaining health percentage after level 80.
- Mosslight Cove adds distinct island districts and budgets distant rendering. Curious Marvel lets you paint one quadrant alongside three machine-painted quadrants and download the result.
- Comfort Food keeps its own soundtrack and requires movement to finish the scramble. The bowl stages kiwi on the cutting board before placement. Tiny Roamy generates its ingredients and cleaning targets from reusable models. Its chore pad moves the tool in the room so a wipe removes visible grime. Painting uses the player’s pointer strokes.

## How tokens enter and leave the wallet

| Source | Amount | Expiry |
|---|---:|---|
| New account | 25 | No scheduled expiry |
| Daily free credit | 10 | Next refill at 00:05 UTC+3. Only the current window is credited |
| One-time packs | 50 for $5, 150 for $7, 500 for $15 | No scheduled expiry |
| Monthly membership | 600 per month for $12 per month | Refills monthly |
| Annual membership | 600 per month for $134 per year | Refills monthly |
| Two-year membership | 1,500 per month for $326 per two years | Refills monthly |
| Game rewards | Depends on the activity | No scheduled expiry |

The wallet spends credits with the earliest expiry first. Within equal expiry it uses grant creation order. Earned and purchased balances remain available for future sessions after the expiring credits are used.

Examples of spending include a 5-token Echo Deep or Parcel Fly run, 20 tokens to enter Sorriest, 30 tokens for a Barara seat, a 30-token Thiskicks pitch after the first free pitch, and Tiny Roamy furnishing upgrades. Examples of earning include 5 tokens per five Parcel Fly routes in a scored run, 10 per 30 All Ways Luck wins in the same run, with an active balance of at least 15 tokens needed to start and early losses costing 10 or 5 tokens, and 15 for completing a Tiny Roamy daily chore list. Consult the reward guide for the full conditions.

## What should drive purchases

**Free credit supports trial and repeat visits.** Twenty-five onboarding tokens can cover five 5-token sessions, or one 20-token contest with five tokens left. A 10-token daily refill covers two 5-token entries and supports habitual light play. That is a substantial free path. Light players may never need to pay, which is an expected consequence of offering real trial value.

**A pack sells access when the player wants more today.** The most natural reason is a desired round, a shared session, or a specific furnishing. The player should be able to see the action price, usable balance, and exact shortfall before checkout. A 30-token action costs beyond today's 10 free tokens unless the player already has saved or earned credit. Waiting through three refill days alone will not accumulate those daily credits because they expire.

**Earning makes a purchase easier to justify when it extends play.** Rewards give players a way to top up a saved balance, and a purchase can bridge the remaining gap to a goal they already understand. If easy repeatable rewards fully offset the spend for a game, that game is likely to drive retention more than pack sales. Track the net spend per completed session rather than treating every entry fee as purchase demand.

**Membership serves predictable high-frequency play.** A $12 monthly membership offers 600 tokens in the month. That is roughly twice the 300 daily free tokens an established account could use in 30 days, and members still get the free refill when eligible. A monthly refill should be valuable because people routinely use it and value the ad controls. The 500-token pack costs $15 but its balance can carry forward, which makes it the better fit for irregular use.

**The purchase incentive depends on repeatable value and trust.** Controls, startup reliability, clear scoring, and correct wallet settlement come before checkout prompts. A disputed timeout charge undermines the value of even a well-priced pack. Avoid turning a failed load or network error into a token charge.

## What to measure

| Metric | What it answers |
|---|---|
| First playable action after signup and return by day seven | Whether free credit helps users get into the game and come back |
| Credit granted, used, and expired per active player | Whether the daily allocation is regularly useful or mostly unused |
| Share of purchase journeys starting after an explicit shortfall | Whether players buy for a clear purpose |
| Play starts and successful settlements by game and credit source | Which games create demand and where failures prevent repeat play |
| Purchased versus earned tokens spent by activity | Which games are retention engines and which are credible purchase drivers |
| Paid-pack repeat purchase and monthly token utilization | Whether packs and memberships deliver lasting value |
| Ad orders paid, activated, and completed | Whether the advertiser flow reliably converts a purchase into delivery |

This evaluation describes expected behavior from the current rules. It does not claim measured conversion or assign targets without a baseline.

## Implementation and verification references

- Wallet grants and allocation live in [free-credits.mjs](balagan/src/lib/free-credits.mjs) and [wallet.mjs](balagan/src/lib/wallet.mjs).
- Pack and membership prices live in [offers.mjs](balagan/src/lib/offers.mjs).
- Campaign packages and scheduled activation live in [sponsors.mjs](balagan/src/lib/sponsors.mjs).
- The advertising storefront is served at /ads. The public media and soundtrack files are served from the Balagan R2 bucket.
- The production ad picker was exercised at 390 CSS pixels through numbered carriage selection, all six image packages, and the sign-in handoff. A local checkout fixture exercised simultaneous buyers, payment confirmation, expiry, cancellation, membership, both inventory caps, and R2 deletion. No real funds were moved during verification.
- The isolated account flow exercised signup, welcome credit on the wallet, and native logout. The wallet Worker and the public hub were deployed separately.
- A browser replay used the production Parcel Fly controls to complete a full practice delivery. Live browser checks exercised the Echo Deep dive input, Drift Liner camera switch, and Tiny Roamy stove gesture. The video gate passed with fixture media. Isolated game tests cover fifth-delivery settlement and Snow Rescue's one-time 50-ridge award. The Snow Rescue award replay supplied accepted physics inputs from a fixture.
- Final automated verification also passed endless Snow Rescue progression, carried coins, two-revive enforcement, and one five-token settlement after 50 accepted ridges, including retries. The settlement fixture mocked physics verification. Live audio playback, looping, and mute passed at a mobile viewport on Balagan, Mosslight Cove, All Ways Luck, and Tiny Roamy.
- Performance can vary with hardware. Browser and rule checks leave real-phone audio, full-length paid runs on production, and visual acceptance of the procedural scenes open.
