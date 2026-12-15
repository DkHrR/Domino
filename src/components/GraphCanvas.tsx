import React, { useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react';
import gsap from 'gsap';
import { CascadeResult } from '../types/engine';
import { AttackConfig, ServiceGraphData, ServiceNode } from '../types/graph';
import { formatWhyFell, formatMechanism, formatPartialPinExplanation } from '../utils/formatters';
import { getActiveResetMechanisms } from '../engine/cascade';
import { Info, ShieldAlert, Lock, ShieldCheck, Network } from 'lucide-react';
import { getAttackAccent } from '../utils/attackTheme';
import { DominoMotif } from './DominoMotif';

interface GraphCanvasProps {
  graph: ServiceGraphData;
  cascade: CascadeResult;
  attack: AttackConfig | null;
  enabledProtections?: Set<string>;
  animationKey: number;
  onAnimationComplete?: () => void;
  headingOverride?: string | null;
}

interface NodeLayoutPosition {
  node: ServiceNode;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
  wave: number;
  status: 'source' | 'takeover' | 'partial' | 'safe';
}

interface LinkLayout {
  id: string;
  fromId: string;
  toId: string;
  mechanism: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  isBreached: boolean;
  d: string;
}

/**
 * Simple inline category glyph rendered inside each SVG app card.
 */
function getCategoryGlyphPath(category: string, id: string): string {
  if (id === 'phone_number') {
    return 'M6 2h6a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm2.5 10h1';
  }
  if (id === 'primary_email') {
    return 'M2.5 4h11v8h-11V4Zm0 0 5.5 4.2L13.5 4';
  }
  switch (category) {
    case 'financial':
      return 'M2 4.5h12v7H2v-7Zm0 2.5h12';
    case 'identity':
      return 'M8 2 13 4v4c0 3.2-2.2 5.2-5 6-2.8-.8-5-2.8-5-6V4l5-2Z';
    case 'communication':
      return 'M3 3.5h10v7H6.5L3.5 13V10.5H3v-7Z';
    case 'social':
      return 'M6 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm5.5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM2.5 12.5c0-2 1.6-3.5 3.5-3.5s3.5 1.5 3.5 3.5';
    case 'commerce':
      return 'M3.5 5.5h9l-.8 7.5H4.3L3.5 5.5Zm2.5 0V4a2 2 0 1 1 4 0v1.5';
    case 'transport':
      return 'M3 9.5h10l-1.2-4H4.2L3 9.5Zm0 0v2.5h1.5v-1h7v1H13V9.5';
    case 'work':
      return 'M2.5 5.5h11v7h-11v-7Zm3.5 0V3.8h4v1.7';
    case 'entertainment':
      return 'M4.5 3.5 12.5 8l-8 4.5v-9Z';
    default:
      return 'M8 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z';
  }
}

interface FittedSvgTextProps {
  text: string;
  maxWidth: number;
  x: number;
  y: number;
}

const FittedSvgText: React.FC<FittedSvgTextProps> = ({ text, maxWidth, x, y }) => {
  const textRef = useRef<SVGTextElement>(null);

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || typeof el.getComputedTextLength !== 'function') return;
    el.textContent = text;
    if (el.getComputedTextLength() <= maxWidth) return;

    let low = 0;
    let high = text.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      el.textContent = `${text.slice(0, mid)}…`;
      if (el.getComputedTextLength() <= maxWidth) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    el.textContent = low > 0 ? `${text.slice(0, low)}…` : '…';
  }, [text, maxWidth]);

  return (
    <text
      ref={textRef}
      x={x}
      y={y}
      fill="#1B2540"
      fontSize="14"
      fontFamily="'Nunito', 'Noto Sans Devanagari', system-ui, sans-serif"
      fontWeight="800"
    >
      {text}
    </text>
  );
};

export const GRAPH_SCROLL_HINT = 'Scroll sideways to see all steps';

let _measureCtx: CanvasRenderingContext2D | null | undefined;
function measureTextPx(text: string, weight: '700' | '800'): number {
  if (typeof document !== 'undefined') {
    if (_measureCtx === undefined) {
      try {
        const c = document.createElement('canvas');
        _measureCtx = c.getContext('2d');
      } catch {
        _measureCtx = null;
      }
    }
    if (_measureCtx) {
      _measureCtx.font = `${weight} 14px 'Nunito', 'Noto Sans Devanagari', system-ui, sans-serif`;
      return _measureCtx.measureText(text).width;
    }
  }
  return text.length * 8.2;
}

export function computeCardWidth(
  texts: { names: string[]; statuses: string[]; steps: string[] },
  measure: (text: string, weight: '700' | '800') => number = measureTextPx
): number {
  let maxRequired = 0;
  for (const name of texts.names) {
    maxRequired = Math.max(maxRequired, measure(name, '800') + 54);
  }
  for (const status of texts.statuses) {
    maxRequired = Math.max(maxRequired, measure(status, '700') + 45);
  }
  for (const step of texts.steps) {
    maxRequired = Math.max(maxRequired, measure(step, '700') + 32);
  }
  return Math.max(224, Math.min(276, Math.ceil(maxRequired)));
}

export function computeCardOverflowFlags(
  cards: ReadonlyArray<{ left: number; right: number }>,
  visibleLeft: number,
  visibleRight: number
): { canScrollLeft: boolean; canScrollRight: boolean; showHint: boolean } {
  const canScrollLeft = cards.some((c) => c.left < visibleLeft - 1);
  const canScrollRight = cards.some((c) => c.right > visibleRight + 1);
  return {
    canScrollLeft,
    canScrollRight,
    showHint: canScrollLeft || canScrollRight,
  };
}

export const GraphCanvas: React.FC<GraphCanvasProps> = ({
  graph,
  cascade,
  attack,
  enabledProtections,
  animationKey,
  onAnimationComplete,
  headingOverride = null,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const scrollWrapperRef = useRef<HTMLDivElement>(null);

  const [scrollState, setScrollState] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });
  const [fontsReadyTick, setFontsReadyTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) setFontsReadyTick((t) => t + 1);
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const [activeTooltip, setActiveTooltip] = useState<{
    node: ServiceNode;
    x: number;
    y: number;
    text: string;
    status: string;
    via?: string;
  } | null>(null);

  const [activeEdgeTooltip, setActiveEdgeTooltip] = useState<{
    link: LinkLayout;
    x: number;
    y: number;
  } | null>(null);

  const traceMap = useMemo(() => {
    const map = new Map<string, (typeof cascade.trace)[0]>();
    for (const item of cascade.trace) {
      map.set(item.id, item);
    }
    return map;
  }, [cascade.trace]);

  const fallenSet = useMemo(() => new Set(cascade.fallen), [cascade.fallen]);
  const partialSet = useMemo(() => new Set(cascade.partial), [cascade.partial]);
  const attackAccent = getAttackAccent(attack?.type);

  const layout = useMemo(() => {
    const names = graph.nodes.map((n) => n.name);
    const statuses = !attack
      ? ['Not tested yet']
      : ['Attack source', 'PIN is the last barrier', 'Exposed', 'Not reached'];
    const steps = attack ? ['Weak link', '1 step from the weak link', '2 steps from the weak link'] : [];
    const cardWidth = computeCardWidth({ names, statuses, steps });
    const cardHeight = 70;
    const colSpacing = cardWidth + 36;
    const subColSpacing = cardWidth + 36;
    const rowSpacing = 76;
    const startX = 12;
    const rightMargin = 12;
    const startY = 36;
    const MAX_PER_SINGLE_COL = 10;

    const col0: ServiceNode[] = [];
    const col1: ServiceNode[] = [];
    const col2: ServiceNode[] = [];

    const phoneNode = graph.nodes.find((n) => n.id === 'phone_number');
    const emailNode = graph.nodes.find((n) => n.id === 'primary_email');
    if (phoneNode) col0.push(phoneNode);
    if (emailNode) col0.push(emailNode);

    const isDependentOnCol1 = (node: ServiceNode) => {
      return node.resetVia.some((mech) => {
        if (!mech.startsWith('other_account:')) return false;
        const target = mech.slice('other_account:'.length);
        return target !== 'primary_email' && target !== 'gmail' && target !== 'phone_number';
      });
    };

    for (const node of graph.nodes) {
      if (node.id === 'phone_number' || node.id === 'primary_email') continue;
      if (isDependentOnCol1(node)) {
        col2.push(node);
      } else {
        col1.push(node);
      }
    }

    const col1HasTwoSubCols = col1.length > MAX_PER_SINGLE_COL;
    const col1Rows = col1HasTwoSubCols ? Math.ceil(col1.length / 2) : Math.max(col1.length, 1);
    const col1XStart = startX + colSpacing;
    const col2XStart = col1HasTwoSubCols
      ? col1XStart + subColSpacing + colSpacing
      : col1XStart + colSpacing;

    const positions: NodeLayoutPosition[] = [];

    const col1Height = col1Rows * rowSpacing;
    const col0OffsetY = startY + Math.min(120, Math.max(0, (col1Height - col0.length * rowSpacing) / 2));

    col0.forEach((node, idx) => {
      let status: NodeLayoutPosition['status'] = 'safe';
      if (attack) {
        if (node.id === 'phone_number' && (attack.type === 'sim_swap' || attack.type === 'phone_stolen')) {
          status = 'source';
        } else if (node.id === 'primary_email' && attack.type === 'email_hacked') {
          status = 'source';
        } else if (partialSet.has(node.id)) {
          status = 'partial';
        } else if (fallenSet.has(node.id)) {
          status = 'takeover';
        }
      }

      const tr = traceMap.get(node.id);
      const wave = attack ? (tr ? tr.wave : -1) : -1;

      positions.push({
        node,
        column: 0,
        x: startX,
        y: col0OffsetY + idx * rowSpacing,
        width: cardWidth,
        height: cardHeight,
        wave,
        status,
      });
    });

    col1.forEach((node, idx) => {
      let status: NodeLayoutPosition['status'] = 'safe';
      if (attack) {
        if (partialSet.has(node.id)) {
          status = 'partial';
        } else if (fallenSet.has(node.id)) {
          status = 'takeover';
        }
      }

      const tr = traceMap.get(node.id);
      const wave = attack ? (tr ? tr.wave : -1) : -1;
      const subCol = col1HasTwoSubCols && idx >= col1Rows ? 1 : 0;
      const rowInSubCol = col1HasTwoSubCols ? idx % col1Rows : idx;

      positions.push({
        node,
        column: 1,
        x: col1XStart + subCol * subColSpacing,
        y: startY + rowInSubCol * rowSpacing,
        width: cardWidth,
        height: cardHeight,
        wave,
        status,
      });
    });

    const col2RowSpacing = rowSpacing * 1.3;
    const col2OffsetY = startY + Math.min(100, Math.max(0, (col1Height - Math.max(col2.length, 1) * col2RowSpacing) / 2));
    col2.forEach((node, idx) => {
      let status: NodeLayoutPosition['status'] = 'safe';
      if (attack) {
        if (partialSet.has(node.id)) {
          status = 'partial';
        } else if (fallenSet.has(node.id)) {
          status = 'takeover';
        }
      }

      const tr = traceMap.get(node.id);
      const wave = attack ? (tr ? tr.wave : -1) : -1;

      positions.push({
        node,
        column: 2,
        x: col2XStart,
        y: col2OffsetY + idx * col2RowSpacing,
        width: cardWidth,
        height: cardHeight,
        wave,
        status,
      });
    });

    const maxX = col2XStart + cardWidth + rightMargin;
    const maxY =
      Math.max(
        col0OffsetY + col0.length * rowSpacing,
        startY + col1Rows * rowSpacing,
        col2OffsetY + col2.length * col2RowSpacing,
        300
      ) + 18;

    return {
      positions,
      col1XStart,
      col2XStart,
      startX,
      svgWidth: Math.max(maxX, 720),
      svgHeight: maxY,
      posMap: new Map(positions.map((p) => [p.node.id, p])),
    };
  }, [graph.nodes, fallenSet, partialSet, traceMap, attack, fontsReadyTick]);

  const links = useMemo(() => {
    const list: LinkLayout[] = [];
    const protSet = enabledProtections ?? new Set<string>();

    for (const pos of layout.positions) {
      const targetNode = pos.node;
      for (const mechanism of getActiveResetMechanisms(targetNode, protSet)) {
        let sourceId = '';

        if (mechanism === 'phone_otp') {
          sourceId = 'phone_number';
        } else if (mechanism === 'email_link') {
          sourceId = 'primary_email';
        } else if (mechanism === 'other_account:primary_email' || mechanism === 'other_account:gmail') {
          sourceId = 'primary_email';
        } else if (mechanism.startsWith('other_account:')) {
          sourceId = mechanism.slice('other_account:'.length);
        }

        if (!sourceId) continue;

        const sourcePos = layout.posMap.get(sourceId);
        if (!sourcePos) continue;

        const isSameCol = Math.abs(sourcePos.x - pos.x) < 10;
        let startX = sourcePos.x + sourcePos.width;
        let startY = sourcePos.y + sourcePos.height / 2;
        let endX = pos.x;
        let endY = pos.y + pos.height / 2;

        const trace = traceMap.get(targetNode.id);
        const isBreached = Boolean(
          attack &&
            trace !== undefined &&
            (trace.via === mechanism ||
              (mechanism === 'other_account:primary_email' && trace.via === 'other_account:gmail'))
        );

        let d = '';
        if (isSameCol) {
          const upperToLower = sourcePos.y <= pos.y;
          startX = sourcePos.x + sourcePos.width / 2;
          startY = upperToLower ? sourcePos.y + sourcePos.height : sourcePos.y;
          endX = pos.x + pos.width / 2;
          endY = upperToLower ? pos.y : pos.y + pos.height;
          d = `M ${startX} ${startY} L ${endX} ${endY}`;
        } else {
          const bandTop = Math.min(startY, endY) - 8;
          const bandBottom = Math.max(startY, endY) + 8;
          const blocking = layout.positions.filter(
            (other) =>
              other.node.id !== sourcePos.node.id &&
              other.node.id !== pos.node.id &&
              other.x < endX - 2 &&
              other.x + other.width > startX + 2
          );
          const crossesCard = blocking.some(
            (other) => other.y < bandBottom && other.y + other.height > bandTop
          );

          if (crossesCard && endX - startX > 72) {
            const minObsY = Math.min(...blocking.map((o) => o.y));
            const maxObsY = Math.max(...blocking.map((o) => o.y + o.height));
            const topBypassY = Math.max(24, minObsY - 10);
            const bottomBypassY = Math.min(layout.svgHeight - 8, maxObsY + 10);
            const avgY = (startY + endY) / 2;
            const useTop = Math.abs(avgY - topBypassY) <= Math.abs(bottomBypassY - avgY);
            const bypassY = useTop ? topBypassY : bottomBypassY;
            d = `M ${startX} ${startY} C ${startX + 20} ${startY}, ${startX + 12} ${bypassY}, ${startX + 32} ${bypassY} L ${endX - 32} ${bypassY} C ${endX - 12} ${bypassY}, ${endX - 20} ${endY}, ${endX} ${endY}`;
          } else {
            const dx = Math.max(40, (endX - startX) * 0.5);
            d = `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`;
          }
        }

        list.push({
          id: `${sourceId}->${targetNode.id}:${mechanism}`,
          fromId: sourceId,
          toId: targetNode.id,
          mechanism,
          startX,
          startY,
          endX,
          endY,
          isBreached,
          d,
        });
      }
    }

    return list;
  }, [layout, traceMap, attack, enabledProtections]);

  // GSAP Wave Animation (honours prefers-reduced-motion; no continuous animation)
  useEffect(() => {
    if (!svgRef.current) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || !attack) {
      gsap.set('.graph-node', { opacity: 1, scale: 1 });
      gsap.set('.graph-link', { opacity: !attack ? 0.35 : 1 });
      onAnimationComplete?.();
      return;
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: onAnimationComplete,
      });

      tl.set('.graph-node', { opacity: 0.45, scale: 0.98 });
      tl.set('.graph-link', { opacity: 0.4 });

      const wave0Elements = svgRef.current?.querySelectorAll('.node-wave-0');
      if (wave0Elements && wave0Elements.length > 0) {
        tl.to(wave0Elements, {
          opacity: 1,
          scale: 1,
          duration: 0.32,
          ease: 'power2.out',
        });
      }

      const wave1Elements = svgRef.current?.querySelectorAll('.node-wave-1');
      if (wave1Elements && wave1Elements.length > 0) {
        const wave1Stagger = wave1Elements.length > 14 ? 0.65 / wave1Elements.length : 0.05;
        tl.to(
          wave1Elements,
          {
            opacity: 1,
            scale: 1,
            duration: 0.35,
            stagger: wave1Stagger,
            ease: 'power2.out',
          },
          '+=0.12'
        );
      }

      const wave2Elements = svgRef.current?.querySelectorAll('.node-wave-2');
      if (wave2Elements && wave2Elements.length > 0) {
        tl.to(
          wave2Elements,
          {
            opacity: 1,
            scale: 1,
            duration: 0.35,
            stagger: 0.05,
            ease: 'power2.out',
          },
          '+=0.12'
        );
      }

      const safeElements = svgRef.current?.querySelectorAll('.node-wave--1');
      if (safeElements && safeElements.length > 0) {
        tl.to(
          safeElements,
          {
            opacity: 1,
            scale: 1,
            duration: 0.3,
            stagger: 0.03,
            ease: 'power2.out',
          },
          '+=0.08'
        );
      }

      const breachedLinks = svgRef.current?.querySelectorAll('.graph-link-breached');
      if (breachedLinks && breachedLinks.length > 0) {
        tl.fromTo(
          breachedLinks,
          { opacity: 0.35, strokeWidth: 1.5 },
          {
            opacity: 1,
            strokeWidth: 2.5,
            duration: 0.4,
            ease: 'power1.out',
          },
          '-=0.3'
        );
      }
    }, svgRef);

    return () => ctx.revert();
  }, [animationKey, attack, onAnimationComplete]);

  const handleNodeHover = (pos: NodeLayoutPosition, e: React.MouseEvent | React.FocusEvent) => {
    const trace = traceMap.get(pos.node.id);
    const targetServiceName = attack?.targetServiceId
      ? (graph.nodes.find((n) => n.id === attack.targetServiceId)?.name ?? attack.targetServiceId)
      : undefined;
    const whyText = attack
      ? formatWhyFell(trace, pos.node, attack.type, targetServiceName, enabledProtections)
      : 'Pick a scenario above to see how recovery paths connect.';

    const targetRect = (e.currentTarget as HTMLElement | SVGElement).getBoundingClientRect();
    setActiveTooltip({
      node: pos.node,
      x: Math.min(window.innerWidth - 360, Math.max(12, targetRect.left + pos.width / 2 - 160)),
      y: Math.max(12, targetRect.top - 125),
      text: whyText,
      status: pos.status,
      via: trace?.via,
    });
  };

  const handleNodeLeave = () => setActiveTooltip(null);

  const handleEdgeHover = (link: LinkLayout, e: React.MouseEvent | React.FocusEvent) => {
    const targetRect = (e.currentTarget as HTMLElement | SVGElement).getBoundingClientRect();
    setActiveEdgeTooltip({
      link,
      x: Math.min(window.innerWidth - 220, Math.max(12, targetRect.left + targetRect.width / 2 - 80)),
      y: Math.max(12, targetRect.top - 40),
    });
  };

  const handleEdgeLeave = () => setActiveEdgeTooltip(null);

  useEffect(() => {
    if (!activeTooltip && !activeEdgeTooltip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveTooltip(null);
        setActiveEdgeTooltip(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTooltip, activeEdgeTooltip]);

  const updateScrollState = () => {
    const el = scrollWrapperRef.current;
    if (!el) return;
    const wr = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    const padL = parseFloat(st.paddingLeft) || 0;
    const padR = parseFloat(st.paddingRight) || 0;
    const cards = Array.from(el.querySelectorAll('.graph-node')).map((g) => {
      const r = (g.querySelector('rect') ?? g).getBoundingClientRect();
      return { left: r.left, right: r.right };
    });
    const flags = computeCardOverflowFlags(cards, wr.left + padL, wr.right - padR);
    const atScrollStart = el.scrollLeft <= 1;
    const atScrollEnd = el.scrollWidth > el.clientWidth && el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
    const canScrollLeft = flags.canScrollLeft && !atScrollStart;
    const canScrollRight = flags.canScrollRight && !atScrollEnd;
    setScrollState((prev) =>
      prev.hasOverflow === flags.showHint &&
      prev.canScrollLeft === canScrollLeft &&
      prev.canScrollRight === canScrollRight
        ? prev
        : {
            hasOverflow: flags.showHint,
            canScrollLeft,
            canScrollRight,
          }
    );
  };

  useLayoutEffect(() => {
    updateScrollState();
    window.addEventListener('resize', updateScrollState);
    const el = scrollWrapperRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateScrollState);
      ro.observe(el);
    }
    return () => {
      window.removeEventListener('resize', updateScrollState);
      ro?.disconnect();
    };
  }, [layout.svgWidth, graph.nodes.length]);

  return (
    <div ref={containerRef} className="coach-card relative w-full overflow-hidden">
      {/* Header & Legend with Icons + Text Labels */}
      <div className="px-4 py-1.5 border-b border-[#E6DFD5] bg-[#FAF7F2]/70 space-y-0.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <DominoMotif
                accentColor={attack ? attackAccent.cssAccent : 'var(--primary)'}
                className="w-4 h-4 shrink-0"
              />
              <Network className="w-4 h-4 text-[#0F6E8C] shrink-0" />
              <h2 className="font-display font-bold text-base text-[#1B2540]">
                {headingOverride || 'How it spreads'}
              </h2>
              <span className="text-sm text-[#4B5568]">
                · How accounts connect
              </span>
            </div>
            {!attack && (
              <p className="text-sm text-[#4B5568]">
                Arrows show how one account can reset another.
              </p>
            )}
          </div>

          {/* Status Legend (Always icon + text label + plain tooltip) */}
          <div className="flex items-center gap-2 text-sm font-semibold flex-wrap">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF0EE] border border-[#F2B5AE] text-[#9E2118]"
              title="Could be entered in this model using the recovery path shown."
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Exposed</span>
            </span>
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF6E6] border border-[#EDC678] text-[#7A4B00]"
              title="A second PIN or app lock still stands in the way in this model."
            >
              <Lock className="w-3.5 h-3.5" />
              <span>PIN is the last barrier</span>
            </span>
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EAF7F0] border border-[#9CD9BA] text-[#14633E]"
              title="No open path reached this account in this model."
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Not reached</span>
            </span>
          </div>
        </div>
        <div className="h-[18px] flex items-center">
          {scrollState.hasOverflow && (
            <p data-graph-scroll-hint="true" className="text-sm text-[#4B5568] font-semibold leading-[18px]">
              {GRAPH_SCROLL_HINT}
            </p>
          )}
        </div>
      </div>

      {/* Contained Scrollable SVG Canvas with Edge Fades */}
      <div className="relative">
        <div
          ref={scrollWrapperRef}
          tabIndex={0}
          role="region"
          aria-label="How it spreads graph"
          onScroll={updateScrollState}
          onKeyDown={(e) => {
            const el = scrollWrapperRef.current;
            if (!el) return;
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              el.scrollLeft = Math.min(el.scrollWidth - el.clientWidth, el.scrollLeft + 48);
              updateScrollState();
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              el.scrollLeft = Math.max(0, el.scrollLeft - 48);
              updateScrollState();
            }
          }}
          className="w-full overflow-x-auto overflow-y-hidden px-2 py-2 sm:px-2 sm:py-2 min-h-[280px] bg-[#FAF7F2]/40 focus:outline-none focus:ring-2 focus:ring-[#0F6E8C]/40"
        >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${layout.svgWidth} ${layout.svgHeight}`}
          width={layout.svgWidth}
          height={layout.svgHeight}
          className="select-none font-body"
        >
          <defs>
            <filter id="coach-card-shadow" x="-8%" y="-8%" width="116%" height="122%">
              <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#1B2540" floodOpacity="0.07" />
            </filter>
            <marker
              id="arrow-attack"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={attackAccent.accent} />
            </marker>
            <marker
              id="arrow-neutral"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5.5"
              markerHeight="5.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 2 L 8 5 L 0 8 z" fill="#94A3B8" />
            </marker>
            <marker
              id="arrow-faint"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 2 L 8 5 L 0 8 z" fill="#94A3B8" fillOpacity="0.45" />
            </marker>
          </defs>

          {/* Subtle Sentence-Case Column Labels */}
          <g>
            <text x={layout.startX} y={18} fill="#4B5568" fontSize="14" fontWeight="700">
              What your accounts depend on
            </text>
            <text x={layout.col1XStart} y={18} fill="#4B5568" fontSize="14" fontWeight="700">
              Reset with your phone or email
            </text>
            <text x={layout.col2XStart} y={18} fill="#4B5568" fontSize="14" fontWeight="700">
              Reset through another app
            </text>
          </g>

          {/* Soft Neutral-Grey Edges that turn Coral where breached */}
          <g className="links-layer">
            {links.map((link) => (
              <g key={link.id} className="link-group">
                <path
                  d={link.d}
                  fill="none"
                  stroke={!attack ? '#CBD5E1' : link.isBreached ? attackAccent.accent : '#CBD5E1'}
                  strokeWidth={!attack ? 1.2 : link.isBreached ? 2.5 : 1.5}
                  markerEnd={!attack ? 'url(#arrow-faint)' : link.isBreached ? 'url(#arrow-attack)' : 'url(#arrow-neutral)'}
                  className={`graph-link ${link.isBreached ? 'graph-link-breached' : ''}`}
                  opacity={!attack ? 0.35 : link.isBreached ? 0.95 : 0.75}
                />
                <path
                  d={link.d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="14"
                  tabIndex={0}
                  role="button"
                  aria-label={`Recovery link: ${formatMechanism(link.mechanism)}`}
                  className="cursor-pointer outline-none"
                  onMouseEnter={(e) => handleEdgeHover(link, e)}
                  onMouseLeave={handleEdgeLeave}
                  onFocus={(e) => handleEdgeHover(link, e)}
                  onBlur={handleEdgeLeave}
                />
              </g>
            ))}
          </g>

          {/* Rounded App Cards */}
          <g className="nodes-layer">
            {layout.positions.map((pos) => {
              const { node, x, y, width, height, wave, status } = pos;

              let borderColor = !attack ? '#D3C9BC' : '#7FC9A3';
              let cardFill = !attack ? '#FFFFFF' : '#F4FBF7';
              let chipBg = !attack ? '#F3EFE8' : '#E3F5EC';
              let chipText = !attack ? '#4B5568' : '#115836';
              let statusLabel = !attack ? 'Not tested yet' : 'Not reached';
              let iconBg = !attack ? '#F3EFE8' : '#E3F5EC';
              let iconColor = !attack ? '#5E687B' : '#115836';

              if (status === 'source') {
                borderColor = attackAccent.accent;
                cardFill = attackAccent.bg;
                chipBg = '#FFFFFF';
                chipText = attackAccent.text;
                statusLabel = 'Attack source';
                iconBg = '#FFFFFF';
                iconColor = attackAccent.text;
              } else if (status === 'takeover') {
                borderColor = '#E59A92';
                cardFill = '#FFF6F5';
                chipBg = '#FDE8E5';
                chipText = '#8E1B13';
                statusLabel = 'Exposed';
                iconBg = '#FDE8E5';
                iconColor = '#8E1B13';
              } else if (status === 'partial') {
                borderColor = '#E3B254';
                cardFill = '#FFFBF0';
                chipBg = '#FEF3D6';
                chipText = '#6E4200';
                statusLabel = 'PIN is the last barrier';
                iconBg = '#FEF3D6';
                iconColor = '#6E4200';
              }

              const glyphPath = getCategoryGlyphPath(node.category, node.id);

              return (
                <g
                  key={node.id}
                  transform={`translate(${x}, ${y})`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${node.name}: ${statusLabel}`}
                  onMouseEnter={(e) => handleNodeHover(pos, e)}
                  onMouseLeave={handleNodeLeave}
                  onFocus={(e) => handleNodeHover(pos, e)}
                  onBlur={handleNodeLeave}
                  filter="url(#coach-card-shadow)"
                  className={`graph-node node-wave-${wave} cursor-pointer outline-none`}
                >
                  {/* Rounded White App Card */}
                  <rect
                    width={width}
                    height={height}
                    rx="14"
                    fill={cardFill}
                    stroke={borderColor}
                    strokeWidth={status === 'source' || status === 'takeover' || status === 'partial' ? 1.8 : 1.4}
                  />

                  {/* Left App/Category Icon Badge */}
                  <rect
                    x="10"
                    y="6"
                    width="22"
                    height="22"
                    rx="6"
                    fill={iconBg}
                  />
                  <g transform="translate(13, 9)">
                    <path
                      d={glyphPath}
                      fill="none"
                      stroke={iconColor}
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>

                  {/* App Name (fitted by measured SVG width with 10px right margin) */}
                  <FittedSvgText text={node.name} maxWidth={width - 38 - 10} x={38} y={22} />

                  {/* Status: quiet grey text before attack, pill with icon when attack chosen */}
                  {!attack ? (
                    <text
                      x="38"
                      y="44"
                      fill="#64748B"
                      fontSize="14"
                      fontFamily="'Nunito', system-ui, sans-serif"
                      fontWeight="600"
                    >
                      {statusLabel}
                    </text>
                  ) : (
                    <>
                      <rect
                        x="10"
                        y="31"
                        width={width - 20}
                        height="19"
                        rx="9.5"
                        fill={chipBg}
                      />

                      {status === 'safe' ? (
                        <path
                          d="M 18 40.5 l 2.5 2.5 l 4.5 -5"
                          fill="none"
                          stroke={chipText}
                          strokeWidth="1.7"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ) : status === 'partial' ? (
                        <g transform="translate(17, 34.5)">
                          <rect x="1.5" y="5" width="7" height="5" rx="1.2" fill="none" stroke={chipText} strokeWidth="1.4" />
                          <path d="M3 5V3.5a2 2 0 0 1 4 0V5" fill="none" stroke={chipText} strokeWidth="1.4" />
                        </g>
                      ) : (
                        <g transform="translate(17, 34.5)">
                          <circle cx="5" cy="6" r="4.2" fill="none" stroke={chipText} strokeWidth="1.4" />
                          <line x1="5" y1="3.8" x2="5" y2="6.3" stroke={chipText} strokeWidth="1.4" strokeLinecap="round" />
                          <circle cx="5" cy="8.2" r="0.6" fill={chipText} />
                        </g>
                      )}

                      <text
                        x="30"
                        y="45"
                        fill={chipText}
                        fontSize="14"
                        fontFamily="'Nunito', system-ui, sans-serif"
                        fontWeight="700"
                      >
                        {statusLabel}
                      </text>
                    </>
                  )}

                  {/* Step distance from weak link */}
                  {wave >= 0 && (
                    <text
                      x="14"
                      y="63"
                      fill="#4B5568"
                      fontSize="14"
                      fontFamily="'Nunito', system-ui, sans-serif"
                      fontWeight="700"
                      textAnchor="start"
                    >
                      {wave === 0
                        ? 'Weak link'
                        : `${wave} ${wave === 1 ? 'step' : 'steps'} from the weak link`}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
        </div>
        {scrollState.canScrollLeft && (
          <div
            data-graph-fade-left="true"
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#FAF7F2] to-transparent"
          />
        )}
        {scrollState.canScrollRight && (
          <div
            data-graph-fade-right="true"
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#FAF7F2] to-transparent"
          />
        )}
      </div>

      {/* Floating Node Tooltip */}
      {activeTooltip && (
        <div
          role="tooltip"
          className="coach-tooltip"
          style={{ left: `${activeTooltip.x}px`, top: `${activeTooltip.y}px` }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E6DFD5] pb-1.5 mb-2">
            <span className="font-display font-bold text-sm text-[#1B2540]">
              {activeTooltip.node.name}
            </span>
            <span
              className={`text-sm px-2 py-0.5 rounded-full font-bold ${
                activeTooltip.status === 'takeover' || activeTooltip.status === 'source'
                  ? 'bg-[#FEF0EE] text-[#9E2118] border border-[#F2B5AE]'
                  : activeTooltip.status === 'partial'
                  ? 'bg-[#FEF6E6] text-[#7A4B00] border border-[#EDC678]'
                  : 'bg-[#EAF7F0] text-[#14633E] border border-[#9CD9BA]'
              }`}
            >
              {activeTooltip.status === 'partial'
                ? 'PIN is the last barrier'
                : activeTooltip.status === 'source'
                ? 'Attack source'
                : activeTooltip.status === 'takeover'
                ? 'Exposed'
                : 'Not reached'}
            </span>
          </div>

          <div className="text-sm text-[#1B2540] space-y-1.5">
            <div className="flex items-start gap-1.5">
              <Info className="w-4 h-4 text-[#0F6E8C] shrink-0 mt-0.5" />
              <p className="leading-snug">{activeTooltip.text}</p>
            </div>

            {activeTooltip.status === 'partial' && (
              <p className="text-sm text-[#7A4B00] bg-[#FEF6E6] p-2 rounded-xl border border-[#EDC678] font-semibold">
                {formatPartialPinExplanation(activeTooltip.via)}
              </p>
            )}

            <div className="pt-1.5 border-t border-[#E6DFD5] text-sm text-[#4B5568]">
              Recovery paths:{' '}
              {activeTooltip.node.conditionalResetVia?.some(
                (c) =>
                  c.mechanism === 'phone_otp' &&
                  c.requiresAlsoFallen &&
                  enabledProtections?.has(c.activeWhenProtectionOn)
              )
                ? 'SMS code + main email to bypass two-step PIN (model estimate)'
                : activeTooltip.node.resetVia.map(formatMechanism).join(', ')}
            </div>
          </div>
        </div>
      )}

      {/* Floating Edge Tooltip */}
      {activeEdgeTooltip && (
        <div
          role="tooltip"
          className="coach-tooltip px-3 py-1.5"
          style={{ left: `${activeEdgeTooltip.x}px`, top: `${activeEdgeTooltip.y}px` }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className={activeEdgeTooltip.link.isBreached ? 'text-[#9E2118]' : 'text-[#1B2540]'}>
              {formatMechanism(activeEdgeTooltip.link.mechanism)}
            </span>
            {activeEdgeTooltip.link.isBreached && (
              <span className="text-sm px-1.5 py-0.5 rounded-full bg-[#FEF0EE] text-[#9E2118] border border-[#F2B5AE]">
                Crossed
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
