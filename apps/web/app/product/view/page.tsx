"use client";

import { useEffect, useState } from "react";
import { ProductView } from "../[id]/ProductView";

/** Product page for items partners added after the site was built: /product/view/?id=<id>. */
export default function ProductByQuery() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => setId(new URLSearchParams(window.location.search).get("id")), []);
  return id ? <ProductView id={id} /> : null;
}
