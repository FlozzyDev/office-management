interface EditButtonProps {
	onClick: () => void;
}

export function EditButton({ onClick }: EditButtonProps) {
	return (
		<button
			type="button"
			onClick={onClick}
			className="absolute bottom-4 left-4 z-20 bg-pop-500 text-white rounded-full px-6 py-2.5 shadow-lg shadow-pop-500/20 hover:bg-pop-600 font-medium text-sm transition-colors"
		>
			Edit
		</button>
	);
}
