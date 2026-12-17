/**
 * Shared React Hooks
 * Reusable hooks for common patterns across features
 */

// Query hooks with caching
export { useSpaceTypes } from "./useSpaceTypes";
export { useAmenities } from "./useAmenities";
export { useRoles } from "./useRoles";
export { usePlaces } from "./usePlaces";
export { useUserGroups } from "./useUserGroups";
export { useUserDepartments } from "./useUserDepartments";

// Space-related utilities
export { useSpaceCapacity } from "./useSpaceCapacity";
export { useSpaceLabel } from "./useSpaceLabel";
export { useSpaceAmenities } from "./useSpaceAmenities";

// Utility hooks
export { useDebounce } from "./useDebounce";
export { useClickOutside } from "./useClickOutside";

// Selection hooks
export { useMarqueeSelect } from "./useMarqueeSelect";

// Event listener hooks
export { useStableEventListener } from "./useStableEventListener";

// Permission hooks
export { usePermissions } from "./usePermissions";

// Working hours hooks
export { useWorkingHours, useWorkingHoursFromPlace } from "./useWorkingHours";
