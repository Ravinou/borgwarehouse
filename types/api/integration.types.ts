// 'all' grants access to every repository, an array restricts it to the listed
// repositoryName slugs (non-empty).
export type TokenScopeType = 'all' | string[];

export type IntegrationTokenType = {
  token: string;
  name: string;
  creation: number;
  expiration?: number;
  permissions: TokenPermissionsType;
  // Optional only to tolerate legacy users.json entries. Tokens without a
  // valid scope are rejected by the auth service.
  scope?: TokenScopeType;
};

export type TokenAuthContextType = {
  tokenName: string;
  username: string;
  permissions: TokenPermissionsType;
  scope: TokenScopeType;
};

export type TokenPermissionsType = {
  create: boolean;
  read: boolean;
  update: boolean;
  delete: boolean;
};

export enum TokenPermissionEnum {
  CREATE = 'create',
  READ = 'read',
  UPDATE = 'update',
  DELETE = 'delete',
}
