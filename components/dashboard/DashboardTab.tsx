"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StatCards } from "./StatCards";
import { Pipeline } from "./Pipeline";
import { ContractInfoPanel } from "./ContractInfoPanel";
import { RecentTxTable } from "./RecentTxTable";
import HealthWidget from "./HealthWidget";
import { LazyTxDetailModal } from "@/components/transactions/LazyTxDetailModal";
import { useLiveTransactions } from "@/lib/soroban/useLiveTransactions";
import { useLiveContractInfo } from "@/lib/soroban/useLiveContractInfo";
import type { Transaction } from "@/lib/types";
import { AMBER } from "@/lib/constants";
import {
  DASHBOARD_WIDGET_LABELS,
  loadDashboardLayout,
  moveWidget,
  resetDashboardLayout,
  toggleWidgetVisibility,
  saveDashboardLayout,
  type DashboardLayout,
  type DashboardWidgetId,
} from "@/lib/dashboard/layoutPreferences";

interface DashboardTabProps {
  loading?: boolean;
  error?: string;
}

export function DashboardTab({ loading = false, error }: DashboardTabProps = {}) {
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [layout, setLayout] = useState<DashboardLayout>(() => loadDashboardLayout());
  const [draggingId, setDraggingId] = useState<DashboardWidgetId | null>(null);
  const [dragOverId, setDragOverId] = useState<DashboardWidgetId | null>(null);
  const txs = useLiveTransactions();
  const contractInfo = useLiveContractInfo();

  useEffect(() => {
    saveDashboardLayout(layout);
  }, [layout]);

  const reorder = useCallback((from: DashboardWidgetId, to: DashboardWidgetId) => {
    setLayout((prev) => {
      const fromIndex = prev.order.indexOf(from);
      const toIndex = prev.order.indexOf(to);
      if (fromIndex === -1 || toIndex === -1) {
        return prev;
      }
      return { ...prev, order: moveWidget(prev.order, fromIndex, toIndex) };
    });
  }, []);

  const moveByOffset = useCallback((id: DashboardWidgetId, offset: number) => {
    setLayout((prev) => {
      const fromIndex = prev.order.indexOf(id);
      const toIndex = fromIndex + offset;
      if (fromIndex === -1 || toIndex < 0 || toIndex >= prev.order.length) {
        return prev;
      }
      return { ...prev, order: moveWidget(prev.order, fromIndex, toIndex) };
    });
  }, []);

  const toggleVisibility = useCallback((id: DashboardWidgetId) => {
    setLayout((prev) => ({ ...prev, hidden: toggleWidgetVisibility(prev.hidden, id) }));
  }, []);

  const handleReset = useCallback(() => {
    setLayout(resetDashboardLayout());
  }, []);

  const widgets = useMemo(
    () => ({
      statCards: <StatCards txs={txs} />,
      pipeline: <Pipeline txs={txs} />,
      health: <HealthWidget />,
      contractInfoPanel: (
        <ContractInfoPanel
          info={contractInfo}
          error={contractInfo?.error}
          onRetry={contractInfo?.refresh}
        />
      ),
      recentTxTable: <RecentTxTable txs={txs} onSelect={setSelected} />,
    }),
    [txs, contractInfo]
  );

  if (loading) return <p role="status">Loading dashboard…</p>;
  if (error) return <p role="alert">Unable to load dashboard: {error}</p>;
  if (txs.length === 0 && !contractInfo) {
    return <p>No dashboard activity is available yet.</p>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-fade-in">
      {selected && <LazyTxDetailModal tx={selected} onClose={() => setSelected(null)} />}
      <div
        className="dashboard-layout-controls"
        style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}
      >
        {layout.order.map((id, index) => (
          <span key={id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <input
                type="checkbox"
                checked={!layout.hidden.includes(id)}
                onChange={() => toggleVisibility(id)}
                aria-label={`Toggle ${DASHBOARD_WIDGET_LABELS[id]} visibility`}
              />
              {DASHBOARD_WIDGET_LABELS[id]}
            </label>
            <button
              type="button"
              onClick={() => moveByOffset(id, -1)}
              disabled={index === 0}
              aria-label={`Move ${DASHBOARD_WIDGET_LABELS[id]} up`}
            >
              ↑
            </button>
            <button
              type="button"
              onClick={() => moveByOffset(id, 1)}
              disabled={index === layout.order.length - 1}
              aria-label={`Move ${DASHBOARD_WIDGET_LABELS[id]} down`}
            >
              ↓
            </button>
          </span>
        ))}
        <button type="button" onClick={handleReset}>
          Reset to default
        </button>
      </div>

      {layout.order.map((id) => {
        if (layout.hidden.includes(id)) {
          return null;
        }
        const isDragging = draggingId === id;
        const isDragOver = dragOverId === id && draggingId !== id;
        return (
          <div
            key={id}
            draggable
            onDragStart={(event) => {
              setDraggingId(id);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", id);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              if (dragOverId !== id) {
                setDragOverId(id);
              }
            }}
            onDragLeave={() => {
              setDragOverId((current) => (current === id ? null : current));
            }}
            onDrop={(event) => {
              event.preventDefault();
              const source =
                draggingId ?? (event.dataTransfer.getData("text/plain") as DashboardWidgetId);
              if (source && source !== id) {
                reorder(source, id);
              }
              setDraggingId(null);
              setDragOverId(null);
            }}
            onDragEnd={() => {
              setDraggingId(null);
              setDragOverId(null);
            }}
            style={{
              opacity: isDragging ? 0.5 : 1,
              outline: isDragOver ? "2px dashed var(--amber)" : undefined,
              borderRadius: 8,
            }}
            aria-label={`${DASHBOARD_WIDGET_LABELS[id]} widget`}
          >
            {widgets[id]}
          </div>
        );
      })}
    </div>
  );
}
