ALTER TABLE ad_campaigns ADD COLUMN slot INTEGER;

WITH occupied AS (
  SELECT id, format, row_number() OVER (
    PARTITION BY format
    ORDER BY CASE state WHEN 'paid' THEN 0 WHEN 'queued' THEN 1 WHEN 'checkout' THEN 3 ELSE 2 END, created, id
  ) number
  FROM ad_campaigns
  WHERE (state='paid' AND ends>unixepoch())
     OR state IN ('paid_draft','paid_review','changes','queued','held')
     OR (state='checkout' AND session IS NOT NULL)
)
UPDATE ad_campaigns
SET slot=(SELECT number FROM occupied WHERE occupied.id=ad_campaigns.id)
WHERE id IN (SELECT id FROM occupied WHERE number<=CASE format WHEN 'image' THEN 323 ELSE 232 END);

CREATE UNIQUE INDEX ad_one_booking_per_slot
ON ad_campaigns(format,slot)
WHERE slot IS NOT NULL AND state IN ('checkout','paid_draft','paid_review','changes','queued','paid','held');
