"use client";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/Skeleton";

/**
 * `TxDetailModal`, split into its own chunk that is only fetched the first time
 * a transaction is opened. Render it conditionally: mounting it is what
 * triggers the download. Props are those of `TxDetailModal`.
 */
export const LazyTxDetailModal = dynamic(
  () => import("./TxDetailModal").then((mod) => mod.TxDetailModal),
  {
    ssr: false,
    loading: () => (
      <div role="status" aria-label="Loading transaction details">
        <Skeleton variant="row" count={4} style={{ marginBottom: 8 }} />
      </div>
    ),
  }
);
