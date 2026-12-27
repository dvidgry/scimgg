// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { EncounterSnapshot } from '../../../core/encounters/snapshot';
import { NylocasStatus } from '../NylocasStatus';
import type { NylocasNextCall, NylocasPublicState } from '../snapshot';

const call: NylocasNextCall = {
  weapon: 'scythe',
  ticks: 0,
  wave: 12,
  lane: 'east',
  size: 1,
  split: false,
  flicker: false,
  targets: 2,
  called: true,
  stand: [34, 25],
};
const room: NylocasPublicState = {
  role: 'melee',
  wave: 12,
  alive: 12,
  cap: 12,
  nextCheckTick: 53,
  stalls: [{ wave: 12, tick: 45, alive: 12 }],
  bossTick: null,
  calls: { hit: 3, missed: 1 },
  marks: [],
  now: call,
  next: { ...call, weapon: 'sulphur', ticks: 4, wave: 13, lane: 'south', targets: 1, flicker: true },
  cast: null,
  bots: [],
};

function show(state: NylocasPublicState, showGuide = true) {
  const snapshot: EncounterSnapshot = { kind: 'nylocas', state, visuals: {} };
  render(
    <NylocasStatus snapshot={snapshot} cycle={1500} currentTick={50} showGuide={showGuide} onClick={() => false} />,
  );
}

describe("the Nylocas' call panel", () => {
  it("gives the reason for Dinh's special", () => {
    show({ ...room, now: { ...call, weapon: 'bulwark', lane: 'south', size: 2, targets: 4, why: 'behind, 4 melees' } });
    expect(screen.getByText("DINH'S SPEC 12 south big x4 (behind, 4 melees) NOW")).toBeTruthy();
  });

  it('says when a whole set goes on for a call', () => {
    show({ ...room, now: { ...call, lane: 'west', fullSwitch: true } });
    expect(screen.getByText('SCYTHE 12 west small double (full switch) NOW')).toBeTruthy();
  });

  it('says the room, the hit now and the one after it', () => {
    show(room);
    expect(screen.getByText('Wave 12 · 12/12 up · next in 3 · 1 stall').className).toContain('--full');
    expect(screen.getByText('SCYTHE 12 east small double NOW')).toBeTruthy();
    expect(screen.getByText('SULPHUR 13 south small flicker in 4')).toBeTruthy();
    expect(screen.getByText('Calls 3/4')).toBeTruthy();
  });

  it('keeps the count and drops the calls with the guide off', () => {
    show(room, false);
    expect(screen.getByText('Wave 12 · 12/12 up · next in 3 · 1 stall')).toBeTruthy();
    expect(screen.queryByText(/SCYTHE|SULPHUR/)).toBeNull();
  });

  it('says when the boss would spawn once the room is clear', () => {
    show({ ...room, wave: 31, alive: 0, nextCheckTick: null, stalls: [], bossTick: 292, now: null, next: null });
    expect(screen.getByText('Wave 31 · 0/12 up · Boss spawn 2:55.2')).toBeTruthy();
  });

  it('names a place to be, and no hit, for splits still to drop, and counts to the drop', () => {
    show({ ...room, now: { ...call, weapon: 'sulphur', split: true, targets: 1, ticks: 5, dropsIn: 3 }, next: null });
    expect(screen.getByText('BE READY 12 splits in 3')).toBeTruthy();
    expect(screen.queryByText(/SULPHUR/)).toBeNull();
  });

  it('calls a split a split', () => {
    show({ ...room, now: { ...call, split: true, targets: 1 }, next: null });
    expect(screen.getByText('SCYTHE 12 split NOW')).toBeTruthy();
  });
});
