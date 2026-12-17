import { getSession } from '~/helpers/getServerSession';
import { NextApiRequest, NextApiResponse } from 'next';
import { BorgWarehouseApiResponse, Repository } from '~/types';
import ApiResponse from '~/helpers/functions/apiResponse';
import { ConfigService, AuthService, ShellService } from '~/services';
import { isSshPubKeyDuplicate } from '~/helpers/functions';
import { isRepoInTokenScope } from '~/helpers/functions/tokenScope';
import { isValidRepoIcon } from '~/Components/Repo/repoIcons';
import repositoryNameCheck from '~/helpers/functions/repositoryNameCheck';
import { withRepoListLock } from '~/lib/repo-list-lock';

export default async function handler(
  req: NextApiRequest & { body: Partial<Repository> },
  res: NextApiResponse<BorgWarehouseApiResponse | { repo: Repository }>
) {
  const session = await getSession(req, res);
  const { authorization } = req.headers;
  if (!session && !authorization) {
    return ApiResponse.unauthorized(res);
  }

  // Validate slug
  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug;
  if (!slug || !repositoryNameCheck(slug)) {
    return ApiResponse.badRequest(
      res,
      'Slug must be a valid repository name (8-character hexadecimal string)'
    );
  }

  if (req.method == 'GET') {
    try {
      if (!session && authorization) {
        const auth = await AuthService.tokenController(req.headers);
        if (!auth) {
          return ApiResponse.unauthorized(res, 'Invalid API key');
        }
        if (!auth.permissions.read || !isRepoInTokenScope(auth.scope, slug)) {
          return ApiResponse.forbidden(res, 'Insufficient permissions');
        }
      }
    } catch (error) {
      return ApiResponse.serverError(res, error);
    }

    try {
      const repoList = await ConfigService.getRepoList();

      const repo = repoList.find((repo) => repo.repositoryName === slug);
      if (!repo) {
        return ApiResponse.notFound(res, 'No repository with name ' + slug);
      }

      return res.status(200).json({ repo });
    } catch (error) {
      return ApiResponse.serverError(res, error);
    }
  } else if (req.method == 'PATCH') {
    try {
      if (!session && authorization) {
        const auth = await AuthService.tokenController(req.headers);
        if (!auth) {
          return ApiResponse.unauthorized(res, 'Invalid API key');
        }
        if (!auth.permissions.update || !isRepoInTokenScope(auth.scope, slug)) {
          return ApiResponse.forbidden(res, 'Insufficient permissions');
        }
      }
    } catch (error) {
      return ApiResponse.serverError(res, error);
    }

    try {
      validatePatchRequestBody(req);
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
        } = req.body;
        const repoList = await ConfigService.getRepoList();
        const repo = repoList.find((repo) => repo.repositoryName === slug);
        if (!repo) {
          return ApiResponse.notFound(res, 'Repository not found');
        }

        if (repo.archived) {
          return ApiResponse.forbidden(
            res,
            'Repository is archived (read-only). Unarchive it first.'
          );
        }

        const filteredRepoList = repoList.filter((repo) => repo.repositoryName !== slug);
        if (sshPublicKey && isSshPubKeyDuplicate(sshPublicKey, filteredRepoList)) {
          return res.status(409).json({
            status: 409,
            message:
              'The SSH key is already used in another repository. Please use another key or delete the key from the other repository.',
          });
        }

        const updatedRepo: Repository = {
          ...repo,
          alias: alias ?? repo.alias,
          sshPublicKey: sshPublicKey ?? repo.sshPublicKey,
          storageSize: storageSize ?? repo.storageSize,
          comment: comment ?? repo.comment,
          alert: alert ?? repo.alert,
          lanCommand: lanCommand ?? repo.lanCommand,
          appendOnlyMode: appendOnlyMode ?? repo.appendOnlyMode,
          icon: icon ?? repo.icon,
        };

        await ShellService.updateRepo(
          updatedRepo.repositoryName,
          updatedRepo.sshPublicKey,
          updatedRepo.storageSize,
          updatedRepo.appendOnlyMode ?? false
        );

        const updatedRepoList = [...filteredRepoList, updatedRepo];
        await ConfigService.updateRepoList(updatedRepoList, true);

        return res
          .status(200)
          .json({ status: 200, message: `Repository ${repo.repositoryName} has been edited` });
      });
    } catch (error) {
      console.log(error);
      return ApiResponse.serverError(res, error as string);
    }
  } else if (req.method == 'DELETE') {
    try {
      if (!session && authorization) {
        const auth = await AuthService.tokenController(req.headers);
        if (!auth) {
          return ApiResponse.unauthorized(res, 'Invalid API key');
        }
        if (!auth.permissions.delete || !isRepoInTokenScope(auth.scope, slug)) {
          return ApiResponse.forbidden(res, 'Insufficient permissions');
        }
      }
    } catch (error) {
      return ApiResponse.serverError(res, error);
    }

    if (process.env.DISABLE_DELETE_REPO === 'true') {
      return ApiResponse.forbidden(res, 'Deletion is disabled on this server');
    }

    try {
      return await withRepoListLock(async () => {
        const repoList = await ConfigService.getRepoList();

        const indexToDelete = repoList.map((repo) => repo.repositoryName).indexOf(slug);
        if (indexToDelete === -1) {
          return ApiResponse.notFound(res, 'Repository with name ' + slug + ' not found');
        }

        await ShellService.deleteRepo(repoList[indexToDelete].repositoryName);

        const updatedRepoList = repoList.filter((repo) => repo.repositoryName !== slug);

        await ConfigService.updateRepoList(updatedRepoList, true);
        return ApiResponse.success(
          res,
          `Repository ${repoList[indexToDelete].repositoryName} deleted`
        );
      });
    } catch (error) {
      console.log(error);
      return ApiResponse.serverError(res, error);
    }
  } else {
    return ApiResponse.methodNotAllowed(res);
  }
}

const validatePatchRequestBody = (req: NextApiRequest) => {
  if (req.body.alias !== undefined && typeof req.body.alias !== 'string') {
    throw new Error('Alias must be a string');
  }
  if (req.body.sshPublicKey !== undefined && typeof req.body.sshPublicKey !== 'string') {
    throw new Error('SSH Public Key must be a string');
  }
  if (req.body.storageSize !== undefined && typeof req.body.storageSize !== 'number') {
    throw new Error('Storage Size must be a number');
  }
  if (req.body.comment !== undefined && typeof req.body.comment !== 'string') {
    throw new Error('Comment must be a string');
  }
  if (req.body.alert !== undefined && typeof req.body.alert !== 'number') {
    throw new Error('Alert must be a number');
  }
  if (req.body.lanCommand !== undefined && typeof req.body.lanCommand !== 'boolean') {
    throw new Error('Lan Command must be a boolean');
  }
  if (req.body.appendOnlyMode !== undefined && typeof req.body.appendOnlyMode !== 'boolean') {
    throw new Error('Append Only Mode must be a boolean');
  }
  if (req.body.icon !== undefined && !isValidRepoIcon(req.body.icon)) {
    throw new Error('Icon must be a valid icon name');
  }
};
