/**
 * Domain Entities
 *
 * Core data models for the office booking app.
 */

// Core entities
export * from "./user";
export * from "./user-daily-status";
export * from "./place";
export * from "./working-hours";

// RBAC entities
export * from "./permission";
export * from "./role";
export * from "./user-group";
export * from "./user-department";

// Space management entities
export * from "./trace";
export * from "./space";
export * from "./space-type";
export * from "./space-group";
export * from "./amenity";

// Reservation system entities
export * from "./booking-policy";
export * from "./reservation";

// Visual object templates
export * from "./space-visual-object";
export * from "./trace-visual-object";

// POI templates (Icons and Objects)
export * from "./icon-template";
export * from "./object-template";

// Layout system
export * from "./layout";
export * from "./floor-icon";
export * from "./floor-object";
export * from "./floor-label";
export * from "./map-commit";

// Notification system
export * from "./notification-types";
export * from "./org-notification-config";
export * from "./user-notification-preferences";
export * from "./notification";
