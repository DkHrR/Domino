import React from 'react';
import { PlainResult } from '../engine/explainerTemplates';

interface PlainResultBlockProps {
  result: PlainResult;
  onOpenEmergency: () => void;
}

export const PlainResultBlock: React.FC<PlainResultBlockProps> = ({
  result,
  onOpenEmergency,
}) => {
  return (
    <div
      data-plain-result-block="true"
      className="coach-card px-3.5 py-2.5 space-y-1 bg-white border-[#E6DFD5]"
    >
      <h3 className="font-display font-bold text-base text-[#1B2540] leading-tight">
        In plain words
      </h3>
      <p className="text-sm text-[#1B2540] leading-[1.4]">
        {result.attackerLine}
      </p>
      <p className="text-sm text-[#1B2540] leading-[1.4]">
        {result.countSentence}
      </p>
      <p className="text-sm text-[#1B2540] leading-[1.4]">
        {result.stepsSentence}
      </p>
      <div className="pt-0.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenEmergency}
          className="coach-btn px-3 py-1 rounded-xl border border-[#F2B5AE] bg-[#FEF0EE] hover:bg-[#FCE3DF] text-[#9E2118] text-sm font-bold transition-colors cursor-pointer shrink-0"
        >
          Open emergency card
        </button>
        <p className="text-sm text-[#4B5568] leading-[1.4]">
          {result.honestyLine}
        </p>
      </div>
    </div>
  );
};
