import { computeCascade, rankBundles } from '../engine/cascade';
import { AttackConfig, ServiceGraphData } from '../types/graph';
import { GameMoveOption } from './gameBestMoves';

export interface BestFirstMoveArgs {
  graph: ServiceGraphData;
  attack: AttackConfig | null;
  currentProtections?: ReadonlySet<string> | readonly string[];
  moves?: readonly GameMoveOption[];
}

export interface BestFirstMoveResult {
  moveId: string;
  moveName: string;
  before: number;
  after: number;
  total: number;
}

const GAME_BUNDLE_ORDER: Record<string, number> = {
  strong_2fa_everywhere: 0,
  phone_theft_basics: 1,
  separate_email_everywhere: 2,
  unique_passwords_everywhere: 3,
};

/**
 * Evaluates every single game move through `computeCascade` on top of
 * `currentProtections` and returns the move that leaves the fewest accounts
 * exposed (ties broken by existing move order), or `null` if no single move
 * reduces the exposed count.
 */
export function bestFirstMove({
  graph,
  attack,
  currentProtections,
  moves,
}: BestFirstMoveArgs): BestFirstMoveResult | null {
  if (!attack) return null;

  const baseProtections = new Set<string>(currentProtections ?? []);
  const baseline = computeCascade(graph, attack, baseProtections);
  const before = baseline.blastRadius.accountsFallen;
  const total = baseline.blastRadius.accountsTotal;

  const moveList: readonly GameMoveOption[] =
    moves ??
    [...rankBundles(graph, attack, [])].sort(
      (a, b) => (GAME_BUNDLE_ORDER[a.id] ?? 99) - (GAME_BUNDLE_ORDER[b.id] ?? 99)
    );

  let bestMove: GameMoveOption | null = null;
  let bestAfter = before;

  for (const move of moveList) {
    const nextProtections = new Set<string>(baseProtections);
    for (const protectionId of move.protections) {
      nextProtections.add(protectionId);
    }
    const nextCascade = computeCascade(graph, attack, nextProtections);
    const after = nextCascade.blastRadius.accountsFallen;

    if (after < bestAfter) {
      bestAfter = after;
      bestMove = move;
    }
  }

  if (!bestMove) return null;

  return {
    moveId: bestMove.id,
    moveName: bestMove.label,
    before,
    after: bestAfter,
    total,
  };
}
