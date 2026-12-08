-- Starter referendums with the site's own suggestions, so the feed is never empty.
WITH seed(term, context, alts) AS (
    VALUES
    ('فیدبک',      '«فیدبکت رو درباره‌ی طرح بهم بگو.»',            ARRAY['بازخورد']),
    ('ددلاین',     '«ددلاین پروژه فرداست.»',                       ARRAY['مهلت', 'سررسید']),
    ('میتینگ',     '«ساعت ده میتینگ داریم.»',                      ARRAY['جلسه', 'نشست']),
    ('ایونت',      '«آخر هفته یه ایونت داریم.»',                   ARRAY['رویداد', 'برنامه']),
    ('ترند',       '«این هشتگ ترند شده.»',                         ARRAY['داغ', 'پرطرفدار']),
    ('اسپویل',     '«فیلم رو اسپویل نکن!»',                        ARRAY['لو دادن']),
    ('اینفلوئنسر', 'کسی که در شبکه‌های اجتماعی دنبال‌کننده‌ی زیادی دارد.', ARRAY['اثرگذار', 'چهره']),
    ('استوری',     '«استوری‌ام رو دیدی؟»',                        ARRAY['روایت']),
    ('کراش',       '«روش کراش دارم.»',                            ARRAY['دلباختگی', 'دلبستگی']),
    ('ریلکس',      '«امروز فقط می‌خوام ریلکس کنم.»',               ARRAY['آسوده', 'آرام'])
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
