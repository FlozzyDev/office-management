import { create } from "zustand";
import type { CurrentUser } from "./api";
import { type SessionProblem, setSessionProblemHandler } from "./api/client";

export type SessionStatus = "loading" | "ready" | "error" | SessionProblem;

interface AuthState {
	user: CurrentUser | null;
	status: SessionStatus;
	setUser: (user: CurrentUser) => void;
	setStatus: (status: Exclude<SessionStatus, "ready">) => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
	user: null,
	status: "loading",
	setUser: (user) => set({ user, status: "ready" }),
	setStatus: (status) => set({ status }),
}));

setSessionProblemHandler((problem) => useAuthStore.getState().setStatus(problem));
