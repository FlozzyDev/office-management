/**
 * Repository Interfaces
 *
 * These interfaces define the contract for data access.
 * All methods accept org_id as the first parameter for multi-tenant isolation.
 *
 * Implementations:
 * - packages/mongoose/repositories/ - MongoDB/Mongoose implementations
 */
export * from "./user-repository";
export * from "./place-repository";
