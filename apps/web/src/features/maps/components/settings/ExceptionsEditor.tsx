import { Button } from "@/components";
import type { DateException, ExceptionType } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatHoursRange } from "@/lib/working-days";
import { Calendar, Clock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

interface ExceptionsEditorProps {
	/** Current exceptions list */
	exceptions: DateException[];
	/** Callback to add an exception */
	onAdd: (exception: DateException) => void;
	/** Callback to remove an exception */
	onRemove: (date: string) => void;
	/** Whether operations are in progress */
	isLoading?: boolean;
	/** List only: no add form, no remove buttons */
	readOnly?: boolean;
}

/**
 * ExceptionsEditor - Manage date-specific exceptions (holidays, special hours)
 */
export function ExceptionsEditor({
	exceptions,
	onAdd,
	onRemove,
	isLoading = false,
	readOnly = false,
}: ExceptionsEditorProps) {
	const [isAdding, setIsAdding] = useState(false);
	const [newException, setNewException] = useState<{
		date: string;
		type: ExceptionType;
		description: string;
		start: string;
		end: string;
	}>({
		date: "",
		type: "closed",
		description: "",
		start: "08:00",
		end: "14:00",
	});

	// Sort exceptions by date
	const sortedExceptions = [...exceptions].sort((a, b) => a.date.localeCompare(b.date));

	// Handle add exception
	const handleAdd = () => {
		if (!newException.date || !newException.description) return;

		const exception: DateException = {
			date: newException.date,
			type: newException.type,
			description: newException.description,
		};

		if (newException.type === "modified") {
			exception.start = newException.start;
			exception.end = newException.end;
		}

		onAdd(exception);
		setIsAdding(false);
		setNewException({
			date: "",
			type: "closed",
			description: "",
			start: "08:00",
			end: "14:00",
		});
	};

	// Format date for display
	const formatDate = (dateStr: string) => {
		const date = new Date(`${dateStr}T00:00:00`);
		return date.toLocaleDateString("en-US", {
			weekday: "short",
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	};

	// Check if exception is in the past
	const isPast = (dateStr: string) => {
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		const excDate = new Date(`${dateStr}T00:00:00`);
		return excDate < today;
	};

	return (
		<div className="space-y-4">
			{/* Header with add button */}
			<div className="flex items-center justify-between">
				<span className="text-sm font-medium text-foreground">Date Exceptions</span>
				{!readOnly && (
					<Button
						variant="secondary"
						size="sm"
						onClick={() => setIsAdding(!isAdding)}
						disabled={isLoading}
					>
						<Plus className="w-3 h-3 mr-1" />
						Add Exception
					</Button>
				)}
			</div>

			{/* Add exception form */}
			{isAdding && !readOnly && (
				<div className="p-3 border border-border rounded-lg bg-muted/30 space-y-3">
					{/* Date input */}
					<div className="space-y-1">
						<label htmlFor="exception-date" className="text-xs font-medium text-muted-foreground">
							Date
						</label>
						<input
							id="exception-date"
							type="date"
							value={newException.date}
							onChange={(e) => setNewException((prev) => ({ ...prev, date: e.target.value }))}
							className={cn(
								"w-full px-3 py-2 text-sm bg-background border border-border rounded-lg",
								"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
							)}
						/>
					</div>

					{/* Description input */}
					<div className="space-y-1">
						<label
							htmlFor="exception-description"
							className="text-xs font-medium text-muted-foreground"
						>
							Description
						</label>
						<input
							id="exception-description"
							type="text"
							value={newException.description}
							onChange={(e) =>
								setNewException((prev) => ({
									...prev,
									description: e.target.value,
								}))
							}
							placeholder="e.g., Christmas Day, Early Close"
							className={cn(
								"w-full px-3 py-2 text-sm bg-background border border-border rounded-lg",
								"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
							)}
						/>
					</div>

					{/* Type selector */}
					<div className="space-y-1">
						<span className="text-xs font-medium text-muted-foreground">Type</span>
						<div className="flex gap-2">
							<button
								type="button"
								onClick={() => setNewException((prev) => ({ ...prev, type: "closed" }))}
								className={cn(
									"flex-1 px-3 py-2 text-sm rounded-lg border transition-colors",
									newException.type === "closed"
										? "bg-red-50 border-red-200 text-red-700"
										: "bg-background border-border text-muted-foreground hover:bg-muted",
								)}
							>
								Closed
							</button>
							<button
								type="button"
								onClick={() => setNewException((prev) => ({ ...prev, type: "modified" }))}
								className={cn(
									"flex-1 px-3 py-2 text-sm rounded-lg border transition-colors",
									newException.type === "modified"
										? "bg-orange-50 border-orange-200 text-orange-700"
										: "bg-background border-border text-muted-foreground hover:bg-muted",
								)}
							>
								Modified Hours
							</button>
						</div>
					</div>

					{/* Time inputs for modified hours */}
					{newException.type === "modified" && (
						<div className="flex items-center gap-2">
							<div className="flex-1 space-y-1">
								<label
									htmlFor="exception-start"
									className="text-xs font-medium text-muted-foreground"
								>
									Open
								</label>
								<input
									id="exception-start"
									type="time"
									value={newException.start}
									onChange={(e) =>
										setNewException((prev) => ({
											...prev,
											start: e.target.value,
										}))
									}
									className={cn(
										"w-full px-3 py-2 text-sm bg-background border border-border rounded-lg",
										"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
									)}
								/>
							</div>
							<div className="flex-1 space-y-1">
								<label
									htmlFor="exception-end"
									className="text-xs font-medium text-muted-foreground"
								>
									Close
								</label>
								<input
									id="exception-end"
									type="time"
									value={newException.end}
									onChange={(e) =>
										setNewException((prev) => ({
											...prev,
											end: e.target.value,
										}))
									}
									className={cn(
										"w-full px-3 py-2 text-sm bg-background border border-border rounded-lg",
										"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
									)}
								/>
							</div>
						</div>
					)}

					{/* Action buttons */}
					<div className="flex justify-end gap-2 pt-2">
						<Button variant="secondary" size="sm" onClick={() => setIsAdding(false)}>
							Cancel
						</Button>
						<Button
							size="sm"
							onClick={handleAdd}
							disabled={!newException.date || !newException.description}
						>
							Add
						</Button>
					</div>
				</div>
			)}

			{/* Exceptions list */}
			{sortedExceptions.length === 0 ? (
				<div className="text-center py-6 text-sm text-muted-foreground">
					No exceptions configured
				</div>
			) : (
				<div className="space-y-2">
					{sortedExceptions.map((exc) => {
						const past = isPast(exc.date);
						return (
							<div
								key={exc.date}
								className={cn(
									"flex items-center justify-between p-3 rounded-lg border",
									past
										? "bg-muted/30 border-border opacity-60"
										: exc.type === "closed"
											? "bg-red-50 border-red-100"
											: "bg-orange-50 border-orange-100",
								)}
							>
								<div className="flex items-center gap-3">
									{/* Type icon */}
									<div
										className={cn(
											"p-2 rounded-lg",
											exc.type === "closed"
												? "bg-red-100 text-red-600"
												: "bg-orange-100 text-orange-600",
										)}
									>
										{exc.type === "closed" ? (
											<Calendar className="w-4 h-4" />
										) : (
											<Clock className="w-4 h-4" />
										)}
									</div>

									{/* Details */}
									<div>
										<div className="text-sm font-medium text-foreground">{exc.description}</div>
										<div className="text-xs text-muted-foreground">
											{formatDate(exc.date)}
											{exc.type === "modified" &&
												exc.start &&
												exc.end &&
												` \u2022 ${formatHoursRange(exc.start, exc.end)}`}
										</div>
									</div>
								</div>

								{!readOnly && (
									<button
										type="button"
										onClick={() => onRemove(exc.date)}
										disabled={isLoading}
										className={cn(
											"p-2 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-50 transition-colors",
											isLoading && "opacity-50 cursor-not-allowed",
										)}
										title="Remove exception"
									>
										<Trash2 className="w-4 h-4" />
									</button>
								)}
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
