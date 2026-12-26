import { useEffect, useMemo, useState } from 'react';
import { diffLines } from 'diff';
import {
  AlertCircle,
  ArrowRight,
  Columns2,
  Loader2,
  Rows3,
  X,
} from 'lucide-react';
import { formatDateTime } from '../lib/classify';
import { fetchDriveRevisionText } from '../lib/drive';
import type { DriveItem, DriveRevision } from '../types';

interface RevisionTextDiffModalProps {
  open: boolean;
  file: DriveItem;
  token: string;
  older: DriveRevision;
  newer: DriveRevision;
  olderVersion: number;
  newerVersion: number;
  elapsedLabel: string | null;
  onClose: () => void;
}

interface SideBySideRow {
  key: string;
  leftLine: number | null;
  rightLine: number | null;
  leftText: string;
  rightText: string;
  kind: 'equal' | 'modified' | 'added' | 'removed';
}

interface UnifiedRow {
  key: string;
  leftLine: number | null;
  rightLine: number | null;
  text: string;
  kind: 'equal' | 'added' | 'removed';
}

function splitChangeLines(value: string): string[] {
  const lines = value.replace(/\r\n/g, '\n').split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

function buildDiffViews(olderText: string, newerText: string) {
  const changes = diffLines(olderText, newerText);
  const sideBySide: SideBySideRow[] = [];
  const unified: UnifiedRow[] = [];
  let leftNum = 1;
  let rightNum = 1;
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;
  let rowIdx = 0;

  for (let i = 0; i < changes.length; i += 1) {
    const part = changes[i];
    if (part.removed) {
      const removedLines = splitChangeLines(part.value);
      const next = changes[i + 1];
      if (next && next.added) {
        const addedLines = splitChangeLines(next.value);
        const maxLen = Math.max(removedLines.length, addedLines.length);
        for (let k = 0; k < maxLen; k += 1) {
          const hasLeft = k < removedLines.length;
          const hasRight = k < addedLines.length;
          const lNum = hasLeft ? leftNum++ : null;
          const rNum = hasRight ? rightNum++ : null;
          if (hasLeft) removedCount += 1;
          if (hasRight) addedCount += 1;
          sideBySide.push({
            key: `s-${rowIdx++}`,
            leftLine: lNum,
            rightLine: rNum,
            leftText: hasLeft ? removedLines[k] : '',
            rightText: hasRight ? addedLines[k] : '',
            kind: hasLeft && hasRight ? 'modified' : hasLeft ? 'removed' : 'added',
          });
        }
        // Reset line counters? No, emit unified cleanly from exact numbers
        let uLeft = leftNum - removedLines.length;
        for (const line of removedLines) {
          unified.push({
            key: `u-${rowIdx++}`,
            leftLine: uLeft++,
            rightLine: null,
            text: line,
            kind: 'removed',
          });
        }
        let uRight = rightNum - addedLines.length;
        for (const line of addedLines) {
          unified.push({
            key: `u-${rowIdx++}`,
            leftLine: null,
            rightLine: uRight++,
            text: line,
            kind: 'added',
          });
        }
        i += 1;
      } else {
        for (const line of removedLines) {
          const lNum = leftNum++;
          removedCount += 1;
          sideBySide.push({
            key: `s-${rowIdx++}`,
            leftLine: lNum,
            rightLine: null,
            leftText: line,
            rightText: '',
            kind: 'removed',
          });
          unified.push({
            key: `u-${rowIdx++}`,
            leftLine: lNum,
            rightLine: null,
            text: line,
            kind: 'removed',
          });
        }
      }
    } else if (part.added) {
      const addedLines = splitChangeLines(part.value);
      for (const line of addedLines) {
        const rNum = rightNum++;
        addedCount += 1;
        sideBySide.push({
          key: `s-${rowIdx++}`,
          leftLine: null,
          rightLine: rNum,
          leftText: '',
          rightText: line,
          kind: 'added',
        });
        unified.push({
          key: `u-${rowIdx++}`,
          leftLine: null,
          rightLine: rNum,
          text: line,
          kind: 'added',
        });
      }
    } else {
      const eqLines = splitChangeLines(part.value);
      for (const line of eqLines) {
        const lNum = leftNum++;
        const rNum = rightNum++;
        unchangedCount += 1;
        sideBySide.push({
          key: `s-${rowIdx++}`,
          leftLine: lNum,
          rightLine: rNum,
          leftText: line,
          rightText: line,
          kind: 'equal',
        });
        unified.push({
          key: `u-${rowIdx++}`,
          leftLine: lNum,
          rightLine: rNum,
          text: line,
          kind: 'equal',
        });
      }
    }
  }

  return { sideBySide, unified, addedCount, removedCount, unchangedCount };
}

function authorLabel(rev: DriveRevision): string {
  return (
    rev.lastModifyingUser?.displayName ||
    rev.lastModifyingUser?.emailAddress ||
    'Collaborator'
  );
}

export function RevisionTextDiffModal({
  open,
  file,
  token,
  older,
  newer,
  olderVersion,
  newerVersion,
  elapsedLabel,
  onClose,
}: RevisionTextDiffModalProps) {
  const [mode, setMode] = useState<'split' | 'unified'>('split');
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [olderText, setOlderText] = useState('');
  const [newerText, setNewerText] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTruncated(false);
    Promise.all([
      fetchDriveRevisionText(token, file, older),
      fetchDriveRevisionText(token, file, newer),
    ])
      .then(([leftRes, rightRes]) => {
        if (cancelled) return;
        setOlderText(leftRes.text);
        setNewerText(rightRes.text);
        setTruncated(leftRes.truncated || rightRes.truncated);
        setSourceLabel(rightRes.sourceLabel || leftRes.sourceLabel);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load text content for one or both revisions.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, token, file, older, newer]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const diff = useMemo(
    () => buildDiffViews(olderText, newerText),
    [olderText, newerText]
  );

  if (!open) return null;

  const visibleSplitRows = onlyChanges
    ? diff.sideBySide.filter((r) => r.kind !== 'equal')
    : diff.sideBySide;
  const visibleUnifiedRows = onlyChanges
    ? diff.unified.filter((r) => r.kind !== 'equal')
    : diff.unified;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[88vh] flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--muted)]">
              <span className="truncate font-medium text-[var(--foreground)]">
                {file.name}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-tabular">
                v{olderVersion}
                <ArrowRight className="w-3 h-3" />
                v{newerVersion}
              </span>
              {elapsedLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{elapsedLabel} apart</span>
                </>
              )}
              {sourceLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{sourceLabel}</span>
                </>
              )}
            </div>
            {!loading && !error && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono-tabular mt-1">
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  +{diff.addedCount} added
                </span>
                <span className="text-red-700 dark:text-red-400 font-medium">
                  -{diff.removedCount} removed
                </span>
                <span className="text-[var(--muted)]">
                  {diff.unchangedCount} unchanged
                </span>
                {truncated && (
                  <span className="text-amber-700 dark:text-amber-400">
                    · Truncated to first 350 KB
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--foreground-secondary)] cursor-pointer select-none mr-1">
              <input
                type="checkbox"
                checked={onlyChanges}
                onChange={(e) => setOnlyChanges(e.target.checked)}
                className="rounded border-[var(--border)] accent-[var(--accent)]"
              />
              <span>Only changes</span>
            </label>

            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode('split')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  mode === 'split'
                    ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                Side-by-side
              </button>
              <button
                type="button"
                onClick={() => setMode('unified')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  mode === 'unified'
                    ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <Rows3 className="w-3.5 h-3.5" />
                Unified
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              aria-label="Close text diff"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Column metadata headers for split mode */}
        {mode === 'split' && (
          <div className="grid grid-cols-2 border-b border-[var(--border)] bg-[var(--surface-subtle)]/70 text-[11px] shrink-0">
            <div className="px-4 py-2 border-r border-[var(--border)] min-w-0">
              <span className="font-mono-tabular font-semibold text-[var(--foreground)]">
                v{olderVersion}
              </span>
              <span className="text-[var(--muted)] mx-1.5">·</span>
              <span className="text-[var(--foreground-secondary)]">{authorLabel(older)}</span>
              <span className="text-[var(--muted)] ml-1.5 font-mono-tabular">
                {formatDateTime(older.modifiedTime)}
              </span>
            </div>
            <div className="px-4 py-2 min-w-0">
              <span className="font-mono-tabular font-semibold text-[var(--foreground)]">
                v{newerVersion}
              </span>
              <span className="text-[var(--muted)] mx-1.5">·</span>
              <span className="text-[var(--foreground-secondary)]">{authorLabel(newer)}</span>
              <span className="text-[var(--muted)] ml-1.5 font-mono-tabular">
                {formatDateTime(newer.modifiedTime)}
              </span>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-auto bg-[var(--background)]">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-[var(--muted)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
              <span>Loading revision contents from Google Drive…</span>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 px-6 text-center max-w-md mx-auto">
              <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
              <p className="text-sm font-medium text-[var(--foreground)]">
                Text diff unavailable
              </p>
              <p className="text-xs text-[var(--muted)] leading-relaxed">{error}</p>
            </div>
          ) : (mode === 'split' ? visibleSplitRows : visibleUnifiedRows).length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-1.5 text-center px-6">
              <p className="text-sm font-medium text-[var(--foreground)]">
                No text differences found
              </p>
              <p className="text-xs text-[var(--muted)]">
                {onlyChanges
                  ? 'Both revisions contain identical text content.'
                  : 'Both revisions appear empty.'}
              </p>
            </div>
          ) : mode === 'split' ? (
            <div className="min-w-[720px] font-mono text-[12px] leading-[1.55]">
              {visibleSplitRows.map((row) => {
                const leftHighlight =
                  row.kind === 'removed' || row.kind === 'modified'
                    ? 'bg-red-500/12 dark:bg-red-500/18 text-red-950 dark:text-red-100'
                    : 'text-[var(--foreground-secondary)]';
                const rightHighlight =
                  row.kind === 'added' || row.kind === 'modified'
                    ? 'bg-emerald-500/12 dark:bg-emerald-500/18 text-emerald-950 dark:text-emerald-100'
                    : 'text-[var(--foreground-secondary)]';
                return (
                  <div
                    key={row.key}
                    className="grid grid-cols-2 border-b border-[var(--border)]/45"
                  >
                    <div
                      className={`grid grid-cols-[44px_1fr] border-r border-[var(--border)] ${
                        row.leftLine === null ? 'bg-[var(--surface-subtle)]/40' : leftHighlight
                      }`}
                    >
                      <span className="select-none px-2 py-0.5 text-right text-[11px] font-mono-tabular text-[var(--muted)] border-r border-[var(--border)]/50">
                        {row.leftLine ?? ''}
                      </span>
                      <pre className="px-3 py-0.5 whitespace-pre-wrap break-words m-0 font-mono">
                        {row.leftText}
                      </pre>
                    </div>
                    <div
                      className={`grid grid-cols-[44px_1fr] ${
                        row.rightLine === null ? 'bg-[var(--surface-subtle)]/40' : rightHighlight
                      }`}
                    >
                      <span className="select-none px-2 py-0.5 text-right text-[11px] font-mono-tabular text-[var(--muted)] border-r border-[var(--border)]/50">
                        {row.rightLine ?? ''}
                      </span>
                      <pre className="px-3 py-0.5 whitespace-pre-wrap break-words m-0 font-mono">
                        {row.rightText}
                      </pre>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="min-w-[560px] font-mono text-[12px] leading-[1.55]">
              {visibleUnifiedRows.map((row) => {
                const bg =
                  row.kind === 'added'
                    ? 'bg-emerald-500/12 dark:bg-emerald-500/18 text-emerald-950 dark:text-emerald-100'
                    : row.kind === 'removed'
                      ? 'bg-red-500/12 dark:bg-red-500/18 text-red-950 dark:text-red-100'
                      : 'text-[var(--foreground-secondary)]';
                const marker = row.kind === 'added' ? '+' : row.kind === 'removed' ? '-' : ' ';
                return (
                  <div
                    key={row.key}
                    className={`grid grid-cols-[44px_44px_20px_1fr] border-b border-[var(--border)]/45 ${bg}`}
                  >
                    <span className="select-none px-2 py-0.5 text-right text-[11px] font-mono-tabular text-[var(--muted)] border-r border-[var(--border)]/50">
                      {row.leftLine ?? ''}
                    </span>
                    <span className="select-none px-2 py-0.5 text-right text-[11px] font-mono-tabular text-[var(--muted)] border-r border-[var(--border)]/50">
                      {row.rightLine ?? ''}
                    </span>
                    <span className="select-none text-center py-0.5 font-semibold opacity-80">
                      {marker}
                    </span>
                    <pre className="pr-4 py-0.5 whitespace-pre-wrap break-words m-0 font-mono">
                      {row.text}
                    </pre>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
