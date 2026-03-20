import {
	PromptInput,
	PromptInputFooter,
	PromptInputTextarea,
	PromptInputTools,
	useProviderAttachments,
} from "@superset/ui/ai-elements/prompt-input";
import { Button } from "@superset/ui/button";
import { Checkbox } from "@superset/ui/checkbox";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@superset/ui/collapsible";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { RadioGroup, RadioGroupItem } from "@superset/ui/radio-group";
import { toast } from "@superset/ui/sonner";
import { Switch } from "@superset/ui/switch";
import { cn } from "@superset/ui/utils";
import {
	ChevronRightIcon,
	FolderOpenIcon,
	Loader2Icon,
	PlusIcon,
} from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { AgentSelect } from "renderer/components/AgentSelect";
import { IssueLinkCommand } from "renderer/components/Chat/ChatInterface/components/IssueLinkCommand";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useHotkeysStore } from "renderer/stores/hotkeys/store";
import { sanitizeBranchNameWithMaxLength } from "shared/utils/branch";
import { useLinkedResources } from "../../hooks/useLinkedResources";
import { useWorkspaceBranchData } from "../../hooks/useWorkspaceBranchData";
import {
	useWorkspaceAgentPreferences,
	type WorkspaceCreateAgent,
} from "../../hooks/useWorkspaceCreate";
import {
	convertAttachments,
	prepareLaunchRequest,
	useWorkspaceSubmit,
} from "../../hooks/useWorkspaceSubmit";
import { useNewWorkspaceModalDraft } from "../../NewWorkspaceModalDraftContext";
import { BaseBranchPickerInline } from "../BaseBranchPickerInline";
import { LinkedResourcePills } from "../LinkedResourcePills";
import { PlusMenu } from "../PlusMenu";
import { type ProjectOption, ProjectPickerPill } from "../ProjectPickerPill";
import { PRLinkCommand } from "../PromptGroup/components/PRLinkCommand";

interface AdvancedWorkspaceFormProps {
	projectId: string | null;
	selectedProject: ProjectOption | undefined;
	recentProjects: ProjectOption[];
	onSelectProject: (projectId: string) => void;
	onImportRepo: () => void;
	onNewProject: () => void;
}

function SectionHeader({ children }: { children: React.ReactNode }) {
	return (
		<div className="flex items-center gap-2 pt-1">
			<span className="text-[10px] uppercase tracking-wider text-muted-foreground/60 font-medium">
				{children}
			</span>
			<div className="flex-1 border-t border-border/50" />
		</div>
	);
}

export function AdvancedWorkspaceForm({
	projectId,
	selectedProject,
	recentProjects,
	onSelectProject,
	onImportRepo,
	onNewProject,
}: AdvancedWorkspaceFormProps) {
	const platform = useHotkeysStore((state) => state.platform);
	const modKey = platform === "darwin" ? "⌘" : "Ctrl";
	const { closeModal, draft, updateDraft } = useNewWorkspaceModalDraft();
	const attachments = useProviderAttachments();
	const {
		baseBranch,
		prompt,
		runSetupScript,
		workspaceName,
		branchName,
		linkedIssues,
		linkedPR,
		customWorktreePath,
		rememberWorktreePath,
	} = draft;
	const runSetupScriptRef = useRef(runSetupScript);
	runSetupScriptRef.current = runSetupScript;

	const {
		enabledAgentPresets,
		selectedAgent,
		setSelectedAgent,
		buildLaunchRequest,
	} = useWorkspaceAgentPreferences();

	const { submitFromPR, submitCreate, isPending, setPendingWorkspace } =
		useWorkspaceSubmit();

	const {
		branchData,
		isBranchesLoading,
		isBranchesError,
		worktreeBranches,
		effectiveBaseBranch,
	} = useWorkspaceBranchData(projectId, baseBranch);

	const { addLinkedIssue, removeLinkedIssue, setLinkedPR, removeLinkedPR } =
		useLinkedResources(linkedIssues, linkedPR, updateDraft);

	const [branchMode, setBranchMode] = useState<"new" | "existing">("new");
	const [issueLinkOpen, setIssueLinkOpen] = useState(false);
	const [prLinkOpen, setPRLinkOpen] = useState(false);
	const [agentExpanded, setAgentExpanded] = useState(false);
	const plusMenuRef = useRef<HTMLDivElement>(null);
	const trimmedPrompt = prompt.trim();
	const firstIssueSlug = linkedIssues[0]?.slug ?? null;

	const { data: worktreePathPreview } =
		electronTrpc.workspaces.previewWorktreePath.useQuery(
			{ projectId: projectId ?? "", branchName: branchName || undefined },
			{ enabled: !!projectId },
		);

	const selectDirectoryMutation =
		electronTrpc.window.selectDirectory.useMutation();

	const handleBrowseWorktreePath = useCallback(async () => {
		try {
			const result = await selectDirectoryMutation.mutateAsync({
				title: "Select worktree location",
			});
			if (!result.canceled && result.path) {
				updateDraft({ customWorktreePath: result.path });
			}
		} catch {
			toast.error("Failed to open directory picker");
		}
	}, [selectDirectoryMutation, updateDraft]);

	const handleCreate = useCallback(async () => {
		if (!projectId) {
			toast.error("Select a project first");
			return;
		}
		if (isPending) return;

		const displayName =
			workspaceName.trim() || branchName.trim() || "New workspace";

		setPendingWorkspace({
			projectId,
			name: displayName,
			isGeneratingBranchName: false,
		});

		let convertedFiles: Awaited<ReturnType<typeof convertAttachments>>;
		try {
			convertedFiles = await convertAttachments(attachments.files);
		} catch (err) {
			setPendingWorkspace(null);
			toast.error(
				err instanceof Error ? err.message : "Failed to process attachments",
			);
			return;
		}

		let launchRequest: ReturnType<typeof prepareLaunchRequest>;
		try {
			launchRequest = prepareLaunchRequest(
				buildLaunchRequest,
				trimmedPrompt,
				convertedFiles,
				firstIssueSlug ?? undefined,
			);
		} catch (error) {
			setPendingWorkspace(null);
			toast.error(
				error instanceof Error
					? error.message
					: "Failed to prepare agent launch",
			);
			return;
		}

		const resolvedWorktreePath = customWorktreePath || undefined;

		if (linkedPR) {
			submitFromPR({
				projectId,
				linkedPR,
				workspaceName: workspaceName.trim() || undefined,
				worktreePath: resolvedWorktreePath,
				launchRequest,
			});
			return;
		}

		submitCreate({
			projectId,
			workspaceName: workspaceName.trim() || undefined,
			prompt: trimmedPrompt || undefined,
			branchName: branchName.trim()
				? sanitizeBranchNameWithMaxLength(branchName.trim(), undefined, {
						preserveCase: true,
					})
				: undefined,
			baseBranch: baseBranch || undefined,
			useExistingBranch: branchMode === "existing" || undefined,
			worktreePath: resolvedWorktreePath,
			launchRequest,
			resolveInitialCommands: (commands) =>
				runSetupScriptRef.current ? commands : null,
		});
	}, [
		attachments.files,
		baseBranch,
		branchMode,
		branchName,
		buildLaunchRequest,
		customWorktreePath,
		firstIssueSlug,
		isPending,
		linkedPR,
		projectId,
		setPendingWorkspace,
		submitCreate,
		submitFromPR,
		trimmedPrompt,
		workspaceName,
	]);

	const handleBaseBranchSelect = (selectedBaseBranch: string) => {
		updateDraft({ baseBranch: selectedBaseBranch });
	};

	const worktreeLocationMode = customWorktreePath ? "custom" : "default";

	return (
		<div className="p-3 space-y-3 overflow-y-auto">
			{/* Project Picker */}
			<div className="flex items-center gap-2">
				<Label className="text-xs text-muted-foreground w-16 shrink-0">
					Project
				</Label>
				<ProjectPickerPill
					selectedProject={selectedProject}
					recentProjects={recentProjects}
					onSelectProject={onSelectProject}
					onImportRepo={onImportRepo}
					onNewProject={onNewProject}
				/>
			</div>

			{/* Workspace Section */}
			<SectionHeader>Workspace</SectionHeader>
			<div className="flex items-center gap-2">
				<Label
					htmlFor="adv-workspace-name"
					className="text-xs text-muted-foreground w-16 shrink-0"
				>
					Name
				</Label>
				<Input
					id="adv-workspace-name"
					className="h-7 text-sm"
					placeholder="Workspace name (optional)"
					value={workspaceName}
					onChange={(e) =>
						updateDraft({
							workspaceName: e.target.value,
							workspaceNameEdited: true,
						})
					}
				/>
			</div>

			{/* Git Section */}
			<SectionHeader>Git</SectionHeader>
			<div className="space-y-2">
				<div className="flex items-center gap-2">
					<Label className="text-xs text-muted-foreground w-16 shrink-0">
						Branch
					</Label>
					<RadioGroup
						value={branchMode}
						onValueChange={(v) => setBranchMode(v as "new" | "existing")}
						className="flex gap-3"
					>
						<div className="flex items-center gap-1.5">
							<RadioGroupItem value="new" id="branch-new" className="size-3" />
							<Label htmlFor="branch-new" className="text-xs cursor-pointer">
								New branch
							</Label>
						</div>
						<div className="flex items-center gap-1.5">
							<RadioGroupItem
								value="existing"
								id="branch-existing"
								className="size-3"
							/>
							<Label
								htmlFor="branch-existing"
								className="text-xs cursor-pointer"
							>
								Existing branch
							</Label>
						</div>
					</RadioGroup>
				</div>

				<div className="flex items-center gap-2">
					<Label
						htmlFor="adv-branch-name"
						className="text-xs text-muted-foreground w-16 shrink-0"
					>
						{branchMode === "new" ? "Name" : "Branch"}
					</Label>
					{branchMode === "new" ? (
						<Input
							id="adv-branch-name"
							className="h-7 text-sm font-mono"
							placeholder="branch-name"
							value={branchName}
							onChange={(e) =>
								updateDraft({
									branchName: e.target.value.replace(/\s+/g, "-"),
									branchNameEdited: true,
								})
							}
							onBlur={() => {
								const sanitized = sanitizeBranchNameWithMaxLength(
									branchName.trim(),
									undefined,
									{ preserveCase: true },
								);
								if (!sanitized) {
									updateDraft({ branchName: "", branchNameEdited: false });
								} else {
									updateDraft({ branchName: sanitized });
								}
							}}
						/>
					) : (
						<div className="flex-1">
							<BaseBranchPickerInline
								effectiveBaseBranch={branchName || null}
								defaultBranch={branchData?.defaultBranch}
								isBranchesLoading={isBranchesLoading}
								isBranchesError={isBranchesError}
								branches={branchData?.branches ?? []}
								worktreeBranches={worktreeBranches}
								onSelectBaseBranch={(name) =>
									updateDraft({ branchName: name, branchNameEdited: true })
								}
							/>
						</div>
					)}
				</div>

				{branchMode === "new" && (
					<div className="flex items-center gap-2">
						<Label className="text-xs text-muted-foreground w-16 shrink-0">
							Base
						</Label>
						<BaseBranchPickerInline
							effectiveBaseBranch={effectiveBaseBranch}
							defaultBranch={branchData?.defaultBranch}
							isBranchesLoading={isBranchesLoading}
							isBranchesError={isBranchesError}
							branches={branchData?.branches ?? []}
							worktreeBranches={worktreeBranches}
							onSelectBaseBranch={handleBaseBranchSelect}
						/>
					</div>
				)}
			</div>

			{/* Worktree Section */}
			<SectionHeader>Worktree</SectionHeader>
			<div className="space-y-2">
				<div className="flex items-center gap-2">
					<Label className="text-xs text-muted-foreground w-16 shrink-0">
						Location
					</Label>
					<RadioGroup
						value={worktreeLocationMode}
						onValueChange={(v) => {
							if (v === "default") {
								updateDraft({ customWorktreePath: null });
							}
						}}
						className="flex gap-3"
					>
						<div className="flex items-center gap-1.5">
							<RadioGroupItem
								value="default"
								id="wt-default"
								className="size-3"
							/>
							<Label htmlFor="wt-default" className="text-xs cursor-pointer">
								Default
							</Label>
						</div>
						<div className="flex items-center gap-1.5">
							<RadioGroupItem
								value="custom"
								id="wt-custom"
								className="size-3"
							/>
							<Label htmlFor="wt-custom" className="text-xs cursor-pointer">
								Custom
							</Label>
						</div>
					</RadioGroup>
				</div>

				{worktreeLocationMode === "default" ? (
					<div className="ml-[4.5rem]">
						<code className="text-[11px] text-muted-foreground/70 break-all">
							{worktreePathPreview?.path ?? "..."}
						</code>
					</div>
				) : (
					<div className="ml-[4.5rem] space-y-2">
						<div className="flex items-center gap-2">
							<Input
								className="h-7 text-sm font-mono flex-1"
								placeholder="/path/to/worktree"
								value={customWorktreePath ?? ""}
								onChange={(e) =>
									updateDraft({ customWorktreePath: e.target.value || null })
								}
							/>
							<Button
								variant="outline"
								size="sm"
								className="h-7 text-xs shrink-0"
								onClick={handleBrowseWorktreePath}
							>
								<FolderOpenIcon className="size-3 mr-1" />
								Browse
							</Button>
						</div>
						<div className="flex items-center gap-2">
							<Checkbox
								id="remember-worktree"
								checked={rememberWorktreePath}
								onCheckedChange={(checked) =>
									updateDraft({ rememberWorktreePath: !!checked })
								}
								className="size-3"
							/>
							<Label
								htmlFor="remember-worktree"
								className="text-[11px] text-muted-foreground cursor-pointer"
							>
								Remember for this project
							</Label>
						</div>
					</div>
				)}
			</div>

			{/* Hooks Section */}
			<SectionHeader>Hooks</SectionHeader>
			<div className="flex items-center gap-2">
				<Label
					htmlFor="adv-run-setup"
					className="text-xs text-muted-foreground w-16 shrink-0"
				>
					Run setup
				</Label>
				<Switch
					id="adv-run-setup"
					checked={runSetupScript}
					onCheckedChange={(checked) =>
						updateDraft({ runSetupScript: checked })
					}
					className="scale-75 origin-left"
				/>
			</div>

			{/* Agent Section (Collapsed) */}
			<Collapsible open={agentExpanded} onOpenChange={setAgentExpanded}>
				<CollapsibleTrigger className="flex items-center gap-2 pt-1 w-full group">
					<ChevronRightIcon
						className={cn(
							"size-3 text-muted-foreground/60 transition-transform",
							agentExpanded && "rotate-90",
						)}
					/>
					<span className="text-[10px] uppercase tracking-wider text-muted-foreground/60 font-medium">
						Agent (optional)
					</span>
					<div className="flex-1 border-t border-border/50" />
				</CollapsibleTrigger>
				<CollapsibleContent>
					<div className="space-y-2 pt-2">
						<div className="flex items-center gap-2">
							<Label className="text-xs text-muted-foreground w-16 shrink-0">
								Agent
							</Label>
							<AgentSelect<WorkspaceCreateAgent>
								agents={enabledAgentPresets}
								value={selectedAgent}
								placeholder="No agent"
								onValueChange={setSelectedAgent}
								onBeforeConfigureAgents={closeModal}
								triggerClassName="h-7 text-xs"
								iconClassName="size-3 object-contain"
								allowNone
								noneLabel="No agent"
								noneValue="none"
							/>
						</div>

						{selectedAgent !== "none" && (
							<div className="space-y-2">
								<div className="flex items-start gap-2">
									<Label className="text-xs text-muted-foreground w-16 shrink-0 pt-1.5">
										Prompt
									</Label>
									<div className="flex-1">
										<PromptInput
											onSubmit={() => void handleCreate()}
											multiple
											maxFiles={5}
											maxFileSize={10 * 1024 * 1024}
											className="[&>[data-slot=input-group]]:rounded-lg [&>[data-slot=input-group]]:border-[0.5px] [&>[data-slot=input-group]]:shadow-none [&>[data-slot=input-group]]:bg-foreground/[0.02]"
										>
											<LinkedResourcePills
												linkedPR={linkedPR}
												linkedIssues={linkedIssues}
												hasAttachments={attachments.files.length > 0}
												onRemovePR={removeLinkedPR}
												onRemoveIssue={removeLinkedIssue}
												className="flex flex-wrap items-start gap-2 px-3 pt-2 self-stretch"
											/>
											<PromptInputTextarea
												placeholder="What should the agent do?"
												className="min-h-8 text-sm"
												value={prompt}
												onChange={(e) =>
													updateDraft({ prompt: e.target.value })
												}
											/>
											<PromptInputFooter>
												<PromptInputTools className="gap-1.5" />
												<PlusMenu
													ref={plusMenuRef}
													onOpenIssueLink={() =>
														requestAnimationFrame(() =>
															setIssueLinkOpen(true),
														)
													}
													onOpenPRLink={() =>
														requestAnimationFrame(() => setPRLinkOpen(true))
													}
													trigger={
														<Button
															variant="ghost"
															size="icon-sm"
															className="size-6"
														>
															<PlusIcon className="size-3.5" />
														</Button>
													}
												/>
												<IssueLinkCommand
													variant="popover"
													anchorRef={plusMenuRef}
													open={issueLinkOpen}
													onOpenChange={setIssueLinkOpen}
													onSelect={addLinkedIssue}
												/>
												<PRLinkCommand
													open={prLinkOpen}
													onOpenChange={setPRLinkOpen}
													onSelect={setLinkedPR}
													projectId={projectId}
													anchorRef={plusMenuRef}
												/>
											</PromptInputFooter>
										</PromptInput>
									</div>
								</div>
							</div>
						)}
					</div>
				</CollapsibleContent>
			</Collapsible>

			{/* Footer */}
			<div className="flex items-center justify-between pt-1 border-t border-border/50">
				<span className="text-[11px] text-muted-foreground/50">
					{modKey}+Enter to create
				</span>
				<div className="flex items-center gap-2">
					<Button
						variant="ghost"
						size="sm"
						className="h-7 text-xs"
						onClick={closeModal}
					>
						Cancel
					</Button>
					<Button
						size="sm"
						className="h-7 text-xs"
						onClick={() => void handleCreate()}
						disabled={isPending}
					>
						{isPending ? (
							<Loader2Icon className="size-3 animate-spin mr-1" />
						) : null}
						Create
					</Button>
				</div>
			</div>
		</div>
	);
}
