import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';
import YAML from 'yaml';

const WORKFLOW = join(
  resolve(__dirname, '..', '..'),
  '.github',
  'workflows',
  'review-gate.yml'
);

type Step = {
  id?: string;
  name?: string;
  if?: string;
  env?: Record<string, string>;
  'continue-on-error'?: boolean;
};

describe('review-gate comment job', () => {
  const workflow = YAML.parse(readFileSync(WORKFLOW, 'utf8')) as {
    jobs: { comment: { if: string; steps: Step[] } };
  };
  const { comment } = workflow.jobs;

  it('reports a failed review job but not a cancelled run', () => {
    expect(comment.if).toContain('!cancelled()');
    expect(comment.if).not.toContain('always()');
  });

  it('still posts when the artifact download fails', () => {
    const download = comment.steps.find((step) => step.id === 'download');
    const post = comment.steps.at(-1);
    expect(download?.['continue-on-error']).toBe(true);
    expect(post?.name).toBe('Post the sticky comment');
    expect(post?.if).toBeUndefined();
    expect(post?.env?.DOWNLOAD).toBe('${{ steps.download.outcome }}');
  });
});
