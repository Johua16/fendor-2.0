-- 030: commission schedule version 2 (founder decision 16 Dec 2026). Add-only: version 1 is retired,
-- never changed or deleted, and every earning already recorded keeps the schedule it was calculated with.
-- Version 2 = version 1 plus a 10% rate for products priced below N1,000 (version 1 had no rate there
-- and held those sales for a decision). N1,000-N100,000 inclusive stays 10%; above N100,000 stays 3%
-- of the whole unit price (the founder chose to keep the jump at N100,000).
UPDATE commission_schedules SET status='retired' WHERE version=1 AND status='active';
INSERT INTO commission_schedules(id,version,tiers,basis,status,approval,effective_from,note)
SELECT '7c0d2b1e-6f4a-4c11-9a51-0000000000a2',2,
 '[{"minUnitKobo":1,"maxUnitKobo":10000000,"rateBps":1000},{"minUnitKobo":10000001,"maxUnitKobo":null,"rateBps":300}]',
 basis || '{"belowMinimum":"ten_percent"}'::jsonb,
 'active','founder_directive',now(),
 'Founder decision 16 Dec 2026: 10% for products up to N100,000 inclusive (including below N1,000); 3% of the whole price above N100,000. Jump at N100,000 kept deliberately.'
FROM commission_schedules WHERE version=1;
