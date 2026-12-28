-- Photos sent on LINE were removed after 24 hours by code that no longer exists,
-- so delete the ones that are left. The table stays: the release before this one
-- still reads it, and it must be possible to go back to that release.
DELETE FROM "line_images";
