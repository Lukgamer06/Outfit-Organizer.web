DROP POLICY IF EXISTS "user_owns_assignments" ON outfit_assignments;
CREATE POLICY "user_owns_assignments" ON outfit_assignments
  FOR ALL
  USING (
    user_id = auth.uid()
    AND outfit_id IN (
      SELECT id FROM outfits WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND outfit_id IN (
      SELECT id FROM outfits WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "user_owns_feedback" ON outfit_feedback;
CREATE POLICY "user_owns_feedback" ON outfit_feedback
  FOR ALL
  USING (
    user_id = auth.uid()
    AND outfit_id IN (
      SELECT id FROM outfits WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND outfit_id IN (
      SELECT id FROM outfits WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "user_owns_outfit_items" ON outfit_items;
CREATE POLICY "user_owns_outfit_items" ON outfit_items
  FOR ALL
  USING (
    outfit_id IN (
      SELECT id FROM outfits WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    outfit_id IN (
      SELECT id FROM outfits WHERE user_id = auth.uid()
    )
    AND item_id IN (
      SELECT id FROM items WHERE user_id = auth.uid()
    )
  );
