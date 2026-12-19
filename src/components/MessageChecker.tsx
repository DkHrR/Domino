import React, { useId, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import {
  analyzeMessage,
  MAX_MESSAGE_LENGTH,
  MessageAnalysisResult,
} from '../utils/messageChecker';

export const MESSAGE_CHECKER_ALWAYS_NOTE =
  'This tool cannot confirm whether a message is real. Do not click links or share codes. When unsure, call 1930 or your bank on the number printed on your card.';

export const MESSAGE_CHECKER_ZERO_SIGNS =
  'No warning signs found by these simple rules. This does not mean the message is real, or that your accounts are safe.';

interface MessageCheckerProps {
  onOpenStory: (storyId: string) => void;
}

export const MessageChecker: React.FC<MessageCheckerProps> = ({ onOpenStory }) => {
  const inputId = useId();
  const [text, setText] = useState('');
  const [result, setResult] = useState<MessageAnalysisResult | null>(null);

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setResult(analyzeMessage(text));
  };

  const handleClear = () => {
    setText('');
    setResult(null);
  };

  return (
    <section
      data-message-checker="true"
      aria-label="Message checker"
      className="coach-card p-4 bg-[#F7EEDD] border-[#E6DFD5] space-y-3"
    >
      <div className="flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-[#0F6E8C] shrink-0" aria-hidden="true" />
        <h3 className="font-display font-bold text-base text-[#1B2540]">
          Message checker
        </h3>
      </div>

      <form onSubmit={handleCheck} className="space-y-2.5">
        <label
          htmlFor={inputId}
          className="block text-sm font-semibold text-[#1B2540]"
        >
          Got a suspicious message? Paste it here
        </label>
        <textarea
          id={inputId}
          data-message-checker-input="true"
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX_MESSAGE_LENGTH))}
          maxLength={MAX_MESSAGE_LENGTH}
          rows={3}
          placeholder="Paste an SMS or email text to check for common warning signs..."
          className="w-full rounded-xl border border-[#D3C9BC] bg-[#F7EEDD] px-3 py-2 text-sm text-[#1B2540] focus:outline-none focus:ring-2 focus:ring-[#0F6E8C]"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              data-message-checker-submit="true"
              className="coach-btn px-3.5 py-2 text-sm font-bold border border-[#0B566E] bg-gradient-to-r from-[#0F6E8C] to-[#0B566E] text-white cursor-pointer"
            >
              Check it
            </button>
            <button
              type="button"
              data-message-checker-clear="true"
              onClick={handleClear}
              className="coach-btn px-3.5 py-2 text-sm font-semibold border border-[#D3C9BC] bg-white text-[#1B2540] hover:bg-[#FAF7F2] cursor-pointer"
            >
              Clear
            </button>
          </div>
          <span className="text-sm text-[#4B5568]">
            Not sent anywhere. Not saved.
          </span>
        </div>
      </form>

      {result && (
        <div
          data-message-checker-result="true"
          role="status"
          className="rounded-xl border border-[#E6DFD5] bg-[#F5ECDC] p-3 space-y-2.5 text-sm text-[#1B2540]"
        >
          {result.isEmpty ? (
            <p className="font-semibold text-[#4B5568]">
              Please paste a message to check.
            </p>
          ) : (
            <>
              <p data-message-checker-count="true" className="font-display font-bold text-base">
                {result.signs.length} warning signs found
              </p>

              {result.signs.length > 0 ? (
                <ul data-message-checker-signs="true" className="list-disc pl-5 space-y-1">
                  {result.signs.map((sign) => (
                    <li key={sign.id} className="leading-relaxed">
                      {sign.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[#4B5568] leading-relaxed">
                  {MESSAGE_CHECKER_ZERO_SIGNS}
                </p>
              )}

              {result.suggestedStoryId && (
                <div>
                  <button
                    type="button"
                    data-message-checker-story-btn={result.suggestedStoryId}
                    onClick={() => onOpenStory(result.suggestedStoryId!)}
                    className="coach-btn px-3.5 py-2 text-sm font-bold border border-[#0F6E8C] bg-white text-[#0F6E8C] hover:bg-[#E8F4F8] cursor-pointer"
                  >
                    See how this could spread
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <p className="text-sm text-[#4B5568] leading-relaxed">
        {MESSAGE_CHECKER_ALWAYS_NOTE}
      </p>
    </section>
  );
};
