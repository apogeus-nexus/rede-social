import { describe, expect, it } from 'vitest';
import { bootstrapSchema } from '../src/bootstrap';
import { REAL_TENANT_DEFAULT_MODULES, TOGGLEABLE_MODULES } from '../src/modules';

describe('12.12-01 - the module key list (D-1001, VID-04)', () => {
  it('has thirteen keys and `videos` is appended LAST, after `profile_form`', () => {
    expect(TOGGLEABLE_MODULES).toHaveLength(13);
    expect(TOGGLEABLE_MODULES.at(-1)).toBe('videos');
    expect(TOGGLEABLE_MODULES.at(-2)).toBe('profile_form');
  });

  it('does not put `videos` in the default set of a new tenant yet (plan 02 owns that with its migration)', () => {
    expect(REAL_TENANT_DEFAULT_MODULES as readonly string[]).not.toContain('videos');
  });

  it('is accepted by the strict bootstrap schema in `modules[].key`', () => {
    const shape = bootstrapSchema.shape.modules.element.shape.key;
    expect(shape.safeParse('videos').success).toBe(true);
    expect(shape.safeParse('film').success).toBe(false);
  });
});
