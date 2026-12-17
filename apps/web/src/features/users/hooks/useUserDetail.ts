import { usePermissions, useWorkingHours } from "@/hooks";
import { usePlaces } from "@/hooks/usePlaces";
import { useRoles } from "@/hooks/useRoles";
import { useUserDepartments } from "@/hooks/useUserDepartments";
import { useUserGroups } from "@/hooks/useUserGroups";
import { userGroupsApi, usersApi } from "@/lib/api";
import type { UpdateUserRequest } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import type { DailyStatusType, StatusDefaults } from "@app/core-domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

type DetailTab = "details" | "admin";

export function useUserDetail(userId: string, onClose: () => void) {
	const queryClient = useQueryClient();
	const { user: currentUser } = useAuthStore();
	const { hasPermission } = usePermissions();
	const canManageUsers = hasPermission("manage_users");
	const [activeTab, setActiveTab] = useState<DetailTab>("details");
	const [isEditing, setIsEditing] = useState(false);
	const [editedName, setEditedName] = useState("");
	const [isEditingTitle, setIsEditingTitle] = useState(false);
	const [editedTitle, setEditedTitle] = useState("");
	const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
	const [showSuspendConfirm, setShowSuspendConfirm] = useState(false);
	const [localSchedule, setLocalSchedule] = useState<StatusDefaults | undefined>(undefined);
	const [hasScheduleChanges, setHasScheduleChanges] = useState(false);

	// ── Queries ────────────────────────────────────────────────────────────

	const { data: user, isLoading } = useQuery({
		queryKey: ["user", userId],
		queryFn: () => usersApi.getById(userId),
	});

	const { roles } = useRoles();

	const { userGroups: groups } = useUserGroups();

	const { places } = usePlaces();

	const { userDepartments: departments } = useUserDepartments();

	// ── Derived values ─────────────────────────────────────────────────────

	const sites = useMemo(
		() => places.filter((p) => p.type === "Site").sort((a, b) => a.name.localeCompare(b.name)),
		[places],
	);

	const assignedSite = user?.assignedSiteId
		? places.find((p) => p._id === user.assignedSiteId)
		: null;

	const userDepartment = user?.departmentId
		? departments.find((d) => d._id === user.departmentId)
		: null;

	const sortedDepartments = useMemo(
		() => [...departments].sort((a, b) => a.name.localeCompare(b.name)),
		[departments],
	);

	const effectiveRoleId = user?.roleId || "";

	const userRole = roles.find((r) => r._id === effectiveRoleId);

	const roleOrder = ["Visitor", "Member", "Site Manager", "Organization Admin", "Owner"];
	const isCurrentUserOwner = currentUser?.isOwner ?? false;

	const sortedRoles = useMemo(() => {
		return [...roles]
			.filter((role) => {
				if (role.name === "Owner" && !isCurrentUserOwner) {
					return false;
				}
				return true;
			})
			.sort((a, b) => {
				const indexA = roleOrder.indexOf(a.name);
				const indexB = roleOrder.indexOf(b.name);
				const orderA = indexA === -1 ? roleOrder.length : indexA;
				const orderB = indexB === -1 ? roleOrder.length : indexB;
				return orderA - orderB;
			});
	}, [roles, isCurrentUserOwner]);

	const userGroups = groups
		.filter((g) => user?.groupIds?.includes(g._id))
		.sort((a, b) => a.name.localeCompare(b.name));

	const primaryGroup = user?.primaryGroupId
		? groups.find((g) => g._id === user.primaryGroupId)
		: null;

	const sortedGroups = useMemo(
		() => [...groups].sort((a, b) => a.name.localeCompare(b.name)),
		[groups],
	);

	const tabOptions = useMemo(
		() => [
			{ value: "details" as const, label: "Details" },
			{ value: "admin" as const, label: "Admin Actions" },
		],
		[],
	);

	// ── Working hours ──────────────────────────────────────────────────────

	const { config: siteWorkingHours } = useWorkingHours(user?.assignedSiteId);

	const closedDays = useMemo(() => {
		if (!siteWorkingHours?.schedule) return [];
		const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
		return days.filter(
			(d) => !siteWorkingHours.schedule?.[d as keyof typeof siteWorkingHours.schedule]?.isOpen,
		);
	}, [siteWorkingHours]);

	// ── Effects ────────────────────────────────────────────────────────────

	useEffect(() => {
		if (user?.statusDefaults) {
			setLocalSchedule(user.statusDefaults);
			setHasScheduleChanges(false);
		}
	}, [user?.statusDefaults]);

	// ── Mutations ──────────────────────────────────────────────────────────

	const updateUserMutation = useMutation({
		mutationFn: (data: UpdateUserRequest) => usersApi.update(userId, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user", userId] });
			setIsEditing(false);
		},
	});

	const removeFromGroupMutation = useMutation({
		mutationFn: (groupId: string) => userGroupsApi.removeMember(groupId, userId),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user", userId] });
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
		},
	});

	const deleteUserMutation = useMutation({
		mutationFn: () => usersApi.delete(userId),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			setShowDeleteConfirm(false);
			toast.success(`${user?.name || "User"} deleted`);
			onClose();
		},
		onError: () => {
			setShowDeleteConfirm(false);
			toast.error("Failed to delete user");
		},
	});

	const suspendMutation = useMutation({
		mutationFn: () => usersApi.update(userId, { status: "suspended" }),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user", userId] });
			setShowSuspendConfirm(false);
			toast.success(`${user?.name || "User"} suspended`);
		},
		onError: () => {
			setShowSuspendConfirm(false);
			toast.error("Failed to suspend user");
		},
	});

	const unsuspendMutation = useMutation({
		mutationFn: () => usersApi.update(userId, { status: "active" }),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user", userId] });
			toast.success(`${user?.name || "User"} reactivated`);
		},
		onError: () => {
			toast.error("Failed to reactivate user");
		},
	});

	// ── Permission checks ──────────────────────────────────────────────────

	const canSuspend = currentUser?.id !== userId && user?.status === "active";
	const canUnsuspend = currentUser?.id !== userId && user?.status === "suspended";

	// ── Handlers ───────────────────────────────────────────────────────────

	const handleStartEdit = () => {
		setEditedName(user?.name || "");
		setIsEditing(true);
	};

	const handleSaveName = () => {
		if (editedName.trim()) {
			updateUserMutation.mutate({ name: editedName.trim() });
		}
	};

	const handleStartEditTitle = () => {
		setEditedTitle(user?.title || "");
		setIsEditingTitle(true);
	};

	const handleSaveTitle = () => {
		updateUserMutation.mutate(
			{ title: editedTitle.trim() || undefined },
			{
				onSuccess: () => {
					setIsEditingTitle(false);
				},
			},
		);
	};

	const handleRoleChange = (roleId: string) => {
		updateUserMutation.mutate({ roleId });
	};

	const handleSiteChange = (siteId: string) => {
		updateUserMutation.mutate({ assignedSiteId: siteId });
	};

	const handleDepartmentChange = (departmentId: string) => {
		updateUserMutation.mutate({
			departmentId: departmentId === "none" ? undefined : departmentId,
		});
	};

	const handlePrimaryGroupChange = (groupId: string) => {
		updateUserMutation.mutate({
			primaryGroupId: groupId === "none" ? null : groupId,
		});
	};

	const handleRemoveFromGroup = (groupId: string) => {
		removeFromGroupMutation.mutate(groupId);
	};

	const handleDelete = () => {
		setShowDeleteConfirm(true);
	};

	const handleConfirmDelete = () => {
		deleteUserMutation.mutate();
	};

	const handleDayClick = (day: string, newStatus: DailyStatusType | undefined) => {
		setLocalSchedule((prev) => ({ ...prev, [day]: newStatus }));
		setHasScheduleChanges(true);
	};

	const handleSaveSchedule = () => {
		updateUserMutation.mutate({ statusDefaults: localSchedule } as UpdateUserRequest, {
			onSuccess: () => {
				setHasScheduleChanges(false);
				toast.success("Work schedule updated");
			},
		});
	};

	return {
		// Data
		user,
		isLoading,
		roles,
		groups,
		places,
		departments,
		// Derived
		sites,
		assignedSite,
		userDepartment,
		sortedDepartments,
		sortedRoles,
		effectiveRoleId,
		userRole,
		userGroups,
		primaryGroup,
		sortedGroups,
		closedDays,
		canManageUsers,
		currentUser,
		// Permission checks
		canSuspend,
		canUnsuspend,
		// Edit state
		isEditing,
		setIsEditing,
		editedName,
		setEditedName,
		isEditingTitle,
		setIsEditingTitle,
		editedTitle,
		setEditedTitle,
		localSchedule,
		hasScheduleChanges,
		// Modal state
		showDeleteConfirm,
		setShowDeleteConfirm,
		showSuspendConfirm,
		setShowSuspendConfirm,
		// Tab state
		activeTab,
		setActiveTab,
		tabOptions,
		// Handlers
		handleStartEdit,
		handleSaveName,
		handleStartEditTitle,
		handleSaveTitle,
		handleRoleChange,
		handleSiteChange,
		handleDepartmentChange,
		handlePrimaryGroupChange,
		handleRemoveFromGroup,
		handleDelete,
		handleConfirmDelete,
		handleDayClick,
		handleSaveSchedule,
		// Mutation states
		updateUserMutation,
		deleteUserMutation,
		suspendMutation,
		unsuspendMutation,
		removeFromGroupMutation,
	};
}
