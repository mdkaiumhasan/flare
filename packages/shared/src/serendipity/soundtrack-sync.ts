export const MAX_SYNC_OFFSET_SEC = 5; // ±5s playback window for musical alignment

export interface TrackPlaybackState {
  readonly userId: string;
  readonly isrc: string;
  readonly offsetSec: number;
  readonly reportedAtUnixMs: number;
}

export interface SoundtrackSyncMatchResult {
  readonly isSynced: boolean;
  readonly offsetDiffSec: number;
  readonly isrc: string;
}

export interface MusicPodCluster {
  readonly isrc: string;
  readonly userIds: string[];
  readonly averageOffsetSec: number;
}

/**
 * Validates and normalizes an ISRC code (12 characters, alphanumeric).
 */
export function normalizeIsrc(isrc: string): string {
  const cleaned = isrc.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== 12) {
    throw new Error(`Invalid ISRC format: ${isrc}. Expected 12 alphanumeric characters.`);
  }
  return cleaned;
}

/**
 * Evaluates whether two users are experiencing Soundtrack Synchronicity.
 * Match criteria: Identical track (ISRC) and |offsetA - offsetB| <= 5s.
 */
export function evaluateSoundtrackSync(
  stateA: { isrc: string; offsetSec: number },
  stateB: { isrc: string; offsetSec: number },
  maxOffsetDelta = MAX_SYNC_OFFSET_SEC,
): SoundtrackSyncMatchResult {
  const isrcA = normalizeIsrc(stateA.isrc);
  const isrcB = normalizeIsrc(stateB.isrc);

  if (isrcA !== isrcB) {
    return { isSynced: false, offsetDiffSec: Infinity, isrc: '' };
  }

  const offsetDiff = Math.abs(stateA.offsetSec - stateB.offsetSec);
  const isSynced = offsetDiff <= maxOffsetDelta;

  return {
    isSynced,
    offsetDiffSec: Math.round(offsetDiff * 100) / 100,
    isrc: isrcA,
  };
}

/**
 * Groups active listeners into synchronized music pods based on ISRC and temporal proximity.
 */
export function findSoundtrackClusters(
  listeners: readonly TrackPlaybackState[],
  maxOffsetDelta = MAX_SYNC_OFFSET_SEC,
): MusicPodCluster[] {
  const byIsrc = new Map<string, TrackPlaybackState[]>();

  for (const listener of listeners) {
    try {
      const isrc = normalizeIsrc(listener.isrc);
      const list = byIsrc.get(isrc);
      if (!list) {
        byIsrc.set(isrc, [{ ...listener, isrc }]);
      } else {
        list.push({ ...listener, isrc });
      }
    } catch {
      // Ignore invalid ISRCs
    }
  }

  const clusters: MusicPodCluster[] = [];

  for (const [isrc, list] of byIsrc.entries()) {
    if (list.length < 2) continue;

    // Sort by offsetSec
    const sorted = [...list].sort((a, b) => a.offsetSec - b.offsetSec);
    const first = sorted[0];
    if (!first) continue;
    let currentCluster: TrackPlaybackState[] = [first];

    for (let i = 1; i < sorted.length; i++) {
      const current = sorted[i];
      const prev = currentCluster[currentCluster.length - 1];
      if (!current || !prev) continue;

      if (current.offsetSec - prev.offsetSec <= maxOffsetDelta) {
        currentCluster.push(current);
      } else {
        if (currentCluster.length >= 2) {
          const avgOffset = currentCluster.reduce((sum, u) => sum + u.offsetSec, 0) / currentCluster.length;
          clusters.push({
            isrc,
            userIds: currentCluster.map((u) => u.userId),
            averageOffsetSec: Math.round(avgOffset * 10) / 10,
          });
        }
        currentCluster = [current];
      }
    }

    if (currentCluster.length >= 2) {
      const avgOffset = currentCluster.reduce((sum, u) => sum + u.offsetSec, 0) / currentCluster.length;
      clusters.push({
        isrc,
        userIds: currentCluster.map((u) => u.userId),
        averageOffsetSec: Math.round(avgOffset * 10) / 10,
      });
    }
  }

  return clusters;
}
