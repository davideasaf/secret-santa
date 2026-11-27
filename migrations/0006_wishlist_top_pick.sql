-- Allow participants to star "Really want" items so they float to the top of wishlists.
ALTER TABLE wishlist_items ADD COLUMN is_top_pick INTEGER NOT NULL DEFAULT 0;
