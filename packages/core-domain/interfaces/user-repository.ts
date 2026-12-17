import type { CreateUserInput, UpdateUserInput, User, UserSummary } from "../entities";

/**
 * User Repository Interface
 *
 * Abstracts the storage layer for user data in MongoDB.
 * Users are stored per-org with local auth or SSO.
 *
 * All methods accept org_id as first parameter for multi-tenancy.
 */
export interface UserRepository {
	// === Read Operations ===

	/**
	 * Get a user by their MongoDB _id
	 */
	getById(org_id: string, userId: string): Promise<User | null>;

	/**
	 * Get a user by their email address
	 */
	getByEmail(org_id: string, email: string): Promise<User | null>;

	/**
	 * Get a user by their external SSO ID (OAuth sub or SAML nameID)
	 */
	getByExternalId(org_id: string, externalId: string): Promise<User | null>;

	/**
	 * Get all users in an organization
	 */
	getAll(
		org_id: string,
		options?: {
			roleId?: string;
			active?: boolean;
			limit?: number;
			offset?: number;
		},
	): Promise<UserSummary[]>;

	/**
	 * Search users by name or email
	 */
	search(
		org_id: string,
		query: string,
		options?: {
			roleId?: string;
			limit?: number;
		},
	): Promise<UserSummary[]>;

	// === Write Operations ===

	/**
	 * Create a new user
	 */
	create(org_id: string, input: CreateUserInput): Promise<User>;

	/**
	 * Update user profile
	 */
	update(org_id: string, userId: string, data: UpdateUserInput): Promise<User>;

	/**
	 * Delete a user
	 */
	delete(org_id: string, userId: string): Promise<void>;
}
