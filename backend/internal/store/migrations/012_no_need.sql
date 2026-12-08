-- «نیازی به جایگزین نیست»: the loanword is fine as it is (e.g. اینفلوئنسر).
-- Separate from kind='coin' («هیچ معادلی ندارد»), which still asks for a coinage.
ALTER TABLE words ADD COLUMN IF NOT EXISTS no_need BOOLEAN NOT NULL DEFAULT false;
