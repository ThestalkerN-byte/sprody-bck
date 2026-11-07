import { User } from '../../domain/abstract/users/user.js';

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: User;
  roles: string[];
}
