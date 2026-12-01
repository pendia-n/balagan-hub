# Balagan

Balagan is a browser-game hub, a shared account and wallet, and an advertising storefront. Games are separate Workers. Balagan centralizes sign-in, token purchases, advertising, and the reward guide.

## Player and advertiser journeys

- Browse games from the hub. Games with free modes let people evaluate the controls and tone before spending. A Balagan account is used where a game charges tokens, awards tokens, or saves account-linked progress.
- Check the shared wallet for balances, offers, and the latest 100 credits and settled charges. Use the public [reward guide](https://balagan.live/earn) to compare activity fees and rewards.
- In Tiny Roamy, open a seeded room, complete daily chores, visit another room, leave a letter, or use tokens to furnish your space. The daily deck ranges from 20 to 56 chores.
- Buy an ad slot at [Balagan Ads](https://balagan.live/ads). Signed-in users can buy image placements. Video purchases require an active Balagan subscription. The buyer pays in Stripe, adds creative in My Ads, and submits it for review. Purchased time starts when the approved campaign is activated.
- The image train uses the first uploaded image as the cover and a title up to 35 characters. An ad can carry five images of up to 5 MB each. Video accepts one MP4 up to 180 seconds. Simultaneous active caps are 323 image campaigns and 232 video campaigns. Expired media is removed from R2 by the scheduled cleanup. Empty carriages offer available slots. They have no preview or paid impression.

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
- Production browser verification, isolated settlement tests, and live payment verification are separate checks. An isolated payment-event replay proves state transitions under that fixture, while an actual paid campaign requires a separate authorized transaction from checkout through serving and expiry.
