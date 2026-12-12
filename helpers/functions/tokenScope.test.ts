import { describe, it, expect } from 'vitest';
import { isRepoInTokenScope, isValidTokenScope } from './tokenScope';

describe('tokenScope', () => {
  describe('isRepoInTokenScope', () => {
    it('should allow any repository for the all scope', () => {
      expect(isRepoInTokenScope('all', 'a1b2c3d4')).toBe(true);
    });

    it('should allow a repository listed in the scope', () => {
      expect(isRepoInTokenScope(['a1b2c3d4', 'deadbeef'], 'deadbeef')).toBe(true);
    });

    it('should deny a repository not listed in the scope', () => {
      expect(isRepoInTokenScope(['a1b2c3d4'], 'deadbeef')).toBe(false);
    });
  });

  describe('isValidTokenScope', () => {
    it('should accept the all scope', () => {
      expect(isValidTokenScope('all')).toBe(true);
    });

    it('should accept a non-empty array of repository names', () => {
      expect(isValidTokenScope(['a1b2c3d4', 'deadbeef'])).toBe(true);
    });

    it('should reject an empty array', () => {
      expect(isValidTokenScope([])).toBe(false);
    });

    it('should reject an invalid repository name', () => {
      expect(isValidTokenScope(['not-a-repo'])).toBe(false);
    });

    it('should reject non-scope values', () => {
      expect(isValidTokenScope(undefined)).toBe(false);
      expect(isValidTokenScope(null)).toBe(false);
      expect(isValidTokenScope({ repositories: 'all' })).toBe(false);
    });
  });
});
