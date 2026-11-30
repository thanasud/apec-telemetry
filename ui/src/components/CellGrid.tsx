import type { ContextGroup, ContextGroupKey } from '../types';

const TOTAL_CELLS = 128;

interface CellGridProps {
  groups: ContextGroup[];
  usedTokens: number;
  limitTokens: number;
  autocompactBufferTokens: number;
  groupLabels: Record<ContextGroupKey, string>;
  bufferLabel: string;
  isLive?: boolean;
  phaseColor?: string;
}

interface AllocatedGroup {
  key: ContextGroupKey;
  cells: number;
  remainder: number;
  tokens: number;
}

function allocateCells(
  groups: ContextGroup[],
  usedTokens: number,
  limitTokens: number,
  autocompactBufferTokens: number
): { filled: AllocatedGroup[]; freeCells: number; bufferCells: number } {
  const safeLimit = limitTokens > 0 ? limitTokens : 512_000;
  const cellValue = safeLimit / TOTAL_CELLS;

  let bufferCells =
    autocompactBufferTokens > 0
      ? Math.max(1, Math.round(autocompactBufferTokens / cellValue))
      : 0;
  bufferCells = Math.min(TOTAL_CELLS, bufferCells);

  const usableCells = Math.max(0, TOTAL_CELLS - bufferCells);

  let targetUsedCells =
    usedTokens > 0 ? Math.max(1, Math.round(usedTokens / cellValue)) : 0;
  targetUsedCells = Math.min(usableCells, targetUsedCells);

  const allocated: AllocatedGroup[] = groups.map((g) => {
    if (g.tokens <= 0 || targetUsedCells === 0) {
      return { key: g.key, cells: 0, remainder: 0, tokens: g.tokens };
    }
    const exact = g.tokens / cellValue;
    const rounded = Math.max(1, Math.round(exact));
    return {
      key: g.key,
      cells: rounded,
      remainder: exact - rounded,
      tokens: g.tokens,
    };
  });

  let sum = allocated.reduce((acc, g) => acc + g.cells, 0);

  // Trim excess cells from largest groups (> 1 first so non-zero categories stay visible)
  while (sum > targetUsedCells) {
    let bestIdx = -1;
    let bestCells = 1;
    for (let i = 0; i < allocated.length; i++) {
      if (allocated[i].cells > bestCells) {
        bestCells = allocated[i].cells;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      allocated[bestIdx].cells -= 1;
      sum -= 1;
      continue;
    }
    // Only reached if targetUsedCells < count of non-zero groups
    let dropIdx = -1;
    for (let i = allocated.length - 1; i >= 0; i--) {
      if (allocated[i].cells > 0) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) break;
    allocated[dropIdx].cells -= 1;
    sum -= 1;
  }

  // Distribute shortfall if rounding left a free cell under targetUsedCells
  while (sum < targetUsedCells) {
    let bestIdx = -1;
    let bestRem = -Infinity;
    for (let i = 0; i < allocated.length; i++) {
      if (allocated[i].tokens > 0 && allocated[i].remainder > bestRem) {
        bestRem = allocated[i].remainder;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    allocated[bestIdx].cells += 1;
    allocated[bestIdx].remainder -= 1;
    sum += 1;
  }

  const freeCells = Math.max(0, usableCells - sum);
  return { filled: allocated, freeCells, bufferCells };
}

export function CellGrid({
  groups,
  usedTokens,
  limitTokens,
  autocompactBufferTokens,
  groupLabels,
  bufferLabel,
  isLive = false,
  phaseColor,
}: CellGridProps) {
  const { filled, freeCells, bufferCells } = allocateCells(
    groups,
    usedTokens,
    limitTokens,
    autocompactBufferTokens
  );

  const cells: Array<{ key: string; className?: string; colorVar?: string; title?: string }> = [];

  for (const item of filled) {
    for (let i = 0; i < item.cells; i++) {
      cells.push({
        key: `${item.key}-${i}`,
        colorVar: `var(--cat-${item.key})`,
        title: groupLabels[item.key],
      });
    }
  }

  for (let i = 0; i < freeCells; i++) {
    const isCursor = isLive && i === 0;
    cells.push({
      key: `free-${i}`,
      className: isCursor ? 'is-cursor' : undefined,
      colorVar: isCursor ? phaseColor || 'var(--phase-direct)' : undefined,
    });
  }

  for (let i = 0; i < bufferCells; i++) {
    cells.push({
      key: `buf-${i}`,
      className: 'is-buffer',
      title: bufferLabel,
    });
  }

  return (
    <div className="cell-grid" role="img" aria-label={bufferLabel}>
      {cells.map((cell) => (
        <i
          key={cell.key}
          className={cell.className}
          style={cell.colorVar ? { background: cell.colorVar } : undefined}
          title={cell.title}
        />
      ))}
    </div>
  );
}
