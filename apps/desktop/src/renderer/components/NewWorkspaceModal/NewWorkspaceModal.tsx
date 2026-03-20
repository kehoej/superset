import {
	PromptInputProvider,
	usePromptInputController,
} from "@superset/ui/ai-elements/prompt-input";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { toast } from "@superset/ui/sonner";
import { ToggleGroup, ToggleGroupItem } from "@superset/ui/toggle-group";
import { cn } from "@superset/ui/utils";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useOpenProject } from "renderer/react-query/projects";
import {
	useCloseNewWorkspaceModal,
	useNewWorkspaceModalOpen,
	usePreSelectedProjectId,
} from "renderer/stores/new-workspace-modal";
import { NewWorkspaceModalContent } from "./components/NewWorkspaceModalContent";
import {
	NewWorkspaceModalDraftProvider,
	type NewWorkspaceMode,
	useNewWorkspaceModalDraft,
} from "./NewWorkspaceModalDraftContext";

/** Syncs the mode from settings DB into draft state on mount. */
function ModeSyncFromSettings() {
	const { data: savedMode } =
		electronTrpc.settings.getNewWorkspaceMode.useQuery();
	const { updateDraft, draft } = useNewWorkspaceModalDraft();
	const hasSyncedRef = useRef(false);

	useEffect(() => {
		if (savedMode && !hasSyncedRef.current) {
			hasSyncedRef.current = true;
			if (savedMode !== draft.mode) {
				updateDraft({ mode: savedMode as NewWorkspaceMode });
			}
		}
	}, [savedMode, draft.mode, updateDraft]);

	return null;
}

function ModeToggle() {
	const { draft, updateDraft } = useNewWorkspaceModalDraft();
	const setModeMutation =
		electronTrpc.settings.setNewWorkspaceMode.useMutation();

	const handleModeChange = (value: string) => {
		if (!value) return; // ToggleGroup fires empty string when deselecting
		const mode = value as NewWorkspaceMode;
		updateDraft({ mode });
		setModeMutation.mutate({ mode });
	};

	return (
		<ToggleGroup
			type="single"
			value={draft.mode}
			onValueChange={handleModeChange}
			className="h-6 bg-muted/50 rounded-md p-0.5"
		>
			<ToggleGroupItem
				value="quick"
				className={cn(
					"h-5 px-2 text-[11px] rounded data-[state=on]:bg-background data-[state=on]:shadow-sm",
				)}
			>
				Quick
			</ToggleGroupItem>
			<ToggleGroupItem
				value="advanced"
				className={cn(
					"h-5 px-2 text-[11px] rounded data-[state=on]:bg-background data-[state=on]:shadow-sm",
				)}
			>
				Advanced
			</ToggleGroupItem>
		</ToggleGroup>
	);
}

/** Clears the PromptInputProvider text & attachments when the draft resets. */
function PromptInputResetSync() {
	const { resetKey } = useNewWorkspaceModalDraft();
	const { textInput, attachments } = usePromptInputController();
	const prevResetKeyRef = useRef(resetKey);

	useEffect(() => {
		if (resetKey !== prevResetKeyRef.current) {
			prevResetKeyRef.current = resetKey;
			textInput.clear();
			attachments.clear();
		}
	}, [resetKey, textInput.clear, attachments.clear]);

	return null;
}

export function NewWorkspaceModal() {
	const isOpen = useNewWorkspaceModalOpen();
	const closeModal = useCloseNewWorkspaceModal();
	const navigate = useNavigate();
	const { openNew } = useOpenProject();
	const preSelectedProjectId = usePreSelectedProjectId();

	// Prevents AgentSelect from flashing "No agent" while presets load after refresh.
	electronTrpc.settings.getAgentPresets.useQuery();

	const handleImportRepo = async () => {
		closeModal();
		try {
			await openNew();
		} catch (error) {
			toast.error("Failed to open project", {
				description:
					error instanceof Error ? error.message : "An unknown error occurred",
			});
		}
	};

	const handleNewProject = () => {
		closeModal();
		navigate({ to: "/new-project" });
	};

	return (
		<NewWorkspaceModalDraftProvider onClose={closeModal}>
			<PromptInputProvider>
				<PromptInputResetSync />
				<ModeSyncFromSettings />
				<Dialog open={isOpen} onOpenChange={(open) => !open && closeModal()}>
					<DialogHeader className="sr-only">
						<DialogTitle>New Workspace</DialogTitle>
						<DialogDescription>Create a new workspace</DialogDescription>
					</DialogHeader>
					<DialogContent
						showCloseButton={false}
						onFocusOutside={(e) => e.preventDefault()}
						className="bg-popover text-popover-foreground sm:max-w-[560px] max-h-[min(80vh,700px)] !top-[calc(50%-min(40vh,350px))] !-translate-y-0 flex flex-col overflow-hidden p-0"
					>
						<div className="flex items-center justify-between px-3 pt-3">
							<span className="text-sm font-medium text-foreground">
								New Workspace
							</span>
							<ModeToggle />
						</div>
						<NewWorkspaceModalContent
							isOpen={isOpen}
							preSelectedProjectId={preSelectedProjectId}
							onImportRepo={handleImportRepo}
							onNewProject={handleNewProject}
						/>
					</DialogContent>
				</Dialog>
			</PromptInputProvider>
		</NewWorkspaceModalDraftProvider>
	);
}
