import { compare, hash } from 'bcryptjs';
import { IncomingHttpHeaders } from 'http2';
import { ConfigService } from '~/services';
import { Optional, TokenAuthContextType } from '~/types';
import { isValidTokenScope } from '~/helpers/functions/tokenScope';

export const AuthService = {
  hashPassword: async (password: string): Promise<string> => {
    return await hash(password, 12);
  },

  verifyPassword: async (password: string, hashedPassword: string): Promise<boolean> => {
    return await compare(password, hashedPassword);
  },

  tokenController: async (
    headers: IncomingHttpHeaders
  ): Promise<Optional<TokenAuthContextType>> => {
    const API_KEY = headers.authorization?.split(' ')[1];
    const FROM_IP = headers['x-forwarded-for'] || 'unknown';

    const timestamp = new Date().toISOString();

    try {
      if (process.env.DISABLE_INTEGRATIONS === 'true') {
        console.log(`API auth failed from : ${FROM_IP} [${timestamp}]`);
        return undefined;
      }

      const usersList = await ConfigService.getUsersList();
      const user = usersList.find((u) => u.tokens?.some((t) => t.token === API_KEY));
      if (user) {
        const token = user.tokens?.find((token) => token.token === API_KEY);

        // Legacy tokens created before scoping have no scope field and keep
        // their previous reach ('all'). An explicitly invalid scope is denied.
        const scope = token?.scope === undefined ? 'all' : token.scope;
        if (
          token &&
          token.permissions &&
          typeof token.permissions === 'object' &&
          isValidTokenScope(scope)
        ) {
          console.log(
            `API auth success with the token '${token.name}' of user '${user.username}' from : ${FROM_IP} [${timestamp}]`
          );
          return {
            username: user.username,
            permissions: token.permissions,
            scope,
          };
        }
      }

      console.log(`API auth failed from : ${FROM_IP} [${timestamp}]`);
      return undefined;
    } catch (error) {
      throw new Error('Error with tokenController');
    }
  },
};
