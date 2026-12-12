import { findUserBySession } from '~/helpers/functions';
import { getSession } from '~/helpers/getServerSession';
import { NextApiRequest, NextApiResponse } from 'next';
import ApiResponse from '~/helpers/functions/apiResponse';
import { ConfigService } from '~/services';
import { getUnixTime } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';
import {
  BorgWarehouseApiResponse,
  IntegrationTokenType,
  TokenPermissionsType,
  TokenScopeType,
} from '~/types';
import { isValidTokenScope } from '~/helpers/functions/tokenScope';

export default async function handler(
  req: NextApiRequest & { body: Partial<IntegrationTokenType> },
  res: NextApiResponse<
    BorgWarehouseApiResponse | { token: string } | Omit<IntegrationTokenType, 'token'>[]
  >
) {
  // Auth
  const session = await getSession(req, res);
  if (!session) {
    return ApiResponse.unauthorized(res);
  }

  if (req.method == 'POST') {
    try {
      await validateRequestBody(req);
    } catch (error) {
      if (error instanceof Error) {
        return ApiResponse.badRequest(res, error.message);
      }
      return ApiResponse.badRequest(res, 'Invalid request data');
    }

    try {
      const { name, permissions, scope } = req.body as IntegrationTokenType;

      const usersList = await ConfigService.getUsersList();
      const user = findUserBySession(usersList, session);
      if (!user) {
        return ApiResponse.unauthorized(res);
      }

      const isTokenNameAlreadyExists = user.tokens?.some((t) => t.name === name);
      if (isTokenNameAlreadyExists) {
        return ApiResponse.badRequest(res, 'Token name already exists');
      }

      const newToken: IntegrationTokenType = {
        token: uuidv4(),
        name,
        permissions,
        scope,
        creation: getUnixTime(new Date()),
      };

      const updatedUsersList = usersList.map((u) => {
        if (u.username === user.username) {
          u.tokens = u.tokens ? [...u.tokens, newToken] : [newToken];
        }
        return u;
      });

      await ConfigService.updateUsersList(updatedUsersList);
      return res.status(200).json({ token: newToken.token });
    } catch (error) {
      console.log(error);
      return ApiResponse.serverError(res, error);
    }
  } else if (req.method == 'GET') {
    try {
      const usersList = await ConfigService.getUsersList();
      const user = findUserBySession(usersList, session);
      if (!user) {
        return ApiResponse.unauthorized(res);
      }
      // Send the token list without the token value
      const tokenList: Omit<IntegrationTokenType, 'token'>[] =
        user.tokens?.map((t) => ({
          name: t.name,
          creation: t.creation,
          permissions: t.permissions,
          scope: t.scope,
        })) || [];

      return res.status(200).json(tokenList);
    } catch (error) {
      console.log(error);
      return ApiResponse.serverError(res, error);
    }
  } else if (req.method == 'DELETE') {
    try {
      const usersList = await ConfigService.getUsersList();
      const user = findUserBySession(usersList, session);
      if (!user) {
        return ApiResponse.unauthorized(res);
      }

      const { name } = req.body;
      if (!name) {
        return ApiResponse.badRequest(res, 'Missing token name');
      }

      const isTokenNameExists = user.tokens?.some((t) => t.name === name);
      if (!isTokenNameExists) {
        return ApiResponse.badRequest(res, 'Token name not found');
      }

      const updatedUsersList = usersList.map((u) => {
        if (u.username === user.username) {
          u.tokens = u.tokens?.filter((t) => t.name !== name);
        }
        return u;
      });

      await ConfigService.updateUsersList(updatedUsersList);
      return ApiResponse.success(res, 'Token deleted');
    } catch (error) {
      console.log(error);
      return ApiResponse.serverError;
    }
  } else {
    return ApiResponse.methodNotAllowed(res);
  }
}

const validateRequestBody = async (
  req: NextApiRequest & {
    body: { name: string; permissions: TokenPermissionsType; scope?: TokenScopeType };
  }
) => {
  const { name, permissions, scope } = req.body as {
    name: string;
    permissions: TokenPermissionsType;
    scope?: TokenScopeType;
  };
  if (!name || !permissions || scope === undefined) {
    throw new Error('Missing required fields');
  }
  if (
    typeof permissions.create !== 'boolean' ||
    typeof permissions.read !== 'boolean' ||
    typeof permissions.update !== 'boolean' ||
    typeof permissions.delete !== 'boolean'
  ) {
    throw new Error('Invalid permissions');
  }
  const nameRegex = new RegExp('^[a-zA-Z0-9_-]{1,25}$');
  if (!nameRegex.test(name)) {
    throw new Error('Your token name is not valid');
  }
  if (!isValidTokenScope(scope)) {
    throw new Error('Invalid scope');
  }
  if (permissions.create && scope !== 'all') {
    throw new Error('Repository-scoped tokens cannot have create permission');
  }
  if (scope !== 'all') {
    if (new Set(scope).size !== scope.length) {
      throw new Error('Scope contains duplicate repositories');
    }
    const repoList = await ConfigService.getRepoList();
    const repositoryNames = repoList.map((repo) => repo.repositoryName);
    if (!scope.every((repositoryName) => repositoryNames.includes(repositoryName))) {
      throw new Error('Scope contains an unknown repository');
    }
  }
};
