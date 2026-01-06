-- Add received_amount column to status_history table
ALTER TABLE status_history ADD COLUMN IF NOT EXISTS received_amount INTEGER;
