import { describe, expect, it } from 'vitest';
import { ActiveTimeTracker } from './activeTime';

function clockAt(start = 0) {
  const clock = { ms: start, now: () => clock.ms };
  return clock;
}

describe('ActiveTimeTracker', () => {
  it('counts time between activity marks and excludes paused time', () => {
    const clock = clockAt(1000);
    const tracker = new ActiveTimeTracker(clock.now, 60_000);
    tracker.start();
    clock.ms = 3000;
    tracker.mark();
    clock.ms = 4000;
    tracker.pause();
    expect(tracker.totalMs).toBe(3000);

    clock.ms = 50_000;
    tracker.mark();
    expect(tracker.totalMs).toBe(3000);
    expect(tracker.running).toBe(false);

    tracker.start();
    clock.ms = 51_500;
    expect(tracker.totalMs).toBe(4500);
    tracker.mark();
    expect(tracker.totalMs).toBe(4500);
  });

  it('caps each idle gap so an unattended session does not inflate practice time', () => {
    const clock = clockAt();
    const tracker = new ActiveTimeTracker(clock.now, 5000);
    tracker.start();
    clock.ms = 2000;
    tracker.mark();
    clock.ms = 600_000;
    expect(tracker.totalMs).toBe(7000);
    tracker.mark();
    clock.ms = 601_000;
    tracker.pause();
    expect(tracker.totalMs).toBe(8000);
  });

  it('reset discards accumulated time and stops counting', () => {
    const clock = clockAt();
    const tracker = new ActiveTimeTracker(clock.now);
    tracker.start();
    clock.ms = 1000;
    tracker.mark();
    tracker.reset();
    expect(tracker.running).toBe(false);
    clock.ms = 5000;
    expect(tracker.totalMs).toBe(0);
  });
});
