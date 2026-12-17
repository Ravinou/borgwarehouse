import { getSession } from '~/helpers/getServerSession';
import { NextApiRequest, NextApiResponse } from 'next';
import { BorgWarehouseApiResponse, Repository, TokenScopeType } from '~/types';
import ApiResponse from '~/helpers/functions/apiResponse';
import { ConfigService, AuthService, ShellService } from '~/services';
import { isSshPubKeyDuplicate, isValidStorageTarget } from '~/helpers/functions';
import { isRepoInTokenScope } from '~/helpers/functions/tokenScope';
import { isValidRepoIcon } from '~/Components/Repo/repoIcons';
import { getUnixTime } from 'date-fns';
import { withRepoListLock } from '~/lib/repo-list-lock';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<
    BorgWarehouseApiResponse | { repoList: Repository[] } | { id: number; repositoryName: string }
  >
) {
  const session = await getSession(req, res);
  const { authorization } = req.headers;
  if (!session && !authorization) {
    return ApiResponse.unauthorized(res);
  }

  if (req.method == 'GET') {
    let tokenScope: TokenScopeType = 'all';
    try {
      if (!session && authorization) {
        const auth = await AuthService.tokenController(req.headers);
        if (!auth) {
          return ApiResponse.unauthorized(res, 'Invalid API key');
        }
        if (!auth.permissions.read) {
          return ApiResponse.forbidden(res, 'Insufficient permissions');
        }
        tokenScope = auth.scope;
      }
    } catch (error) {
      return ApiResponse.serverError(res, error);
    }

    try {
      const repoList = await ConfigService.getRepoList();
      const scopedRepoList = repoList.filter((repo) =>
        isRepoInTokenScope(tokenScope, repo.repositoryName)
      );

      return res.status(200).json({ repoList: scopedRepoList });
    } catch (error) {
      return ApiResponse.serverError(res, error);
    }
  } else if (req.method == 'POST') {
    try {
      if (!session && authorization) {
        const auth = await AuthService.tokenController(req.headers);
        if (!auth) {
          return ApiResponse.unauthorized(res, 'Invalid API key');
        }
        if (!auth.permissions.create) {
          return ApiResponse.forbidden(res, 'Insufficient permissions');
        }
        if (auth.scope !== 'all') {
          return ApiResponse.forbidden(res, 'Repository-scoped tokens cannot create repositories');
        }
      }
    } catch (error) {
      return ApiResponse.serverError(res, error);
    }

    try {
      validatePOSTRequestBody(req);
    } catch (error) {
      if (error instanceof Error) {
        return ApiResponse.badRequest(res, error.message);
      }
      return ApiResponse.badRequest(res, 'Invalid request data');
    }

    try {
      return await withRepoListLock(async () => {
        const {
          alias,
          sshPublicKey,
          storageSize,
          comment,
          alert,
          lanCommand,
          appendOnlyMode,
          icon,
          storageTarget,
        } = req.body;
        const repoList = await ConfigService.getRepoList();

        if (sshPublicKey && isSshPubKeyDuplicate(sshPublicKey, repoList)) {
          return res.status(409).json({
            status: 409,
            message:
              'The SSH key is already used in another repository. Please use another key or delete the key from the other repository.',
          });
        }

        const newRepo: Repository = {
          id: repoList.length > 0 ? Math.max(...repoList.map((repo) => repo.id)) + 1 : 0,
          alias: alias,
          repositoryName: '',
          status: false,
          lastSave: 0,
          lastStatusAlertSend: getUnixTime(new Date()),
          alert: alert ?? 0,
          storageSize: storageSize,
          storageUsed: 0,
          sshPublicKey: sshPublicKey,
          comment: comment ?? '',
          lanCommand: lanCommand ?? false,
          appendOnlyMode: appendOnlyMode ?? false,
          icon: isValidRepoIcon(icon) ? icon : undefined,
          storageTarget: storageTarget || undefined,
        };

        const { stdout } = await ShellService.createRepo(
          newRepo.sshPublicKey,
          newRepo.storageSize,
          newRepo.appendOnlyMode ?? false,
          newRepo.storageTarget
        );
        if (!stdout) {
          return ApiResponse.serverError(res, 'Error creating repository');
        }

        newRepo.repositoryName = stdout.trim();
        const updatedRepoList = [...repoList, newRepo];
        await ConfigService.updateRepoList(updatedRepoList, true);

        return res.status(200).json({ id: newRepo.id, repositoryName: newRepo.repositoryName });
      });
    } catch (error) {
      console.log(error);
      return ApiResponse.serverError(res, error as string);
    }
  } else {
    return ApiResponse.methodNotAllowed(res);
  }
}

const validatePOSTRequestBody = (req: NextApiRequest) => {
  const {
    alias,
    sshPublicKey,
    storageSize,
    comment,
    alert,
    lanCommand,
    appendOnlyMode,
    icon,
    storageTarget,
  } = req.body;
  // Required fields
  if (!alias || typeof alias !== 'string') {
    throw new Error('Alias must be a non-empty string');
  }
  if (!sshPublicKey || typeof sshPublicKey !== 'string') {
    throw new Error('SSH Public Key must be a non-empty string');
  }
  if (typeof storageSize !== 'number' || storageSize <= 0 || !Number.isInteger(storageSize)) {
    throw new Error('Storage Size must be a positive integer');
  }
  // Optional fields
  if (comment != undefined && typeof comment !== 'string') {
    throw new Error('Comment must be a string');
  }
  if (alert != undefined && typeof alert !== 'number') {
    throw new Error('Alert must be a number');
  }
  if (lanCommand != undefined && typeof lanCommand !== 'boolean') {
    throw new Error('Lan Command must be a boolean');
  }
  if (appendOnlyMode != undefined && typeof appendOnlyMode !== 'boolean') {
    throw new Error('Append Only Mode must be a boolean');
  }
  if (icon != undefined && !isValidRepoIcon(icon)) {
    throw new Error('Icon must be a valid icon name');
  }
  if (storageTarget != undefined) {
    if (typeof storageTarget !== 'string') {
      throw new Error('Storage Target must be a string');
    }
    if (storageTarget !== '' && !isValidStorageTarget(storageTarget)) {
      throw new Error('Storage Target must be one of the configured STORAGE_TARGETS');
    }
  }
};
