-- Starter referendums with the site's own suggestions, so the feed is never empty.
WITH seed(term, context, alts) AS (
    VALUES
    ('فیدبک',      'مثلاً: «فیدبکت رو درباره‌ی طرح بهم بگو.»',            ARRAY['بازخورد']),
    ('ددلاین',     'مثلاً: «ددلاین پروژه فرداست.»',                       ARRAY['مهلت', 'سررسید']),
    ('میتینگ',     'مثلاً: «ساعت ده میتینگ داریم.»',                      ARRAY['جلسه', 'نشست']),
    ('ایونت',      'مثلاً: «آخر هفته یه ایونت داریم.»',                   ARRAY['رویداد', 'برنامه']),
    ('ترند',       'مثلاً: «این هشتگ ترند شده.»',                         ARRAY['داغ', 'پرطرفدار']),
    ('اسپویل',     'مثلاً: «فیلم رو اسپویل نکن!»',                        ARRAY['لو دادن']),
    ('اینفلوئنسر', 'کسی که در شبکه‌های اجتماعی دنبال‌کننده‌ی زیادی دارد.', ARRAY['اثرگذار', 'چهره']),
    ('استوری',     'مثلاً: «استوری‌ام رو دیدی؟»',                        ARRAY['روایت']),
    ('کراش',       'مثلاً: «روش کراش دارم.»',                            ARRAY['دلباختگی', 'دلبستگی']),
    ('ریلکس',      'مثلاً: «امروز فقط می‌خوام ریلکس کنم.»',               ARRAY['آسوده', 'آرام'])
),
ins_words AS (
    INSERT INTO words (term, context)
    SELECT term, context FROM seed
    ON CONFLICT DO NOTHING
    RETURNING id, term
)
INSERT INTO suggestions (word_id, text, is_official)
SELECT w.id, unnest(s.alts), TRUE
FROM ins_words w JOIN seed s ON s.term = w.term
ON CONFLICT DO NOTHING;
