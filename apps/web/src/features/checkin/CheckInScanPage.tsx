import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError } from "@/lib/api";
import { formatTimeRange } from "@/lib/time-format";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CheckInLayout } from "./components/CheckInLayout";
import { CheckInStateCard } from "./components/CheckInStateCard";
import { ErrorCard } from "./components/ErrorCard";
import { SpaceDetailView } from "./components/SpaceDetailView";
import { useQRCheckIn, useQRCheckInSelect, useQRTokenInfo } from "./hooks/useQRCheckIn";
import type {
	QRCheckInResponse,
	QRCheckInSpaceInfo,
	QRReservationSummary,
} from "./hooks/useQRCheckIn";

type DisambiguateItem = NonNullable<QRCheckInResponse["disambiguate"]>[number];

/** Failure body shape shared by the 422 error responses and the data path */
interface CheckInFailureBody {
	error?: { code: string; message: string };
	spaceInfo?: QRCheckInSpaceInfo;
	reservationSummary?: QRReservationSummary;
	checkInOpensAt?: string;
}

/**
 * Check-in scan page at `/checkin/scan/:token`.
 * Auto-attempts check-in on mount. Shows SpaceDetailView if no reservation found.
 */
export function CheckInScanPage() {
	const { token } = useParams<{ token: string }>();
	const navigate = useNavigate();

	const tokenInfoMutation = useQRTokenInfo();
	const checkInMutation = useQRCheckIn();
	const selectMutation = useQRCheckInSelect();

	const [disambiguateItems, setDisambiguateItems] = useState<DisambiguateItem[]>([]);
	const [noReservationSpaceInfo, setNoReservationSpaceInfo] = useState<QRCheckInSpaceInfo | null>(
		null,
	);
	const [lastSelectedItem, setLastSelectedItem] = useState<DisambiguateItem | null>(null);

	/**
	 * Known check-in outcomes (a reservation matched but check-in can't
	 * complete) get their own state card instead of the generic error.
	 * Returns null for unknown codes so callers fall through to ErrorCard.
	 */
	function renderCheckInState(body: CheckInFailureBody | undefined, onCheckInAgain: () => void) {
		const code = body?.error?.code;
		if (!code) return null;

		if (code === "CHECK_IN_TOO_EARLY") {
			return (
				<CheckInLayout>
					<div className="flex flex-col items-center justify-center flex-1">
						<CheckInStateCard
							variant="too_early"
							spaceInfo={body?.spaceInfo ?? tokenInfoMutation.data?.spaceInfo}
							reservation={body?.reservationSummary}
							checkInOpensAt={body?.checkInOpensAt}
							onCheckIn={onCheckInAgain}
							onBack={() => navigate("/checkin")}
						/>
					</div>
				</CheckInLayout>
			);
		}

		if (code === "CHECK_IN_TOO_LATE") {
			return (
				<CheckInLayout>
					<div className="flex flex-col items-center justify-center flex-1">
						<CheckInStateCard
							variant="too_late"
							spaceInfo={body?.spaceInfo ?? tokenInfoMutation.data?.spaceInfo}
							reservation={body?.reservationSummary}
							onBack={() => navigate("/checkin")}
						/>
					</div>
				</CheckInLayout>
			);
		}

		if (code === "ALREADY_CHECKED_IN" || code === "ALREADY_CHECKED_OUT") {
			return (
				<CheckInLayout>
					<div className="flex flex-col items-center justify-center flex-1">
						<CheckInStateCard
							variant="already_checked_in"
							spaceInfo={body?.spaceInfo ?? tokenInfoMutation.data?.spaceInfo}
							reservation={body?.reservationSummary}
							onDone={() => navigate("/checkin")}
						/>
					</div>
				</CheckInLayout>
			);
		}

		return null;
	}

	// Auto-attempt check-in on mount: fire both token info and check-in simultaneously
	// biome-ignore lint/correctness/useExhaustiveDependencies: Intentionally run only when token changes
	useEffect(() => {
		if (!token) return;

		tokenInfoMutation.mutate(token);
		checkInMutation.mutate(token, {
			onSuccess: (data) => {
				if (data.success) {
					const spaceName =
						data.spaceInfo?.spaceName ?? tokenInfoMutation.data?.spaceInfo?.spaceName ?? "";
					navigate("/checkin/success", {
						state: { spaceName },
					});
					return;
				}

				// Disambiguation: multiple reservations found
				if (data.disambiguate && data.disambiguate.length > 0) {
					setDisambiguateItems(data.disambiguate);
					return;
				}

				// No reservation: show space detail view
				if (data.error?.code === "QR_NO_RESERVATION" && data.spaceInfo) {
					setNoReservationSpaceInfo(data.spaceInfo);
					return;
				}
			},
		});
	}, [token]);

	function handleSelectReservation(item: DisambiguateItem) {
		if (!token) return;

		setLastSelectedItem(item);
		selectMutation.mutate(
			{
				token,
				reservationId: item.reservationId,
			},
			{
				onSuccess: (data) => {
					if (data.success) {
						const spaceName =
							data.spaceInfo?.spaceName ?? tokenInfoMutation.data?.spaceInfo?.spaceName ?? "";
						navigate("/checkin/success", {
							state: { spaceName },
						});
					}
				},
			},
		);
	}

	function handleRetry() {
		if (!token) return;
		setDisambiguateItems([]);
		setNoReservationSpaceInfo(null);
		checkInMutation.reset();
		selectMutation.reset();
		tokenInfoMutation.mutate(token);
		checkInMutation.mutate(token, {
			onSuccess: (data) => {
				if (data.success) {
					navigate("/checkin/success", {
						state: { spaceName: data.spaceInfo?.spaceName ?? "" },
					});
					return;
				}
				if (data.disambiguate && data.disambiguate.length > 0) {
					setDisambiguateItems(data.disambiguate);
					return;
				}
				if (data.error?.code === "QR_NO_RESERVATION" && data.spaceInfo) {
					setNoReservationSpaceInfo(data.spaceInfo);
				}
			},
		});
	}

	// Loading state — both mutations pending
	if (checkInMutation.isPending || tokenInfoMutation.isPending) {
		return (
			<CheckInLayout>
				<div className="flex flex-col items-center justify-center flex-1 space-y-4">
					<Spinner size="lg" />
					<p className="text-sm text-muted-foreground">Checking in...</p>
				</div>
			</CheckInLayout>
		);
	}

	// Token info error (invalid/expired token)
	if (tokenInfoMutation.isError) {
		const err = tokenInfoMutation.error;
		const isAuthError = err instanceof ApiError && err.status === 401;

		if (isAuthError) {
			return (
				<CheckInLayout>
					<div className="flex flex-col items-center justify-center flex-1 space-y-4">
						<Spinner size="lg" />
						<p className="text-sm text-muted-foreground">Redirecting to login...</p>
					</div>
				</CheckInLayout>
			);
		}

		return (
			<CheckInLayout>
				<div className="flex flex-col items-center justify-center flex-1">
					<ErrorCard
						title="Invalid QR Code"
						message={
							err instanceof ApiError ? err.message : "This QR code is invalid or has expired."
						}
						onRetry={handleRetry}
						onBack={() => navigate("/checkin")}
					/>
				</div>
			</CheckInLayout>
		);
	}

	// Token info returned invalid
	if (tokenInfoMutation.data && !tokenInfoMutation.data.valid) {
		return (
			<CheckInLayout>
				<div className="flex flex-col items-center justify-center flex-1">
					<ErrorCard
						title="Invalid QR Code"
						message={
							tokenInfoMutation.data.error?.message ?? "This QR code is invalid or has expired."
						}
						onRetry={handleRetry}
						onBack={() => navigate("/checkin")}
					/>
				</div>
			</CheckInLayout>
		);
	}

	// No reservation — show SpaceDetailView (from check-in error response)
	if (checkInMutation.error) {
		const err = checkInMutation.error;
		// 404 with spaceInfo means no reservation — show space details
		if (err instanceof ApiError && err.status === 404) {
			const errorData = err.getData<{ spaceInfo?: QRCheckInSpaceInfo }>();
			if (errorData?.spaceInfo) {
				return (
					<CheckInLayout>
						<SpaceDetailView spaceInfo={errorData.spaceInfo} onBack={() => navigate("/checkin")} />
					</CheckInLayout>
				);
			}
		}

		// Known check-in outcomes (too early / too late / already checked in)
		if (err instanceof ApiError) {
			const stateCard = renderCheckInState(err.getData<CheckInFailureBody>(), handleRetry);
			if (stateCard) return stateCard;
		}

		// Other check-in error
		return (
			<CheckInLayout>
				<div className="flex flex-col items-center justify-center flex-1">
					<ErrorCard
						title="Check-In Failed"
						message={
							err instanceof ApiError ? err.message : "Something went wrong. Please try again."
						}
						onRetry={handleRetry}
						onBack={() => navigate("/checkin")}
					/>
				</div>
			</CheckInLayout>
		);
	}

	// Select mutation error
	if (selectMutation.error) {
		// Known outcomes get their state card; "Check In" re-fires the same selection
		if (selectMutation.error instanceof ApiError) {
			const stateCard = renderCheckInState(
				selectMutation.error.getData<CheckInFailureBody>(),
				() => {
					if (lastSelectedItem) {
						selectMutation.reset();
						handleSelectReservation(lastSelectedItem);
					} else {
						handleRetry();
					}
				},
			);
			if (stateCard) return stateCard;
		}

		return (
			<CheckInLayout>
				<div className="flex flex-col items-center justify-center flex-1">
					<ErrorCard
						title="Check-In Failed"
						message={
							selectMutation.error instanceof ApiError
								? selectMutation.error.message
								: "Something went wrong. Please try again."
						}
						onRetry={handleRetry}
						onBack={() => navigate("/checkin")}
					/>
				</div>
			</CheckInLayout>
		);
	}

	// No reservation — show SpaceDetailView (from state set in onSuccess)
	if (noReservationSpaceInfo) {
		return (
			<CheckInLayout>
				<SpaceDetailView spaceInfo={noReservationSpaceInfo} onBack={() => navigate("/checkin")} />
			</CheckInLayout>
		);
	}

	// Check-in returned success: false with non-reservation error (but no exception thrown)
	if (checkInMutation.data && !checkInMutation.data.success && !disambiguateItems.length) {
		// Check for no-reservation via data path
		if (
			checkInMutation.data.error?.code === "QR_NO_RESERVATION" &&
			checkInMutation.data.spaceInfo
		) {
			return (
				<CheckInLayout>
					<SpaceDetailView
						spaceInfo={checkInMutation.data.spaceInfo}
						onBack={() => navigate("/checkin")}
					/>
				</CheckInLayout>
			);
		}

		// Known outcomes via the data path (belt-and-braces — the route 422s these)
		{
			const stateCard = renderCheckInState(checkInMutation.data, handleRetry);
			if (stateCard) return stateCard;
		}

		return (
			<CheckInLayout>
				<div className="flex flex-col items-center justify-center flex-1">
					<ErrorCard
						title="Check-In Failed"
						message={
							checkInMutation.data.error?.message ?? "No matching reservation found for this space."
						}
						onRetry={handleRetry}
						onBack={() => navigate("/checkin")}
					/>
				</div>
			</CheckInLayout>
		);
	}

	// Disambiguation — user must pick a reservation
	if (disambiguateItems.length > 0) {
		return (
			<CheckInLayout>
				<div className="flex flex-col items-center flex-1 space-y-6">
					<div className="text-center space-y-2">
						<h2 className="text-lg font-semibold text-foreground">Multiple Reservations</h2>
						<p className="text-sm text-muted-foreground">
							You have multiple reservations at this space. Select the one to check in to.
						</p>
					</div>

					<div className="w-full space-y-3">
						{disambiguateItems.map((item) => (
							<button
								key={item.reservationId}
								type="button"
								className="w-full bg-card border border-border rounded-2xl p-4 text-left transition-all duration-150 hover:border-ring hover:shadow-sm cursor-pointer"
								onClick={() => handleSelectReservation(item)}
								disabled={selectMutation.isPending}
							>
								<div className="space-y-1">
									{item.title && (
										<p className="font-medium text-foreground text-sm">{item.title}</p>
									)}
									<p className="text-sm text-muted-foreground">
										{formatTimeRange(item.startTime, item.endTime)}
									</p>
								</div>
							</button>
						))}
					</div>

					{selectMutation.isPending && (
						<div className="flex items-center gap-2">
							<Spinner size="sm" />
							<span className="text-sm text-muted-foreground">Checking in...</span>
						</div>
					)}

					<Button size="md" variant="ghost" onClick={() => navigate("/checkin")}>
						Cancel
					</Button>
				</div>
			</CheckInLayout>
		);
	}

	// Fallback: waiting for check-in result or unexpected state
	return (
		<CheckInLayout>
			<div className="flex flex-col items-center justify-center flex-1 space-y-4">
				<Spinner size="lg" />
				<p className="text-sm text-muted-foreground">Loading...</p>
			</div>
		</CheckInLayout>
	);
}
