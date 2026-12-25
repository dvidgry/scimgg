import type React from 'react';
import type { DelveLesson } from '../encounters/doom/delveLearn';
import './OutcomeLessons.css';

/** On an end screen: how each part a guide's Learn mode teaches went in the fight, and what was missed. */
export const OutcomeLessons: React.FC<{ readonly lessons: readonly DelveLesson[] }> = ({ lessons }) =>
  lessons.length > 0 && (
    <section className="outcome-lessons" aria-label="Learn mode">
      <h2 className="outcome-lessons__heading">Learn mode</h2>
      <dl className="outcome-lessons__list">
        {lessons.map(({ name, score, misses }) => (
          <div key={name} className="outcome-lessons__row">
            <dt>{name}</dt>
            <dd>{score}</dd>
            {misses.map((miss) => (
              <dd key={miss} className="outcome-lessons__miss">
                {miss}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </section>
  );
