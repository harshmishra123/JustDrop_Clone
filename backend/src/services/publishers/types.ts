import type { ISocialConnection } from "../../models/SocialConnection";
import type { IReel } from "../../models/Reel";
import type { IPublishJob } from "../../models/PublishJob";

export interface PublishResult {
  externalPostId: string;
  externalUrl: string;
  updatedAccessToken?: string;
  updatedTokenExpiresAt?: Date;
}

export class PublishError extends Error {
  public readonly code: string;
  public readonly needsReconnect: boolean;
  public readonly retryable: boolean;

  constructor(
    message: string,
    opts: { code: string; needsReconnect?: boolean; retryable?: boolean }
  ) {
    super(message);
    this.name = "PublishError";
    this.code = opts.code;
    this.needsReconnect = Boolean(opts.needsReconnect);
    this.retryable = Boolean(opts.retryable);
  }
}

export interface PublisherAdapter {
  publishReel(
    connection: ISocialConnection,
    reel: IReel,
    job: IPublishJob
  ): Promise<PublishResult>;
}
