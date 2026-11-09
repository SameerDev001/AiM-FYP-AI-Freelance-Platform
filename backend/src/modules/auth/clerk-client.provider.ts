import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClerkClient, type ClerkClient } from '@clerk/backend';

export const CLERK_CLIENT = Symbol('CLERK_CLIENT');

/** Identity details read from Clerk, never from the request body. */
export interface ClerkIdentity {
  email: string;
  emailVerified: boolean;
  name: string | null;
  imageUrl: string | null;
}

export interface ClerkIdentityClient {
  getIdentity(clerkId: string): Promise<ClerkIdentity>;
  /**
   * Whether this Clerk user still exists. False only when Clerk answers 404;
   * any other failure throws, so an outage is never mistaken for a deletion.
   */
  userExists(clerkId: string): Promise<boolean>;
}

export const clerkClientProvider: Provider = {
  provide: CLERK_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService): ClerkIdentityClient => {
    const secretKey = config.get<string>('CLERK_SECRET_KEY');
    const client: ClerkClient | null = secretKey ? createClerkClient({ secretKey }) : null;

    return {
      async getIdentity(clerkId: string): Promise<ClerkIdentity> {
        if (!client) {
          throw new Error('CLERK_SECRET_KEY is not configured');
        }
        const user = await client.users.getUser(clerkId);
        const primary =
          user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId) ??
          user.emailAddresses[0];
        if (!primary) {
          throw new Error('Clerk user has no email address');
        }
        const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');
        return {
          email: primary.emailAddress,
          emailVerified: primary.verification?.status === 'verified',
          name: fullName || null,
          imageUrl: user.hasImage ? user.imageUrl : null,
        };
      },

      async userExists(clerkId: string): Promise<boolean> {
        if (!client) {
          throw new Error('CLERK_SECRET_KEY is not configured');
        }
        try {
          await client.users.getUser(clerkId);
          return true;
        } catch (err) {
          if ((err as { status?: number })?.status === 404) return false;
          throw err;
        }
      },
    };
  },
};
