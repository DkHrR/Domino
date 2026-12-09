import React, { useEffect, useMemo, useState } from 'react';
import { X, ShieldAlert } from 'lucide-react';
import {
  AttackConfig,
  ProtectionMetadata,
  ServiceGraphData,
  ServiceNode,
} from '../types/graph';
import {
  computePersonalResult,
  getProtectionIdsForQuestion,
  PERSONAL_QUESTIONS,
  PersonalAnswer,
} from '../utils/personalResult';

interface PersonalResultPanelProps {
  graph: ServiceGraphData;
  selectedNodes: ServiceNode[];
  allProtections: ProtectionMetadata[];
  enabledProtections: Set<string>;
  onSetProtections: (enableIds: string[], disableIds: string[]) => void;
  onOpenPersonalCard: (weakestAttack: AttackConfig) => void;
  onClose: () => void;
}

export const PersonalResultPanel: React.FC<PersonalResultPanelProps> = ({
  graph,
  selectedNodes,
  allProtections,
  enabledProtections,
  onSetProtections,
  onOpenPersonalCard,
  onClose,
}) => {
  const [explicitOffChoice, setExplicitOffChoice] = useState<
    Partial<Record<string, 'no' | 'not_sure'>>
  >({});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const result = useMemo(
    () => computePersonalResult(graph, selectedNodes, enabledProtections),
    [graph, selectedNodes, enabledProtections]
  );

  const getQuestionAnswer = (
    qId: string,
    targetIds: string[]
  ): PersonalAnswer => {
    if (
      targetIds.length > 0 &&
      targetIds.every((id) => enabledProtections.has(id))
    ) {
      return 'yes';
    }
    return explicitOffChoice[qId] ?? 'not_sure';
  };

  const handleSelectAnswer = (
    qId: string,
    targetIds: string[],
    answer: PersonalAnswer
  ) => {
    if (answer === 'yes') {
      setExplicitOffChoice((prev) => {
        const next = { ...prev };
        delete next[qId];
        return next;
      });
      onSetProtections(targetIds, []);
    } else {
      setExplicitOffChoice((prev) => ({ ...prev, [qId]: answer }));
      onSetProtections([], targetIds);
    }
  };

  const handleClearAnswers = () => {
    setExplicitOffChoice({});
    const allMappedIds = PERSONAL_QUESTIONS.flatMap((q) =>
      getProtectionIdsForQuestion(q, allProtections)
    );
    onSetProtections([], allMappedIds);
  };

  const fixesHeading =
    result.top3Fixes.length === 1
      ? 'Start with this fix'
      : result.top3Fixes.length === 2
        ? 'Start with these 2 fixes'
        : 'Start with these 3 fixes';

  return (
    <div
      data-personal-result-panel="true"
      className="coach-card p-4 space-y-4 border-[#A8D4E2]"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[#E6DFD5] pb-2.5">
        <div>
          <h3 className="font-display font-bold text-base text-[#1B2540]">
            Your personal result
          </h3>
          <p className="text-sm text-[#4B5568]">
            Answer 5 quick questions. Nothing is stored or sent.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close personal result"
          className="p-1.5 rounded-lg text-[#4B5568] hover:text-[#1B2540] hover:bg-[#FAF7F2] transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-3">
        {PERSONAL_QUESTIONS.map((q, idx) => {
          const targetIds = getProtectionIdsForQuestion(q, allProtections);
          const currentAnswer = getQuestionAnswer(q.id, targetIds);
          const disabled = targetIds.length === 0;

          return (
            <div
              key={q.id}
              data-personal-question={q.id}
              className="p-3 rounded-xl border border-[#E6DFD5] bg-[#FAF7F2]/60 space-y-2"
            >
              <p className="text-sm font-semibold text-[#1B2540]">
                {idx + 1}. {q.prompt}
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'yes', label: 'Yes' },
                    { id: 'no', label: 'No' },
                    { id: 'not_sure', label: 'Not sure' },
                  ] as const
                ).map((opt) => {
                  const active = currentAnswer === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() =>
                        handleSelectAnswer(q.id, targetIds, opt.id)
                      }
                      className={`px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0F6E8C] text-white border-[#0F6E8C]'
                          : 'bg-white text-[#1B2540] border-[#D3C9BC] hover:border-[#0F6E8C]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-[#4B5568]">Not sure counts as No.</p>
          <button
            type="button"
            onClick={handleClearAnswers}
            className="px-3 py-1.5 rounded-xl text-sm font-semibold border border-[#D3C9BC] bg-white text-[#1B2540] hover:border-[#0F6E8C] transition-colors cursor-pointer"
          >
            Clear my answers
          </button>
        </div>
      </div>

      <div
        data-personal-result-summary="true"
        className="p-3.5 rounded-xl border border-[#A8D4E2] bg-[#E8F4F8]/50 space-y-2.5"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-sm font-display font-bold text-[#1B2540]">
            <ShieldAlert className="w-4 h-4 text-[#0F6E8C] shrink-0" />
            <span>Your weakest link in this model</span>
          </div>
          <p
            data-personal-weakest-link="true"
            className="text-sm font-bold text-[#9E2118]"
          >
            {result.weakestLinkSentence}
          </p>
        </div>

        <div className="space-y-1">
          <div className="text-sm font-display font-bold text-[#1B2540]">
            {fixesHeading}
          </div>
          {result.top3Fixes.length === 0 ? (
            <p className="text-sm text-[#4B5568]">
              No further steps from this model&apos;s list change this result.
            </p>
          ) : (
            <ul className="space-y-1 list-disc list-inside text-sm text-[#1B2540]">
              {result.top3Fixes.map((fix) => (
                <li key={fix.name}>{fix.text}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenPersonalCard(result.primaryWeakestAttack)}
            className="coach-btn px-3 py-1.5 bg-[#0F6E8C] hover:bg-[#0B566E] text-white text-sm font-bold transition-colors cursor-pointer"
          >
            Open my personal card
          </button>
        </div>

        <p className="text-sm text-[#1B2540]">
          Turn on Strong 2FA for each app to reduce this further. These 5 answers cover your phone and main email only.
        </p>

        <p className="text-sm text-[#4B5568]">{result.honestyLine}</p>
      </div>
    </div>
  );
};
