import React, { useEffect, useState } from 'react';
import { ArrowLeft, MessageSquareWarning } from 'lucide-react';
import { OTHER_CHOICE_RESPONSE, SCAM_STORIES, ScamStory } from '../data/scamStories';
import { AttackType } from '../types/graph';

interface ScamStoriesProps {
  onSelectRiskyAttack: (closestAttack: AttackType, storyTitle: string) => void;
  initialStoryId?: string | null;
  openRequestSeq?: number;
}

export const ScamStories: React.FC<ScamStoriesProps> = ({
  onSelectRiskyAttack,
  initialStoryId = null,
  openRequestSeq = 0,
}) => {
  const [activeStoryId, setActiveStoryId] = useState<string | null>(initialStoryId);
  const [showOtherResponse, setShowOtherResponse] = useState(false);

  useEffect(() => {
    if (initialStoryId) {
      setActiveStoryId(initialStoryId);
      setShowOtherResponse(false);
    }
  }, [initialStoryId, openRequestSeq]);

  const activeStory: ScamStory | undefined = SCAM_STORIES.find((s) => s.id === activeStoryId);

  const handleOpenStory = (storyId: string) => {
    setActiveStoryId(storyId);
    setShowOtherResponse(false);
  };

  const handleBack = () => {
    setActiveStoryId(null);
    setShowOtherResponse(false);
  };

  return (
    <section
      data-scam-stories="true"
      aria-label="How did it start?"
      className="coach-card p-4 bg-[#FAF3E6] border-[#E6DFD5] space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareWarning className="w-4 h-4 text-[#0F6E8C] shrink-0" aria-hidden="true" />
          <h2 className="font-display font-bold text-base text-[#1B2540]">
            How did it start?
          </h2>
        </div>

        {activeStory && (
          <button
            type="button"
            data-scam-story-back="true"
            onClick={handleBack}
            className="coach-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold border border-[#D3C9BC] bg-white text-[#1B2540] hover:bg-[#FAF7F2] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>
        )}
      </div>

      {!activeStory ? (
        <div className="space-y-2.5">
          <p className="text-sm text-[#4B5568]">
            Pick a common scam message or call to see which path it opens in this model.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {SCAM_STORIES.map((story) => (
              <button
                key={story.id}
                type="button"
                data-scam-story-btn={story.id}
                onClick={() => handleOpenStory(story.id)}
                className="coach-btn text-left px-3.5 py-2.5 text-sm font-bold border border-[#D3C9BC] bg-[#F5ECDC] hover:border-[#0F6E8C] hover:bg-[#E8F4F8]/60 text-[#1B2540] cursor-pointer"
              >
                {story.title}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div data-scam-story-detail={activeStory.id} className="space-y-3">
          <h3 className="font-display font-bold text-base text-[#1B2540]">
            {activeStory.title}
          </h3>
          <p className="text-sm text-[#1B2540] leading-relaxed">
            {activeStory.scenario}
          </p>
          <p className="text-sm font-bold text-[#1B2540]">
            {activeStory.question}
          </p>

          <div className="space-y-2">
            <button
              type="button"
              data-scam-choice="1"
              onClick={() => onSelectRiskyAttack(activeStory.closestAttack, activeStory.title)}
              className="coach-btn w-full text-left px-3.5 py-2.5 text-sm font-bold border border-[#0B566E] bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] text-white cursor-pointer"
            >
              {activeStory.choices[0]}
            </button>
            <button
              type="button"
              data-scam-choice="2"
              onClick={() => setShowOtherResponse(true)}
              className="coach-btn w-full text-left px-3.5 py-2.5 text-sm font-semibold border border-[#D3C9BC] bg-[#F5ECDC] hover:border-[#0F6E8C] text-[#1B2540] cursor-pointer"
            >
              {activeStory.choices[1]}
            </button>
          </div>

          {showOtherResponse && (
            <p
              role="status"
              data-scam-other-response="true"
              className="rounded-xl border border-[#9CD9BA] bg-[#EAF7F0] p-3 text-sm font-semibold text-[#14633E]"
            >
              {OTHER_CHOICE_RESPONSE}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
