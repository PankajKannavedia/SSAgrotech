export interface AuthContext {
  userId: string;
  sessionId: string;
  organizationId: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: Set<string>;
  farmerId: string | null;
  vendorId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
    }
  }
}

export {};
