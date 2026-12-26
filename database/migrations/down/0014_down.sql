-- Rollback placeholder for Migration 0014 (LG-004).
-- Normalizing 'referral:review' -> 'referral.review' is intentionally non-destructive
-- and irreversible so rollback does not reintroduce duplicate legacy permission identifiers.
SELECT 1;
