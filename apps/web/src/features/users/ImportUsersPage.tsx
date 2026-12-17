import {
	AlertBanner,
	Button,
	Card,
	CardContent,
	CardHeader,
	CardTitle,
	Checkbox,
} from "@/components";
import {
	USER_IMPORT_TEMPLATE_URL,
	type UserImportAction,
	type UserImportOptions,
	type UserImportPreview,
	type UserImportRow,
	type UserImportSummary,
	userImportApi,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

const MAX_FILE_BYTES = 1024 * 1024;

const ACTION_STYLES: Record<UserImportAction, string> = {
	create: "bg-green-100 text-green-800",
	update: "bg-blue-100 text-blue-700",
	unchanged: "bg-gray-100 text-gray-600",
	skip: "bg-orange-100 text-orange-700",
	error: "bg-red-100 text-red-800",
};

const SUMMARY_FIELDS: Array<{ key: keyof UserImportSummary; label: string }> = [
	{ key: "rows", label: "Rows" },
	{ key: "create", label: "New" },
	{ key: "update", label: "Updated" },
	{ key: "unchanged", label: "Unchanged" },
	{ key: "skip", label: "Skipped" },
	{ key: "error", label: "Errors" },
];

function formatValue(value: unknown): string {
	if (value === null || value === undefined || value === "") return "(empty)";
	return Array.isArray(value) ? value.join("; ") : String(value);
}

const REQUEST_ERRORS: Record<string, string> = {
	import_has_errors: 'Some rows have errors. Fix the file or tick "Apply valid rows only".',
	import_stale: "Some people changed since the preview. Preview the file again.",
	import_expired: "The preview expired. Preview the file again.",
	import_applied: "This import was already applied.",
};

function csvCell(value: string): string {
	const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
	return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function downloadErrors(rows: UserImportRow[]) {
	const lines = ["row,email,errors"];
	for (const row of rows) {
		if (row.errors.length === 0) continue;
		lines.push([String(row.row), row.email, row.errors.join("; ")].map(csvCell).join(","));
	}
	const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = "import-errors.csv";
	link.click();
	URL.revokeObjectURL(url);
}

export function ImportUsersPage() {
	const queryClient = useQueryClient();
	const fileInputRef = useRef<HTMLInputElement>(null);

	const [fileName, setFileName] = useState<string | null>(null);
	const [csv, setCsv] = useState<string | null>(null);
	const [options, setOptions] = useState<UserImportOptions>({});
	const [validRowsOnly, setValidRowsOnly] = useState(false);
	const [preview, setPreview] = useState<UserImportPreview | null>(null);
	const [applied, setApplied] = useState<UserImportSummary | null>(null);

	const previewMutation = useMutation({
		mutationFn: () => userImportApi.preview(csv ?? "", options),
		onSuccess: (result) => {
			setPreview(result);
			setApplied(null);
		},
		onError: () => setPreview(null),
	});

	const applyMutation = useMutation({
		mutationFn: (importId: string) => userImportApi.apply(importId, validRowsOnly),
		onSuccess: (result) => {
			setApplied(result.summary);
			setPreview(null);
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			queryClient.invalidateQueries({ queryKey: ["user-departments"] });
			toast.success("Import applied");
		},
	});

	async function handleFile(file: File | undefined) {
		if (!file) return;
		if (file.size > MAX_FILE_BYTES) {
			toast.error("The file is larger than 1 MB");
			return;
		}
		setCsv(await file.text());
		setFileName(file.name);
		setPreview(null);
		setApplied(null);
		previewMutation.reset();
		applyMutation.reset();
	}

	function setOption<K extends keyof UserImportOptions>(key: K, value: UserImportOptions[K]) {
		setOptions((current) => ({ ...current, [key]: value }));
		setPreview(null);
	}

	// Rows with nothing to report are left out of the table.
	const notableRows = useMemo(
		() =>
			preview?.rows.filter(
				(row) =>
					row.errors.length > 0 || row.warnings.length > 0 || Object.keys(row.changes).length > 0,
			) ?? [],
		[preview],
	);

	const summary = preview?.summary;
	const rowsToApply = summary ? summary.create + summary.update : 0;
	const hasErrors = (summary?.error ?? 0) > 0;
	const canApply = rowsToApply > 0 && (!hasErrors || validRowsOnly);
	const requestError = previewMutation.error ?? applyMutation.error;

	return (
		<div className="p-6 max-w-5xl mx-auto space-y-6">
			<div>
				<Link to="/users" className="text-sm text-muted-foreground hover:text-foreground">
					&larr; Users
				</Link>
				<h1 className="text-2xl font-bold mt-1">Import users (CSV)</h1>
				<p className="text-sm text-muted-foreground mt-1">
					Add or update people from a spreadsheet. Nothing is saved until you apply the preview. An
					empty cell leaves a value as it is; a single <code>-</code> clears it.
				</p>
			</div>

			<Card>
				<CardHeader>
					<CardTitle>1. Choose a file</CardTitle>
				</CardHeader>
				<CardContent className="space-y-4">
					<div className="flex flex-wrap items-center gap-3">
						<Button variant="outline" onClick={() => fileInputRef.current?.click()}>
							{fileName ? "Choose another file" : "Choose CSV file"}
						</Button>
						{fileName && <span className="text-sm text-foreground">{fileName}</span>}
						<a
							href={USER_IMPORT_TEMPLATE_URL}
							download
							className="text-sm text-pop-700 hover:underline ml-auto"
						>
							Download template
						</a>
						<input
							ref={fileInputRef}
							type="file"
							accept=".csv,text/csv"
							className="hidden"
							onChange={(e) => {
								void handleFile(e.target.files?.[0]);
								e.target.value = "";
							}}
						/>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
						<Checkbox
							checked={options.create_departments ?? false}
							onChange={(checked) => setOption("create_departments", checked)}
							label="Create missing departments"
						/>
						<Checkbox
							checked={options.create_groups ?? false}
							onChange={(checked) => setOption("create_groups", checked)}
							label="Create missing groups"
						/>
						<Checkbox
							checked={options.groups_mode === "add"}
							onChange={(checked) => setOption("groups_mode", checked ? "add" : "replace")}
							label="Keep existing groups"
							description="Otherwise the groups column replaces a person's groups."
						/>
						<Checkbox
							checked={options.reactivate ?? false}
							onChange={(checked) => setOption("reactivate", checked)}
							label="Reactivate suspended or deleted users"
						/>
					</div>

					<div className="flex justify-end">
						<Button
							onClick={() => previewMutation.mutate()}
							disabled={!csv}
							isLoading={previewMutation.isPending}
						>
							Preview
						</Button>
					</div>
				</CardContent>
			</Card>

			{requestError && (
				<AlertBanner
					variant="error"
					message={
						requestError instanceof Error
							? (REQUEST_ERRORS[requestError.message] ?? requestError.message)
							: "The import failed"
					}
				/>
			)}

			{applied && (
				<AlertBanner
					variant="success"
					message={`Import applied: ${applied.create} new, ${applied.update} updated, ${applied.skip} skipped, ${applied.error} with errors.`}
				/>
			)}

			{preview && summary && (
				<Card>
					<CardHeader>
						<CardTitle>2. Review and apply</CardTitle>
					</CardHeader>
					<CardContent className="space-y-4">
						<div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
							{SUMMARY_FIELDS.map(({ key, label }) => (
								<div key={key} className="rounded-xl border border-gray-100 p-3 text-center">
									<p className="text-xl font-bold text-foreground">{summary[key]}</p>
									<p className="text-xs text-muted-foreground">{label}</p>
								</div>
							))}
						</div>

						{preview.new_departments.length > 0 && (
							<p className="text-sm text-muted-foreground">
								New departments: {preview.new_departments.join(", ")}
							</p>
						)}
						{preview.new_groups.length > 0 && (
							<p className="text-sm text-muted-foreground">
								New groups: {preview.new_groups.join(", ")}
							</p>
						)}

						{notableRows.length > 0 ? (
							<div className="overflow-x-auto max-h-[480px] overflow-y-auto border border-border rounded-xl">
								<table className="w-full text-sm">
									<thead className="sticky top-0 bg-card">
										<tr className="border-b border-border text-left">
											<th className="px-3 py-2 font-medium text-muted-foreground w-16">Row</th>
											<th className="px-3 py-2 font-medium text-muted-foreground">Email</th>
											<th className="px-3 py-2 font-medium text-muted-foreground w-28">Action</th>
											<th className="px-3 py-2 font-medium text-muted-foreground">Details</th>
										</tr>
									</thead>
									<tbody>
										{notableRows.map((row) => (
											<tr key={row.row} className="border-b border-border/50 align-top">
												<td className="px-3 py-2 text-muted-foreground">{row.row}</td>
												<td className="px-3 py-2 text-foreground">{row.email}</td>
												<td className="px-3 py-2">
													<span
														className={cn(
															"inline-flex px-2 py-0.5 rounded-full text-xs font-medium capitalize",
															ACTION_STYLES[row.action],
														)}
													>
														{row.action}
													</span>
												</td>
												<td className="px-3 py-2 space-y-0.5">
													{row.errors.map((error) => (
														<p key={error} className="text-red-600">
															{error}
														</p>
													))}
													{row.warnings.map((warning) => (
														<p key={warning} className="text-orange-600">
															{warning}
														</p>
													))}
													{Object.entries(row.changes).map(([field, change]) => (
														<p key={field} className="text-muted-foreground">
															<span className="text-foreground">{field}</span>:{" "}
															{formatValue(change.from)} &rarr; {formatValue(change.to)}
														</p>
													))}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						) : (
							<p className="text-sm text-muted-foreground">No changes, warnings or errors.</p>
						)}

						<div className="flex flex-wrap items-center justify-between gap-3">
							<div className="flex items-center gap-4">
								{hasErrors && (
									<>
										<Checkbox
											checked={validRowsOnly}
											onChange={setValidRowsOnly}
											label="Apply valid rows only"
										/>
										<button
											type="button"
											onClick={() => downloadErrors(preview.rows)}
											className="text-sm text-pop-700 hover:underline"
										>
											Download errors
										</button>
									</>
								)}
							</div>
							<Button
								onClick={() => applyMutation.mutate(preview.import_id)}
								disabled={!canApply}
								isLoading={applyMutation.isPending}
							>
								Apply {rowsToApply} {rowsToApply === 1 ? "row" : "rows"}
							</Button>
						</div>
					</CardContent>
				</Card>
			)}
		</div>
	);
}
