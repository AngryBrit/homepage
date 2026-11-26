import { useSyncExternalStore } from "react";

// Shared ticking clock: one interval for every subscriber; null during SSR
// so server and client markup match.
const clock = { now: null, timer: null, listeners: new Set() };

function subscribeClock(listener) {
  clock.listeners.add(listener);
  if (!clock.timer) {
    clock.now = Date.now();
    clock.timer = setInterval(() => {
      clock.now = Date.now();
      clock.listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    clock.listeners.delete(listener);
    if (!clock.listeners.size) {
      clearInterval(clock.timer);
      clock.timer = null;
    }
  };
}

function getClock() {
  if (clock.now === null) clock.now = Date.now();
  return clock.now;
}

const getServerValue = () => null;

// Current time in ms, updated every second (null on the server).
export function useNow() {
  return useSyncExternalStore(subscribeClock, getClock, getServerValue);
}

// Time of the most recent successful data fetch, fed by SWR's onSuccess.
const updates = { at: null, listeners: new Set() };

export function markUpdated() {
  updates.at = Date.now();
  updates.listeners.forEach((l) => l());
}

function subscribeUpdates(listener) {
  updates.listeners.add(listener);
  return () => updates.listeners.delete(listener);
}

export function useLastUpdated() {
  return useSyncExternalStore(subscribeUpdates, () => updates.at, getServerValue);
}
