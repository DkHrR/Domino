import { computeCascade } from '../engine/cascade';
import { AttackConfig, ServiceGraphData } from '../types/graph';

export interface GameMoveOption {
  id: string;
  label: string;
  protections: string[];
}

export interface BestGameMovesResult {
  baselineExposedCount: number;
  bestExposedCount: number;
  bestMoves: GameMoveOption[];
}

/**
 * Evaluates every combination of up to `maxMoves` distinct game moves through
 * `computeCascade` and returns the minimum reachable exposed account count and
 * the fewest moves needed to reach it.
 */
export function computeBestGameMoves(
  graph: ServiceGraphData,
  attack: AttackConfig,
  moves: GameMoveOption[],
  maxMoves = 3
): BestGameMovesResult {
  const baseline = computeCascade(graph, attack, new Set());
  const baselineExposedCount = baseline.blastRadius.accountsFallen;

  let bestExposedCount = baselineExposedCount;
  let bestMoves: GameMoveOption[] = [];

  const limit = Math.min(maxMoves, moves.length);

  const search = (startIdx: number, chosen: GameMoveOption[]) => {
    if (chosen.length > 0) {
      const combined = new Set<string>();
      for (const m of chosen) {
        for (const p of m.protections) {
          combined.add(p);
        }
      }
      const res = computeCascade(graph, attack, combined);
      const count = res.blastRadius.accountsFallen;
      if (
        count < bestExposedCount ||
        (count === bestExposedCount && chosen.length < bestMoves.length)
      ) {
        bestExposedCount = count;
        bestMoves = [...chosen];
      }
    }

    if (chosen.length >= limit) return;

    for (let i = startIdx; i < moves.length; i++) {
      chosen.push(moves[i]);
      search(i + 1, chosen);
      chosen.pop();
    }
  };

  search(0, []);

  return {
    baselineExposedCount,
    bestExposedCount,
    bestMoves,
  };
}
