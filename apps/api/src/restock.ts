// Used by the test site (testplay.ts) and by scripts/test-catalog.mjs; no imports, so a plain script can load it.
/** Fills every fridge with all sample products whose baker delivers to its region. Never lowers what is there. */
export const RESTOCK_SQL = `INSERT INTO point_stock (point_id, product_id, variant, qty, best_before)
  SELECT pt.id, p.id, v.value, CASE v.value WHEN 'kg' THEN 9000 WHEN 'portion' THEN 24 ELSE 15 END, NULL
  FROM points pt JOIN products p JOIN suppliers s ON s.id = p.supplier_id AND s.is_demo = 1 JOIN json_each('["whole","portion","kg"]') v
  WHERE pt.active = 1 AND p.active = 1 AND EXISTS (SELECT 1 FROM json_each(s.regions) r WHERE r.value = pt.region_id)
    AND ((v.value = 'whole' AND p.sell_whole = 1 AND p.preorder = 0) OR (v.value = 'portion' AND p.sell_portion = 1) OR (v.value = 'kg' AND p.sell_kg = 1))
  ON CONFLICT(point_id, product_id, variant) DO UPDATE SET qty = MAX(qty, excluded.qty), best_before = NULL, expiry_notified = 0, low_notified = 0, updated_at = datetime('now')`;
