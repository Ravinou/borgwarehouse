import handler from '~/pages/api/v1/integration/token-manager';
import { createMocks } from 'node-mocks-http';
import { getSession } from '~/helpers/getServerSession';
import { ConfigService } from '~/services';
import ApiResponse from '~/helpers/functions/apiResponse';

vi.mock('~/helpers/getServerSession', () => ({
  __esModule: true,
  getSession: vi.fn(),
}));

vi.mock('~/services');

vi.mock('~/helpers/functions/apiResponse');

describe('Token Manager API', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  it('should return unauthorized if session is not found', async () => {
    vi.mocked(getSession).mockResolvedValue(null);

    const { req, res } = createMocks({
      method: 'POST',
      body: {
        name: 'testToken',
        permissions: { create: true, read: true, update: true, delete: true },
        scope: 'all',
      },
    });

    await handler(req, res);

    expect(ApiResponse.unauthorized).toHaveBeenCalledWith(res);
  });

  it('should create a new token if valid data is provided', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });
    vi.mocked(ConfigService.getUsersList).mockResolvedValue([
      {
        id: 1,
        username: 'testUser',
        password: 'hashedPassword',
        email: 'testUser@example.com',
        roles: ['user'],
        tokens: [],
      },
    ]);
    vi.mocked(ConfigService.updateUsersList).mockResolvedValue();

    const { req, res } = createMocks({
      method: 'POST',
      body: {
        name: 'testToken',
        permissions: { create: true, read: true, update: true, delete: true },
        scope: 'all',
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const responseData = JSON.parse(res._getData());
    expect(responseData).toHaveProperty('token');
    expect(ConfigService.updateUsersList).toHaveBeenCalled();
  });

  it('should return bad request if token name already exists', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });
    vi.mocked(ConfigService.getUsersList).mockResolvedValue([
      {
        id: 1,
        username: 'testUser',
        password: 'hashedPassword',
        email: 'testUser@example.com',
        roles: ['user'],
        tokens: [
          {
            token: 'sampleToken123',
            name: 'testToken',
            permissions: { create: true, read: true, update: true, delete: true },
            creation: 123,
          },
        ],
      },
    ]);

    const { req, res } = createMocks({
      method: 'POST',
      body: {
        name: 'testToken',
        permissions: { create: true, read: true, update: true, delete: true },
        scope: 'all',
      },
    });

    await handler(req, res);

    expect(ApiResponse.badRequest).toHaveBeenCalledWith(res, 'Token name already exists');
  });

  it('should create a repository-scoped token', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });
    vi.mocked(ConfigService.getUsersList).mockResolvedValue([
      {
        id: 1,
        username: 'testUser',
        password: 'hashedPassword',
        email: 'testUser@example.com',
        roles: ['user'],
        tokens: [],
      },
    ]);
    vi.mocked(ConfigService.getRepoList).mockResolvedValue([
      {
        id: 1,
        alias: 'repo1',
        repositoryName: 'a1b2c3d4',
        status: true,
        lastSave: 0,
        storageSize: 100,
        storageUsed: 0,
        sshPublicKey: 'ssh-key',
        comment: '',
      },
    ]);
    vi.mocked(ConfigService.updateUsersList).mockResolvedValue();

    const { req, res } = createMocks({
      method: 'POST',
      body: {
        name: 'scopedToken',
        permissions: { create: false, read: true, update: true, delete: false },
        scope: ['a1b2c3d4'],
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(ConfigService.updateUsersList).toHaveBeenCalledWith([
      expect.objectContaining({
        tokens: [expect.objectContaining({ scope: ['a1b2c3d4'] })],
      }),
    ]);
  });

  it('should reject a token without a scope', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });

    const { req, res } = createMocks({
      method: 'POST',
      body: {
        name: 'testToken',
        permissions: { create: false, read: true, update: false, delete: false },
      },
    });

    await handler(req, res);

    expect(ApiResponse.badRequest).toHaveBeenCalledWith(res, 'Missing required fields');
  });

  it('should reject the create permission on a repository-scoped token', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });

    const { req, res } = createMocks({
      method: 'POST',
      body: {
        name: 'testToken',
        permissions: { create: true, read: false, update: false, delete: false },
        scope: ['a1b2c3d4'],
      },
    });

    await handler(req, res);

    expect(ApiResponse.badRequest).toHaveBeenCalledWith(
      res,
      'Repository-scoped tokens cannot have create permission'
    );
  });

  it('should reject a scope with an unknown repository', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });
    vi.mocked(ConfigService.getRepoList).mockResolvedValue([]);

    const { req, res } = createMocks({
      method: 'POST',
      body: {
        name: 'testToken',
        permissions: { create: false, read: true, update: false, delete: false },
        scope: ['a1b2c3d4'],
      },
    });

    await handler(req, res);

    expect(ApiResponse.badRequest).toHaveBeenCalledWith(
      res,
      'Scope contains an unknown repository'
    );
  });

  it('should reject a scope with duplicate repositories', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });

    const { req, res } = createMocks({
      method: 'POST',
      body: {
        name: 'testToken',
        permissions: { create: false, read: true, update: false, delete: false },
        scope: ['a1b2c3d4', 'a1b2c3d4'],
      },
    });

    await handler(req, res);

    expect(ApiResponse.badRequest).toHaveBeenCalledWith(
      res,
      'Scope contains duplicate repositories'
    );
  });

  it('should return token list for GET request', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });
    vi.mocked(ConfigService.getUsersList).mockResolvedValue([
      {
        id: 1,
        username: 'testUser',
        password: 'hashedPassword',
        email: 'testUser@example.com',
        roles: ['user'],
        tokens: [
          {
            token: 'sampleToken1',
            name: 'token1',
            permissions: { create: false, read: false, update: false, delete: false },
            scope: 'all',
            creation: 123,
          },
          {
            token: 'sampleToken2',
            name: 'token2',
            permissions: { create: false, read: false, update: false, delete: false },
            scope: ['a1b2c3d4'],
            creation: 456,
          },
        ],
      },
    ]);

    const { req, res } = createMocks({ method: 'GET' });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const responseData = JSON.parse(res._getData());
    expect(responseData).toEqual([
      {
        name: 'token1',
        permissions: { create: false, read: false, update: false, delete: false },
        scope: 'all',
        creation: 123,
      },
      {
        name: 'token2',
        permissions: { create: false, read: false, update: false, delete: false },
        scope: ['a1b2c3d4'],
        creation: 456,
      },
    ]);
  });

  it('should delete a token for DELETE request', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });
    vi.mocked(ConfigService.getUsersList).mockResolvedValue([
      {
        id: 1,
        username: 'testUser',
        password: 'hashedPassword',
        email: 'testUser@example.com',
        roles: ['user'],
        tokens: [
          {
            token: 'sampleToken1',
            name: 'token1',
            permissions: { create: false, read: false, update: false, delete: false },
            creation: 123,
          },
          {
            token: 'sampleToken2',
            name: 'token2',
            permissions: { create: false, read: false, update: false, delete: false },
            creation: 456,
          },
        ],
      },
    ]);
    vi.mocked(ConfigService.updateUsersList).mockResolvedValue();

    const { req, res } = createMocks({
      method: 'DELETE',
      body: { name: 'token1' },
    });

    await handler(req, res);

    expect(ApiResponse.success).toHaveBeenCalledWith(res, 'Token deleted');
    expect(ConfigService.updateUsersList).toHaveBeenCalled();
  });

  it('should return bad request if token name is missing in DELETE request', async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: 'testUser', email: 'testUser@example.com', id: '1' },
    });

    const { req, res } = createMocks({
      method: 'DELETE',
      body: {},
    });

    await handler(req, res);

    expect(ApiResponse.badRequest).toHaveBeenCalledWith(res, 'Missing token name');
  });

  it('should return method not allowed for unsupported HTTP methods', async () => {
    const { req, res } = createMocks({ method: 'PUT' });

    await handler(req, res);

    expect(ApiResponse.methodNotAllowed).toHaveBeenCalledWith(res);
  });
});
