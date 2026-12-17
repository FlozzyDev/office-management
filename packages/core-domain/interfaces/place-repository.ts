import type {
	CreatePlaceInput,
	Place,
	PlaceHierarchy,
	PlaceSummary,
	PlaceType,
	UpdatePlaceInput,
} from "../entities";

/**
 * Place Repository Interface
 *
 * Abstracts the storage layer for place data (campus, buildings, floors).
 *
 * IMPORTANT: All methods accept org_id as the first parameter.
 * This follows the multi-tenant pattern where each org has its own database.
 *
 * The repository implementation uses: getOrgDatabase(org_id)
 * to connect to the correct org-specific MongoDB database.
 *
 * Note: Map visualization data is now stored in the Traces collection,
 * and reservable resources are stored in the Spaces collection.
 */
export interface PlaceRepository {
	// === Read Operations ===

	/**
	 * Get a place by ID
	 *
	 * @param org_id - Organization identifier
	 * @param placeId - The place's MongoDB ObjectId
	 * @returns Full place document or null if not found
	 */
	getById(org_id: string, placeId: string): Promise<Place | null>;

	/**
	 * Get all places of a specific type
	 *
	 * @param org_id - Organization identifier
	 * @param placeType - Filter by place type
	 * @returns Array of place summaries
	 */
	getByType(org_id: string, placeType: PlaceType): Promise<PlaceSummary[]>;

	/**
	 * Get children of a parent place
	 *
	 * @param org_id - Organization identifier
	 * @param parentId - Parent place ID (null for root/campus)
	 * @returns Array of child place summaries
	 */
	getChildren(org_id: string, parentId: string | null): Promise<PlaceSummary[]>;

	/**
	 * Get the hierarchy path from a place to the root
	 *
	 * Returns array ordered from root to current place:
	 * [campus, building, floor]
	 *
	 * @param org_id - Organization identifier
	 * @param placeId - Starting place ID
	 * @returns Array of hierarchy items for breadcrumb navigation
	 */
	getHierarchy(org_id: string, placeId: string): Promise<PlaceHierarchy>;

	/**
	 * Get all root places (campuses)
	 *
	 * @param org_id - Organization identifier
	 * @returns Array of campus-level places
	 */
	getRoots(org_id: string): Promise<PlaceSummary[]>;

	/**
	 * Search places by name
	 *
	 * @param org_id - Organization identifier
	 * @param query - Search query string
	 * @param options - Optional filters
	 */
	search(
		org_id: string,
		query: string,
		options?: {
			placeType?: PlaceType;
			parentId?: string;
			limit?: number;
		},
	): Promise<PlaceSummary[]>;

	// === Write Operations ===

	/**
	 * Create a new place
	 *
	 * @param org_id - Organization identifier
	 * @param input - Place data
	 * @returns Created place document
	 */
	create(org_id: string, input: CreatePlaceInput): Promise<Place>;

	/**
	 * Update a place
	 *
	 * @param org_id - Organization identifier
	 * @param placeId - Place ID to update
	 * @param data - Partial place data to update
	 * @returns Updated place document
	 */
	update(org_id: string, placeId: string, data: UpdatePlaceInput): Promise<Place>;

	/**
	 * Delete a place
	 *
	 * Note: This should also handle cascading deletes of child places,
	 * associated Traces, and Spaces.
	 *
	 * @param org_id - Organization identifier
	 * @param placeId - Place ID to delete
	 */
	delete(org_id: string, placeId: string): Promise<void>;
}
