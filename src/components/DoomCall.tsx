import type React from 'react';
import type { DelveCall, DelveCallStrip } from '../encounters/doom/delveCall';
import './DoomCall.css';

export const callText = ({ words }: DelveCall): string => words.join(' + ');

/** The Doom guide's call as it runs: the word just gone, this tick's, and those to come. */
export const DoomCall: React.FC<{ readonly strip: DelveCallStrip }> = ({ strip: { calls, now } }) => (
  <>
    <div className="doom-call" data-testid="doom-call">
      {calls.map((call, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a word is its place in the call.
          key={index}
          className="doom-call__word"
          data-kind={call.kind}
          aria-current={index === now ? 'step' : undefined}
        >
          {callText(call)}
        </span>
      ))}
    </div>
    <DoubleWarning calls={calls} now={now} />
  </>
);

/** Two clicks on one tick are what a word a tick hides, so they are announced on their own, ahead of time. */
export const DoubleWarning: React.FC<DelveCallStrip> = ({ calls, now }) => {
  const at = calls.findIndex(({ kind }, index) => index >= now && kind === 'double');
  return (
    <p className="doom-call__double" data-is={at < 0 ? undefined : at === now ? 'now' : 'coming'}>
      {at >= 0 && `Two clicks ${at === now ? 'now' : `in ${at - now}`}: ${callText(calls[at])}`}
    </p>
  );
};
