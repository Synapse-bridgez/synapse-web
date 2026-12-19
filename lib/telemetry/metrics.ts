/**
 * Dependency-free in-memory metrics registry.
 *
 * Counters are stored in a module-level Map keyed by the metric name plus a
 * canonical (sorted) serialization of its label pairs. `render()` emits the
 * Prometheus text exposition format (version 0.0.4).
 */

export type MetricLabels = Record<string, string | number | boolean>;

interface CounterEntry {
  name: string;
  labels: Array<[string, string]>;
  value: number;
}

const counters = new Map<string, CounterEntry>();

function normalizeLabels(labels?: MetricLabels): Array<[string, string]> {
  if (!labels) return [];
  return Object.keys(labels)
    .sort()
    .map((key) => [key, String(labels[key])] as [string, string]);
}

function counterKey(name: string, labels: Array<[string, string]>): string {
  if (labels.length === 0) return name;
  const serialized = labels
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join(",");
  return `${name}{${serialized}}`;
}

/**
 * Increment a counter by `amount` (default 1).
 * The counter is keyed by name plus sorted label pairs.
 */
export function increment(
  name: string,
  labels?: MetricLabels,
  amount = 1,
): void {
  if (!name) return;
  const normalized = normalizeLabels(labels);
  const key = counterKey(name, normalized);
  const existing = counters.get(key);
  if (existing) {
    existing.value += amount;
  } else {
    counters.set(key, { name, labels: normalized, value: amount });
  }
}

function escapeLabelValue(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/"/g, '\\"');
}

function formatLabels(labels: Array<[string, string]>): string {
  if (labels.length === 0) return "";
  const parts = labels.map(
    ([key, value]) => `${key}="${escapeLabelValue(value)}"`,
  );
  return `{${parts.join(",")}}`;
}

/**
 * Render all counters in Prometheus text exposition format.
 * Emits a single HELP/TYPE block per metric name followed by its samples.
 */
export function render(): string {
  if (counters.size === 0) return "";

  const byName = new Map<string, CounterEntry[]>();
  for (const entry of counters.values()) {
    const list = byName.get(entry.name);
    if (list) {
      list.push(entry);
    } else {
      byName.set(entry.name, [entry]);
    }
  }

  const lines: string[] = [];
  for (const [name, entries] of byName) {
    lines.push(`# HELP ${name} Counter for ${name}.`);
    lines.push(`# TYPE ${name} counter`);
    for (const entry of entries) {
      lines.push(`${name}${formatLabels(entry.labels)} ${entry.value}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

/**
 * Reset all counters. Intended for tests.
 */
export function reset(): void {
  counters.clear();
}