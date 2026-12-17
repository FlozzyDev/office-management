"use client";

import { cn } from "@/lib/utils";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as React from "react";

/**
 * Tooltip — COZY1.0-styled hover tooltip built on Radix.
 *
 * **Use this for any "show me what this is on hover" affordance** in the
 * web app — replacing the native HTML `title="..."` attribute. The
 * native attribute is slow to appear, can't be styled, and is
 * inconsistent across browsers; this component is instant, styled to the
 * design system, and accessible (announces to screen readers, focusable).
 *
 * The provider must be mounted once near the root of the React tree —
 * `App.tsx` already does this. Individual usage is just the trigger +
 * content pair:
 *
 * ```tsx
 * <Tooltip>
 *   <TooltipTrigger asChild>
 *     <button>...</button>
 *   </TooltipTrigger>
 *   <TooltipContent>Office Chair (4×4)</TooltipContent>
 * </Tooltip>
 * ```
 *
 * The `asChild` prop on `TooltipTrigger` is important — it lets the
 * tooltip wrap an existing element (button, div, etc.) without adding a
 * wrapper span that would break flex/grid layouts.
 */

const TooltipProvider = TooltipPrimitive.Provider;

const Tooltip = TooltipPrimitive.Root;

const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipContent = React.forwardRef<
	React.ElementRef<typeof TooltipPrimitive.Content>,
	React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 6, ...props }, ref) => (
	<TooltipPrimitive.Portal>
		<TooltipPrimitive.Content
			ref={ref}
			sideOffset={sideOffset}
			className={cn(
				// Base — warm dark background with off-white text matches the
				// COZY1.0 warm-gray palette. Slightly less rounded than buttons
				// (rounded-full) and inputs (rounded-xl) — tooltips are smaller
				// and look better with rounded-lg.
				"z-50 select-none rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-gray-50 shadow-lg shadow-black/10",
				// Animation — fade + zoom in/out, slide from the appropriate
				// side. Same pattern DropdownMenuContent uses.
				"data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1",
				className,
			)}
			{...props}
		/>
	</TooltipPrimitive.Portal>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
