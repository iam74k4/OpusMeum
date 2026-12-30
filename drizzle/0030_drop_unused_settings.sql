-- 使わなくなった設定の行を消す。
-- スキーマは変わらないので drizzle-kit の生成物ではなく --custom で書いた。
--
-- site.tagline は外した「サイトの一言」、theme.* は外した「見た目」（アクセント色と書体）の行。
-- どちらも読む・書く側から先に外した版（v1.1.0 まで）が出ているので、消しても画面は変わらない。
DELETE FROM `settings` WHERE `key` = 'site.tagline' OR `key` LIKE 'theme.%';
