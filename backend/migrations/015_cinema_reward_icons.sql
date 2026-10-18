-- 015_cinema_reward_icons.sql
-- Deploy static icons and frontend changes before applying this migration.
-- Scoped exclusively to Chichi; preserve non-default parent-selected icons.
-- "ir-cine" is the outing; "ver-pelicula" is the at-home reward.

UPDATE rewards
SET emoji = '/icons/movie-theater.svg'
WHERE child_id = 2 AND id = 'ir-cine'
  AND emoji IN ('🎬', '/icons/movie-theater.svg');

UPDATE rewards
SET emoji = '/icons/movie-at-home.svg',
    name = CASE
      WHEN name IN ('Ver película 🎬', 'Ver película') THEN 'Ver película en casa'
      ELSE name
    END
WHERE child_id = 2 AND id = 'ver-pelicula'
  AND emoji IN ('🎬', '/icons/movie-at-home.svg');

-- Verify (only these two active rewards):
-- SELECT id,name,emoji FROM rewards
-- WHERE child_id=2 AND id IN ('ir-cine','ver-pelicula');
