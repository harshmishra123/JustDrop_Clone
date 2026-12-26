import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planIdempotentJobs, type JobTargetInput } from "../src/services/idempotency";

describe("Publish job idempotency planner", () => {
  const baseTarget = (overrides: Partial<JobTargetInput> = {}): JobTargetInput => ({
    userId: "uid-123",
    reelId: "reel-abc",
    connectionId: "conn-ig-1",
    platform: "instagram",
    caption: "Check out our new drop!",
    idempotencyKey: "idem-key-0001",
    ...overrides,
  });

  it("creates jobs when no matching jobs exist yet", () => {
    const ig = baseTarget();
    const yt = baseTarget({ connectionId: "conn-yt-1", platform: "youtube" });

    const plan = planIdempotentJobs([ig, yt], []);
    assert.equal(plan.existing.length, 0);
    assert.equal(plan.toCreate.length, 2);
  });

  it("returns existing jobs on duplicate idempotencyKey without recreating", () => {
    const ig = baseTarget();
    const yt = baseTarget({ connectionId: "conn-yt-1", platform: "youtube" });

    const plan = planIdempotentJobs(
      [ig, yt],
      [
        { ...ig, id: "job-1", status: "published" },
        { ...yt, id: "job-2", status: "processing" },
      ]
    );
    assert.equal(plan.toCreate.length, 0);
    assert.equal(plan.existing.length, 2);
    assert.equal(plan.existing[0].id, "job-1");
    assert.equal(plan.existing[1].id, "job-2");
  });

  it("only creates missing targets on partial retry", () => {
    const ig = baseTarget();
    const yt = baseTarget({ connectionId: "conn-yt-1", platform: "youtube" });

    const plan = planIdempotentJobs([ig, yt], [{ ...ig, id: "job-1", status: "published" }]);
    assert.equal(plan.existing.length, 1);
    assert.equal(plan.existing[0].connectionId, "conn-ig-1");
    assert.equal(plan.toCreate.length, 1);
    assert.equal(plan.toCreate[0].connectionId, "conn-yt-1");
  });

  it("creates new jobs when a new idempotencyKey is supplied", () => {
    const oldJob = { ...baseTarget({ idempotencyKey: "idem-old" }), id: "job-old", status: "published" };
    const newAttempt = baseTarget({ idempotencyKey: "idem-new" });

    const plan = planIdempotentJobs([newAttempt], [oldJob]);
    assert.equal(plan.existing.length, 0);
    assert.equal(plan.toCreate.length, 1);
  });

  it("deduplicates repeated connectionIds within the same request", () => {
    const ig = baseTarget();
    const plan = planIdempotentJobs([ig, ig], []);
    assert.equal(plan.toCreate.length, 1);
  });
});
