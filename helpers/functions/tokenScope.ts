import { TokenScopeType } from '~/types';
import repositoryNameCheck from './repositoryNameCheck';

// Returns true when a token scope grants access to the given repository.
export const isRepoInTokenScope = (scope: TokenScopeType, repositoryName: string): boolean =>
  scope === 'all' || scope.includes(repositoryName);

// A valid scope is either 'all' or a non-empty array of repositoryName slugs.
export const isValidTokenScope = (scope: unknown): scope is TokenScopeType => {
  if (scope === 'all') {
    return true;
  }
  if (!Array.isArray(scope) || scope.length === 0) {
    return false;
  }
  return scope.every((repositoryName) => repositoryNameCheck(repositoryName));
};
