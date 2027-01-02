-- «بداية ميعاد» is the permanent free stage, not a 14-day trial: the monthly booking cap is what limits it.
UPDATE "plan_stages" SET "is_trial" = false WHERE "key" = 'START';
