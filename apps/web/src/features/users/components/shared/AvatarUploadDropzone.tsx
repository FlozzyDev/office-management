import { ImageIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2MB

interface AvatarUploadDropzoneProps {
	/** Called with a validated File ready for cropping. */
	onFileSelected: (file: File) => void;
	disabled?: boolean;
}

/**
 * Drag-and-drop / click-to-upload zone for an avatar image.
 *
 * Validates type + size, then hands a `File` off via `onFileSelected`.
 * Visual idiom matches the floorplan dropzone (dashed warm border,
 * sage-green active state) for consistency.
 */
export function AvatarUploadDropzone({
	onFileSelected,
	disabled = false,
}: AvatarUploadDropzoneProps) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [isDragging, setIsDragging] = useState(false);

	const validateAndSubmit = useCallback(
		(file: File) => {
			if (!ALLOWED_TYPES.includes(file.type)) {
				toast.error("Invalid file type. Use PNG, JPEG, or WebP.");
				return;
			}
			if (file.size > MAX_FILE_SIZE) {
				toast.error("File too large. Maximum size is 2MB.");
				return;
			}
			onFileSelected(file);
		},
		[onFileSelected],
	);

	const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (file) validateAndSubmit(file);
		// Clear so re-selecting the same file fires onChange again
		if (fileInputRef.current) fileInputRef.current.value = "";
	};

	const handleDrop = (e: React.DragEvent) => {
		e.preventDefault();
		setIsDragging(false);
		if (disabled) return;
		const file = e.dataTransfer.files?.[0];
		if (file) validateAndSubmit(file);
	};

	const openPicker = () => {
		if (!disabled) fileInputRef.current?.click();
	};

	return (
		<>
			<input
				ref={fileInputRef}
				type="file"
				accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
				onChange={handleFileChange}
				className="hidden"
				aria-label="Upload avatar image"
				disabled={disabled}
			/>
			{/* biome-ignore lint/a11y/useSemanticElements: drag-drop zone */}
			<div
				role="button"
				tabIndex={disabled ? -1 : 0}
				onClick={openPicker}
				onKeyDown={(e) => {
					if (disabled) return;
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						openPicker();
					}
				}}
				onDrop={handleDrop}
				onDragOver={(e) => {
					e.preventDefault();
					if (!disabled) setIsDragging(true);
				}}
				onDragLeave={() => setIsDragging(false)}
				className={cn(
					"flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 transition-colors",
					disabled ? "border-gray-200 opacity-50 cursor-not-allowed" : "cursor-pointer",
					!disabled &&
						(isDragging
							? "border-pop-500 bg-pop-50/50"
							: "border-gray-200 hover:border-pop-400 hover:bg-pop-50/30"),
				)}
			>
				<ImageIcon className="w-7 h-7 text-gray-300" aria-hidden="true" />
				<span className="text-xs font-medium text-gray-600">
					Drag &amp; drop or click to upload
				</span>
				<span className="text-[10px] text-gray-400">PNG, JPEG, WebP · Max 2MB</span>
			</div>
		</>
	);
}
