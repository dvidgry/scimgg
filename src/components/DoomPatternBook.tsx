import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { MetronomeBeat } from '../audio/metronomeSound';
import { beatOf } from '../encounters/doom/delveCall';
import type { DelveDrillId } from '../encounters/doom/delveDrill';
import { DELVE_PAGES, type DelveAsk, type DelvePage } from '../encounters/doom/delvePatternBook';
import type { DoomAttackStyle } from '../encounters/doom/snapshot';
import { useEscapeLayer } from '../hooks/useEscapeLayer';
import type { Coordinate } from '../types/simulation';
import { callText, DoubleWarning } from './DoomCall';
import { DoomPatternMap } from './DoomPatternMap';
import { DoomPatternTimeline } from './DoomPatternTimeline';
import { ProtectIcon } from './ProtectIcon';
import { CloseButton } from './ui/CloseButton';
import { sheet } from './ui/mobileSheet';
import { OsrsButton } from './ui/OsrsButton';
import { OsrsCheckbox } from './ui/OsrsCheckbox';
import { useCenteredModalSnap } from './ui/useCenteredModalSnap';
import './DoomPatternBook.css';

interface DoomPatternBookProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  /** Closes the book and repeats this part in the fight. */
  readonly onPractice: (drill: DelveDrillId) => void;
  readonly isBeatOn: boolean;
  readonly onBeatToggle: () => void;
  readonly onBeat: (beat: MetronomeBeat) => void;
}

const TICK_MS = 600;
/** How far ahead two clicks on one tick are announced. */
const WARN_AHEAD = 6;
const PRAYERS: readonly DoomAttackStyle[] = ['magic', 'range', 'melee'];
/** His plain attacks come in every other drill. */
const DRILLS: Partial<Record<DelvePage['id'], DelveDrillId>> = {
  boulders: 'boulders',
  punish: 'punish',
  shield: 'shield',
  runs: 'runs',
  trees: 'trees',
};

/** The Doom guide's pattern book: each part of the fight to play, step through and be tested on, a tick at a time. */
export const DoomPatternBook: React.FC<DoomPatternBookProps> = (props) => {
  const { isOpen, onClose, onPractice } = props;
  const cardRef = useRef<HTMLDivElement>(null);
  useCenteredModalSnap(cardRef, isOpen);
  useEscapeLayer(1300, isOpen, onClose);
  const [pageId, setPageId] = useState(DELVE_PAGES[0].id);
  if (!isOpen) return null;
  const page = DELVE_PAGES.find(({ id }) => id === pageId) ?? DELVE_PAGES[0];

  return (
    /* biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes via useEscapeLayer; the backdrop click is a supplementary pointer affordance for mouse users. */
    <div className="pattern-book-overlay" {...sheet.overlay} onClick={onClose} role="dialog" aria-modal="true">
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Card stops propagation to prevent backdrop dismiss; it is not itself an interactive target. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Card stops propagation to prevent backdrop dismiss. */}
      <div
        ref={cardRef}
        className="pattern-book centered-modal-snap"
        {...sheet.card}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="pattern-book__header" {...sheet.head}>
          <h2 className="pattern-book__title">Doom pattern book</h2>
          <OsrsButton onClick={() => onPractice('circuit')}>Practice the circuit</OsrsButton>
          <CloseButton {...sheet.close} onClick={onClose} aria-label="Close the pattern book" />
        </div>
        <div className="pattern-book__tabs" role="tablist">
          {DELVE_PAGES.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === page.id}
              className="pattern-book__tab"
              onClick={() => setPageId(id)}
            >
              {name}
            </button>
          ))}
        </div>
        <Page key={page.id} {...props} page={page} />
      </div>
    </div>
  );
};

/** What the player is being asked, or was just told about their answer. */
interface Test {
  readonly asked: number;
  readonly right: number;
  /** The answer just given, shown until the player goes on. */
  readonly verdict: { readonly ask: DelveAsk; readonly isRight: boolean } | null;
}
const NEW_TEST: Test = { asked: 0, right: 0, verdict: null };

const Page: React.FC<DoomPatternBookProps & { readonly page: DelvePage }> = (props) => {
  const { page, onPractice, isBeatOn, onBeatToggle } = props;
  const { frames, asks, calls, rhythmOf } = page;
  const [index, setIndex] = useState(0);
  const [isPlaying, setPlaying] = useState(false);
  const [isSlow, setSlow] = useState(false);
  const [test, setTest] = useState<Test | null>(null);
  const last = frames.length - 1;
  const frame = frames[index];
  const { cue, beats } = rhythmOf(index);
  const drill = DRILLS[page.id];

  const nextAsk = test ? asks[test.asked] : undefined;
  const ask = nextAsk?.index === index ? nextAsk : null;
  // Until an answer is given and read, the count waits on it.
  const isHeld = ask !== null || test?.verdict != null;
  const isRunning = isPlaying && !isHeld && index < last;

  useEffect(() => {
    if (!isRunning) return;
    const timer = setTimeout(() => setIndex(index + 1), isSlow ? TICK_MS * 2 : TICK_MS);
    return () => clearTimeout(timer);
  }, [isRunning, isSlow, index]);

  const onBeatRef = useRef(props.onBeat);
  onBeatRef.current = props.onBeat;
  const isTested = test !== null;
  useEffect(() => {
    // Under test a click is for the player to know of.
    if (isRunning && isBeatOn) onBeatRef.current(isTested ? 'tick' : beatOf(calls[index]));
  }, [isRunning, isBeatOn, isTested, calls, index]);

  const show = (next: number) => {
    setPlaying(false);
    setIndex(Math.min(last, Math.max(0, next)));
  };
  const answer = (isRight: boolean) => {
    if (!ask || !test) return;
    const { asked, right } = test;
    setTest({ asked: asked + 1, right: right + (isRight ? 1 : 0), verdict: isRight ? null : { ask, isRight } });
  };
  const begin = (next: Test | null) => {
    setTest(next);
    setIndex(0);
    setPlaying(next !== null);
  };
  const isOver = test !== null && !isHeld && test.asked === asks.length;
  const nextBeat = beats.find(({ at }) => at >= frame.count);

  return (
    <div className="pattern-book__page">
      <div className="pattern-book__stage" {...sheet.body}>
        <DoomPatternMap
          frame={frame}
          before={frames[index - 1] ?? null}
          isAnswerHidden={ask !== null}
          areMarksHidden={test !== null && !test.verdict}
          onTile={ask?.answer.kind === 'tile' ? answerTile(ask, answer) : null}
        />
        {!test && (
          <div className="pattern-book__side">
            <ol className="pattern-book__beats">
              {beats.map((beat) => (
                <li key={beat.at} aria-current={beat === nextBeat ? 'step' : undefined}>
                  <span className="pattern-book__at">{beat.word}</span>
                  {beat.click}
                </li>
              ))}
            </ol>
            <dl className="pattern-book__text">
              <dt>See</dt>
              <dd>{page.see}</dd>
              <dt>Stand</dt>
              <dd>{page.stand}</dd>
              <dt>Wait</dt>
              <dd>{page.wait}</dd>
              <dt>Pray</dt>
              <dd>{page.pray}</dd>
            </dl>
          </div>
        )}
      </div>
      <div className="pattern-book__footer">
        <p className="pattern-book__now">
          <span className="pattern-book__count" data-testid="pattern-count">
            {cue}
          </span>
          <span>{frame.events.join('. ')}</span>
        </p>
        {!test && (
          <div className="pattern-book__call">
            <span className="pattern-book__word" data-kind={calls[index].kind} data-testid="pattern-word">
              {callText(calls[index])}
            </span>
            <DoubleWarning calls={calls.slice(0, index + WARN_AHEAD + 1)} now={index} />
          </div>
        )}
        {test && (
          <div className="pattern-book__test" aria-live="polite">
            {ask && <p className="pattern-book__ask">{ask.prompt}</p>}
            {ask?.answer.kind === 'tile' && <p className="pattern-book__muted">Click it on the map.</p>}
            {ask?.answer.kind === 'prayer' && (
              <div className="pattern-book__prayers">
                {PRAYERS.map((style) => (
                  <button
                    key={style}
                    type="button"
                    className="pattern-book__prayer"
                    onClick={() => answer(ask.answer.kind === 'prayer' && ask.answer.style === style)}
                  >
                    <ProtectIcon style={style} />
                  </button>
                ))}
              </div>
            )}
            {test.verdict && (
              <>
                <p className="pattern-book__wrong">Not that one. {tell(test.verdict.ask)}</p>
                <OsrsButton onClick={() => setTest({ ...test, verdict: null })}>Go on</OsrsButton>
              </>
            )}
            <p className="pattern-book__muted" data-testid="pattern-score">
              {test.right} of {test.asked} right
              {isOver ? '. That is all of them.' : `, ${asks.length - test.asked} to go`}
            </p>
          </div>
        )}
        <DoomPatternTimeline
          frames={frames}
          calls={calls}
          index={index}
          // Under test, what is still to come would give the answers away.
          shownUntil={test ? (ask ? index - 1 : index) : last}
          onPick={test ? null : show}
        />
        <p className="pattern-book__key">
          Say it aloud, a word a tick. Gold is a click, red is two clicks at once, and a number or wait is no click.
        </p>
        <div className="pattern-book__controls">
          {test ? (
            <OsrsButton onClick={() => begin(null)}>Stop the test</OsrsButton>
          ) : (
            <>
              <OsrsButton
                variant="primary"
                onClick={() => {
                  if (index === last) setIndex(0);
                  setPlaying(!isRunning);
                }}
              >
                {isRunning ? 'Pause' : 'Play'}
              </OsrsButton>
              <OsrsButton onClick={() => show(index - 1)} disabled={index === 0}>
                Back a tick
              </OsrsButton>
              <OsrsButton onClick={() => show(index + 1)} disabled={index === last}>
                On a tick
              </OsrsButton>
            </>
          )}
          <OsrsCheckbox label="Half speed" checked={isSlow} onChange={() => setSlow(!isSlow)} />
          <OsrsCheckbox label="Call beat" checked={isBeatOn} onChange={onBeatToggle} />
          <span className="pattern-book__spacer" />
          {asks.length > 0 && (!test || isOver) && (
            <OsrsButton onClick={() => begin(NEW_TEST)}>{isOver ? 'Test me again' : 'Test me'}</OsrsButton>
          )}
          {drill && <OsrsButton onClick={() => onPractice(drill)}>Practice in the fight</OsrsButton>}
        </div>
      </div>
    </div>
  );
};

const answerTile =
  (ask: DelveAsk, answer: (isRight: boolean) => void) =>
  (tile: Coordinate): void =>
    answer(ask.answer.kind === 'tile' && ask.answer.isRight(tile));

const PRAYER_NAME = { magic: 'Protect from Magic', range: 'Protect from Missiles' } as const;
const tell = ({ answer }: DelveAsk): string =>
  answer.kind === 'prayer' ? `It is ${PRAYER_NAME[answer.style]}.` : 'The map shows where.';
