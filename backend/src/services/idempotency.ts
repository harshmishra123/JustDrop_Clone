import type { SocialPlatform } from "../models/SocialConnection";

export interface JobTargetInput {
  userId: string;
  reelId: string;
  connectionId: string;
  platform: SocialPlatform;
  caption: string;
  idempotencyKey: string;
}

export interface MinimalJobRecord extends JobTargetInput {
  id: string;
  status: string;
}

export interface IdempotencyPlan {
  existing: MinimalJobRecord[];
  toCreate: JobTargetInput[];
}

export function buildIdempotencyKey(
  userId: string,
  reelId: string,
  connectionId: string,
  idempotencyKey: string
): string {
  return `${userId}::${reelId}::${connectionId}::${idempotencyKey}`;
}

/**
 * Pure helper verifying which PublishJobs already exist for `(userId, reelId, connectionId, idempotencyKey)`
 * vs which new jobs must be created. Guarantees retried requests never double-publish.
 */
export function planIdempotentJobs(
  targets: JobTargetInput[],
  existingJobs: MinimalJobRecord[]
): IdempotencyPlan {
  const existingMap = new Map<string, MinimalJobRecord>();
  for (const job of existingJobs) {
    const key = buildIdempotencyKey(
      job.userId,
      job.reelId,
      job.connectionId,
      job.idempotencyKey
    );
    existingMap.set(key, job);
  }

  const seenRequestKeys = new Set<string>();
  const existing: MinimalJobRecord[] = [];
  const toCreate: JobTargetInput[] = [];

  for (const target of targets) {
    const key = buildIdempotencyKey(
      target.userId,
      target.reelId,
      target.connectionId,
      target.idempotencyKey
    );

    if (seenRequestKeys.has(key)) {
      continue;
    }
    seenRequestKeys.add(key);

    const found = existingMap.get(key);
    if (found) {
      existing.push(found);
    } else {
      toCreate.push(target);
    }
  }

  return { existing, toCreate };
}
