import { RoleBasedRoute, Spinner, ThemeProvider, ToastProvider, TopNavLayout } from "@/components";
import { TooltipProvider } from "@/components/ui";
import {
	CheckInLandingPage,
	CheckInManualPage,
	CheckInScanPage,
	CheckInScannerPage,
	CheckInSuccessPage,
} from "@/features/checkin";
import { UserDashboardPage } from "@/features/dashboard";
import { NotificationProvider } from "@/features/notifications";
import { MyProfilePage } from "@/features/profile/MyProfilePage";
import { ReservationsPage } from "@/features/reservations";
import { RolesPage } from "@/features/roles";
import {
	GoogleCalendarSyncSettingsPage,
	IntegrationsPage,
	NotificationSettingsPage,
	OrganizationSettingsPage,
	SlackIntegrationPage,
} from "@/features/settings";
import { FirstRunPage, SessionMessagePage, SetupRequiredPage } from "@/features/setup";
import { ImportUsersPage } from "@/features/users/ImportUsersPage";
import { UsersPage } from "@/features/users/UsersPage";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { useSettings } from "@/hooks/useSettings";
import { meApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { Suspense, lazy, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "sonner";

// PixiJS is only downloaded when a map route is opened.
const MapsPage = lazy(() =>
	import("@/features/maps/MapsPage").then((m) => ({ default: m.MapsPage })),
);
const MapPage = lazy(() =>
	import("@/features/maps/MapPage").then((m) => ({
		default: m.MapPage,
	})),
);

function PageLoader() {
	return (
		<div className="min-h-screen flex items-center justify-center">
			<Spinner size="lg" />
		</div>
	);
}

/**
 * Phones get a narrow set of pages: the map viewer, the week dashboard,
 * check-in and the user's own profile. Everything else is desktop-only.
 */
const MOBILE_ALLOWED_PATHS = ["/my-dashboard", "/maps", "/checkin", "/profile"];

const FIRST_RUN_PATH = "/welcome";

function matchesPath(paths: string[], pathname: string) {
	return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
	const user = useAuthStore((state) => state.user);
	const location = useLocation();
	const isMobile = useIsMobile();
	const { data: settings } = useSettings();

	// The Owner names the organization and adds a site before anything else.
	const needsFirstRun = Boolean(user?.isOwner && settings && !settings.setupCompletedAt);
	if (needsFirstRun !== (location.pathname === FIRST_RUN_PATH)) {
		return <Navigate to={needsFirstRun ? FIRST_RUN_PATH : "/"} replace />;
	}
	if (needsFirstRun) return <>{children}</>;

	if (isMobile && !matchesPath(MOBILE_ALLOWED_PATHS, location.pathname)) {
		return <Navigate to="/my-dashboard" replace />;
	}

	// Without view_admin only these pages are open.
	if (!user?.permissions.includes("view_admin")) {
		const memberAllowedPaths = ["/my-dashboard", "/maps", "/profile", "/checkin"];
		if (user?.permissions.includes("view_users")) {
			memberAllowedPaths.push("/users");
		}
		if (!matchesPath(memberAllowedPaths, location.pathname)) {
			return <Navigate to="/my-dashboard" replace />;
		}
	}

	return <>{children}</>;
}

export function App() {
	const status = useAuthStore((state) => state.status);

	useEffect(() => {
		const { setUser, setStatus } = useAuthStore.getState();
		meApi
			.get()
			.then(setUser)
			.catch(() => {
				// setup_required and account_suspended are set by the API client.
				if (useAuthStore.getState().status === "loading") setStatus("error");
			});
	}, []);

	if (status === "loading") return <PageLoader />;
	if (status === "setup_required") return <SetupRequiredPage />;
	if (status !== "ready") return <SessionMessagePage kind={status} />;

	return (
		<ThemeProvider>
			<ToastProvider>
				<TooltipProvider delayDuration={150}>
					<Toaster position="bottom-right" richColors closeButton />
					<Routes>
						{/* Check-In - Mobile-first, no admin layout */}
						<Route
							path="/checkin"
							element={
								<ProtectedRoute>
									<CheckInLandingPage />
								</ProtectedRoute>
							}
						/>
						<Route
							path="/checkin/scan/:token"
							element={
								<ProtectedRoute>
									<CheckInScanPage />
								</ProtectedRoute>
							}
						/>
						<Route
							path="/checkin/scanner"
							element={
								<ProtectedRoute>
									<CheckInScannerPage />
								</ProtectedRoute>
							}
						/>
						<Route
							path="/checkin/manual"
							element={
								<ProtectedRoute>
									<CheckInManualPage />
								</ProtectedRoute>
							}
						/>
						<Route
							path="/checkin/success"
							element={
								<ProtectedRoute>
									<CheckInSuccessPage />
								</ProtectedRoute>
							}
						/>
						<Route
							path="/welcome"
							element={
								<ProtectedRoute>
									<FirstRunPage />
								</ProtectedRoute>
							}
						/>

						{/* Map page — full screen, handles both viewer and editor modes
					    in a single component (no AdminLayout chrome) */}
						<Route
							path="/maps/:placeId"
							element={
								<ProtectedRoute>
									<RoleBasedRoute permission="view_maps">
										<NotificationProvider>
											<Suspense fallback={<PageLoader />}>
												<MapPage />
											</Suspense>
										</NotificationProvider>
									</RoleBasedRoute>
								</ProtectedRoute>
							}
						/>

						{/* Protected routes with TopNavLayout */}
						<Route
							element={
								<ProtectedRoute>
									<TopNavLayout />
								</ProtectedRoute>
							}
						>
							<Route path="/" element={<Navigate to="/my-dashboard" replace />} />

							{/* User Dashboard - accessible to all authenticated users */}
							<Route path="/my-dashboard" element={<UserDashboardPage />} />

							{/* Reservations - requires admin access */}
							<Route
								path="/reservations"
								element={
									<RoleBasedRoute requireAdmin>
										<ReservationsPage />
									</RoleBasedRoute>
								}
							/>

							{/* Profile - accessible to all authenticated users */}
							<Route path="/profile" element={<MyProfilePage />} />

							<Route
								path="/users/import"
								element={
									<RoleBasedRoute requireAdmin permission="manage_users" redirectTo="/users">
										<ImportUsersPage />
									</RoleBasedRoute>
								}
							/>

							{/* Users directory - requires view_users permission (read-only for non-admins) */}
							<Route
								path="/users"
								element={
									<RoleBasedRoute permission="view_users">
										<UsersPage />
									</RoleBasedRoute>
								}
							/>

							{/* Roles management - requires manage_roles permission */}
							<Route
								path="/roles"
								element={
									<RoleBasedRoute requireAdmin permission="manage_roles">
										<RolesPage />
									</RoleBasedRoute>
								}
							/>

							{/* Maps - accessible to users with view_maps permission */}
							<Route
								path="/maps"
								element={
									<RoleBasedRoute permission="view_maps">
										<Suspense fallback={<PageLoader />}>
											<MapsPage />
										</Suspense>
									</RoleBasedRoute>
								}
							/>
							{/* Settings - requires manage_settings permission */}
							<Route path="/settings" element={<Navigate to="/settings/organization" replace />} />
							<Route
								path="/settings/organization"
								element={
									<RoleBasedRoute requireAdmin permission="manage_settings">
										<OrganizationSettingsPage />
									</RoleBasedRoute>
								}
							/>
							<Route
								path="/settings/notifications"
								element={
									<RoleBasedRoute requireAdmin permission="manage_settings">
										<NotificationSettingsPage />
									</RoleBasedRoute>
								}
							/>
							<Route
								path="/settings/integrations"
								element={
									<RoleBasedRoute requireAdmin permission="manage_settings">
										<IntegrationsPage />
									</RoleBasedRoute>
								}
							/>
							<Route
								path="/settings/integrations/slack"
								element={
									<RoleBasedRoute requireAdmin permission="manage_settings">
										<SlackIntegrationPage />
									</RoleBasedRoute>
								}
							/>
							<Route
								path="/settings/integrations/google-calendar"
								element={
									<RoleBasedRoute requireAdmin permission="manage_settings">
										<GoogleCalendarSyncSettingsPage />
									</RoleBasedRoute>
								}
							/>
						</Route>

						{/* Fallback */}
						<Route path="*" element={<Navigate to="/" replace />} />
					</Routes>
				</TooltipProvider>
			</ToastProvider>
		</ThemeProvider>
	);
}
