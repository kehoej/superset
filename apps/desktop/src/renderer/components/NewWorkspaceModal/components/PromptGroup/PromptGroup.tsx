import type { AgentLaunchRequest } from "@superset/shared/agent-launch";
import {
	PromptInput,
	PromptInputAttachment,
	PromptInputAttachments,
	PromptInputButton,
	PromptInputFooter,
	PromptInputSubmit,
	PromptInputTextarea,
	PromptInputTools,
	usePromptInputAttachments,
	useProviderAttachments,
} from "@superset/ui/ai-elements/prompt-input";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Input } from "@superset/ui/input";
import { toast } from "@superset/ui/sonner";
import { cn } from "@superset/ui/utils";
import { AnimatePresence, motion } from "framer-motion";
import {
	ArrowUpIcon,
	Loader2Icon,
	PaperclipIcon,
	PlusIcon,
} from "lucide-react";
import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import { LuGitPullRequest } from "react-icons/lu";
import { SiLinear } from "react-icons/si";
import { AgentSelect } from "renderer/components/AgentSelect";
import { LinkedIssuePill } from "renderer/components/Chat/ChatInterface/components/ChatInputFooter/components/LinkedIssuePill";
import { IssueLinkCommand } from "renderer/components/Chat/ChatInterface/components/IssueLinkCommand";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useHotkeysStore } from "renderer/stores/hotkeys/store";
import {
	useSetIsGeneratingBranchName,
	useSetPendingWorkspace,
} from "renderer/stores/new-workspace-modal";
import { sanitizeBranchNameWithMaxLength } from "shared/utils/branch";
import { useWorkspaceBranchData } from "../../hooks/useWorkspaceBranchData";
import {
	convertBlobUrlToDataUrl,
	useWorkspaceAgentPreferences,
	type WorkspaceCreateAgent,
} from "../../hooks/useWorkspaceCreate";
import type { LinkedPR } from "../../NewWorkspaceModalDraftContext";
import { useNewWorkspaceModalDraft } from "../../NewWorkspaceModalDraftContext";
import { BaseBranchPickerInline } from "../BaseBranchPickerInline";
import { type ProjectOption, ProjectPickerPill } from "../ProjectPickerPill";
import { LinkedPRPill } from "./components/LinkedPRPill";
import { PRLinkCommand } from "./components/PRLinkCommand";

const PILL_BUTTON_CLASS =
	"!h-[22px] min-h-0 rounded-md border-[0.5px] border-border bg-foreground/[0.04] shadow-none text-[11px]";

interface PromptGroupProps {
	projectId: string | null;
	selectedProject: ProjectOption | undefined;
	recentProjects: ProjectOption[];
	onSelectProject: (projectId: string) => void;
	onImportRepo: () => void;
	onNewProject: () => void;
}

export function PromptGroup(props: PromptGroupProps) {
	return <PromptGroupInner {...props} />;
}

const PlusMenu = forwardRef<
	HTMLDivElement,
	{ onOpenIssueLink: () => void; onOpenPRLink: () => void }
>(function PlusMenu({ onOpenIssueLink, onOpenPRLink }, ref) {
	const attachments = usePromptInputAttachments();

	return (
		<div ref={ref}>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<PromptInputButton className={`${PILL_BUTTON_CLASS} w-[22px]`}>
						<PlusIcon className="size-3.5" />
					</PromptInputButton>
				</DropdownMenuTrigger>
				<DropdownMenuContent side="top" align="end" className="w-52">
					<DropdownMenuItem onSelect={() => attachments.openFileDialog()}>
						<PaperclipIcon className="size-4" />
						Add attachment
					</DropdownMenuItem>
					<DropdownMenuItem onSelect={onOpenIssueLink}>
						<SiLinear className="size-4" />
						Link issue
					</DropdownMenuItem>
					<DropdownMenuItem onSelect={onOpenPRLink}>
						<LuGitPullRequest className="size-4" />
						Link pull request
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
});

function PromptGroupInner({
	projectId,
	selectedProject,
	recentProjects,
	onSelectProject,
	onImportRepo,
	onNewProject,
}: PromptGroupProps) {
	const platform = useHotkeysStore((state) => state.platform);
	const modKey = platform === "darwin" ? "⌘" : "Ctrl";
	const {
		closeModal,
		createWorkspace,
		createFromPr,
		draft,
		runAsyncAction,
		updateDraft,
	} = useNewWorkspaceModalDraft();
	const attachments = useProviderAttachments();
	const setPendingWorkspace = useSetPendingWorkspace();
	const setIsGeneratingBranchNameGlobal = useSetIsGeneratingBranchName();
	const {
		baseBranch,
		prompt,
		runSetupScript,
		workspaceName,
		workspaceNameEdited,
		branchName,
		branchNameEdited,
		linkedIssues,
		linkedPR,
	} = draft;
	const runSetupScriptRef = useRef(runSetupScript);
	runSetupScriptRef.current = runSetupScript;
	const {
		enabledAgentPresets,
		selectedAgent,
		setSelectedAgent,
		buildLaunchRequest,
	} = useWorkspaceAgentPreferences();
	const [issueLinkOpen, setIssueLinkOpen] = useState(false);
	const [prLinkOpen, setPRLinkOpen] = useState(false);
	const plusMenuRef = useRef<HTMLDivElement>(null);
	const trimmedPrompt = prompt.trim();
	const firstIssueSlug = linkedIssues[0]?.slug ?? null;

	// AI branch name generation (on submit only)
	const generateBranchNameMutation =
		electronTrpc.workspaces.generateBranchName.useMutation();
	const [isGeneratingBranchName, setIsGeneratingBranchName] = useState(false);

	// Track component mount state for cleanup
	const isMountedRef = useRef(true);
	useEffect(() => {
		return () => {
			isMountedRef.current = false;
		};
	}, []);

	const {
		branchData,
		isBranchesLoading,
		isBranchesError,
		worktreeBranches,
		effectiveBaseBranch,
	} = useWorkspaceBranchData(projectId, baseBranch);

	const previousProjectIdRef = useRef(projectId);

	useEffect(() => {
		if (previousProjectIdRef.current === projectId) {
			return;
		}
		previousProjectIdRef.current = projectId;
		updateDraft({ baseBranch: null });
	}, [projectId, updateDraft]);

	const handleCreate = useCallback(async () => {
		if (!projectId) {
			toast.error("Select a project first");
			return;
		}

		// Prevent re-entry while generation/creation is in flight
		if (
			isGeneratingBranchName ||
			generateBranchNameMutation.isPending ||
			createWorkspace.isPending ||
			createFromPr.isPending
		) {
			return;
		}

		// Set pending workspace immediately for suspense UI
		const displayName =
			workspaceNameEdited && workspaceName.trim()
				? workspaceName.trim()
				: trimmedPrompt || "New workspace";

		const willGenerateAIName =
			!branchNameEdited && !!trimmedPrompt && !linkedPR;

		setPendingWorkspace({
			projectId,
			name: displayName,
			isGeneratingBranchName: willGenerateAIName,
		});

		// Generate AI branch name if needed (before creating workspace)
		let aiBranchName: string | null = null;
		if (willGenerateAIName) {
			setIsGeneratingBranchName(true);
			let timeoutId: NodeJS.Timeout | null = null;
			try {
				// Add timeout to prevent hanging indefinitely
				const AI_GENERATION_TIMEOUT_MS = 30000; // 30 seconds
				const timeoutPromise = new Promise<never>((_, reject) => {
					timeoutId = setTimeout(
						() => reject(new Error("AI generation timeout")),
						AI_GENERATION_TIMEOUT_MS,
					);
				});

				const result = await Promise.race([
					generateBranchNameMutation.mutateAsync({
						prompt: trimmedPrompt,
						projectId,
					}),
					timeoutPromise,
				]);

				// Clear timeout on successful completion
				if (timeoutId) clearTimeout(timeoutId);
				aiBranchName = result.branchName;
			} catch (error) {
				// Clear timeout on error
				if (timeoutId) clearTimeout(timeoutId);

				// Distinguish error types for better user feedback
				const errorMessage =
					error instanceof Error ? error.message : String(error);
				if (errorMessage.includes("timeout")) {
					console.warn("[PromptGroup] AI generation timeout");
					toast.info("Using random branch name (AI generation timed out)");
				} else if (
					errorMessage.toLowerCase().includes("auth") ||
					errorMessage.includes("401") ||
					errorMessage.includes("403")
				) {
					console.error("[PromptGroup] AI auth error:", error);
					toast.error(
						"AI authentication failed. Please check your AI settings.",
					);
					setPendingWorkspace(null);
					return; // Don't continue with workspace creation on auth errors
				} else {
					console.warn("[PromptGroup] AI generation failed:", error);
					toast.info("Using random branch name (AI generation unavailable)");
				}
				// Continue with workspace creation - backend will use random name
			} finally {
				// Always clear global state to prevent stuck "Generating..." in sidebar
				setIsGeneratingBranchNameGlobal(false);
				// Only update local state if component is still mounted
				if (isMountedRef.current) {
					setIsGeneratingBranchName(false);
				}
			}
		}

		let convertedFiles:
			| { data: string; mediaType: string; filename?: string }[]
			| undefined;
		if (attachments.files.length > 0) {
			try {
				convertedFiles = await Promise.all(
					attachments.files.map(async (file) => ({
						data: await convertBlobUrlToDataUrl(file.url),
						mediaType: file.mediaType,
						filename: file.filename,
					})),
				);
			} catch (err) {
				setPendingWorkspace(null);
				toast.error(
					err instanceof Error ? err.message : "Failed to process attachments",
				);
				return;
			}
		}

		let launchRequest: AgentLaunchRequest | null = null;
		try {
			launchRequest = buildLaunchRequest(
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

		if (linkedPR) {
			void runAsyncAction(
				createFromPr.mutateAsyncWithSetup(
					{ projectId, prUrl: linkedPR.url },
					launchRequest ?? undefined,
				),
				{
					loading: `Creating workspace from PR #${linkedPR.prNumber}...`,
					success: "Workspace created from PR",
					error: (err) =>
						err instanceof Error
							? err.message
							: "Failed to create workspace from PR",
				},
			).finally(() => {
				setPendingWorkspace(null);
			});
			return;
		}

		void runAsyncAction(
			createWorkspace.mutateAsyncWithPendingSetup(
				{
					projectId,
					name:
						workspaceNameEdited && workspaceName.trim()
							? workspaceName.trim()
							: undefined,
					prompt: trimmedPrompt || undefined,
					branchName:
						(branchNameEdited && branchName.trim()
							? sanitizeBranchNameWithMaxLength(branchName.trim(), undefined, {
									preserveCase: true,
								})
							: aiBranchName) || undefined,
					baseBranch: baseBranch || undefined,
				},
				{
					agentLaunchRequest: launchRequest ?? undefined,
					resolveInitialCommands: (commands) =>
						runSetupScriptRef.current ? commands : null,
				},
			),
			{
				loading: isGeneratingBranchName
					? "Generating branch name..."
					: "Creating workspace...",
				success: "Workspace created",
				error: (err) =>
					err instanceof Error ? err.message : "Failed to create workspace",
			},
		).finally(() => {
			setPendingWorkspace(null);
		});
	}, [
		attachments.files,
		baseBranch,
		branchName,
		branchNameEdited,
		buildLaunchRequest,
		createFromPr,
		createWorkspace,
		firstIssueSlug,
		generateBranchNameMutation,
		isGeneratingBranchName,
		linkedPR,
		projectId,
		runAsyncAction,
		setPendingWorkspace,
		trimmedPrompt,
		workspaceName,
		workspaceNameEdited,
		setIsGeneratingBranchNameGlobal,
	]);

	const handlePromptSubmit = useCallback(() => {
		void handleCreate();
	}, [handleCreate]);

	const handleBaseBranchSelect = (selectedBaseBranch: string) => {
		updateDraft({ baseBranch: selectedBaseBranch });
	};

	const addLinkedIssue = (slug: string, title: string) => {
		if (linkedIssues.some((issue) => issue.slug === slug)) return;
		updateDraft({ linkedIssues: [...linkedIssues, { slug, title }] });
	};

	const removeLinkedIssue = (slug: string) => {
		updateDraft({
			linkedIssues: linkedIssues.filter((issue) => issue.slug !== slug),
		});
	};

	const setLinkedPR = (pr: LinkedPR) => {
		updateDraft({ linkedPR: pr });
	};

	const removeLinkedPR = () => {
		updateDraft({ linkedPR: null });
	};

	return (
		<div className="p-3 space-y-2">
			<div className="flex items-center">
				<Input
					className="border-none bg-transparent text-base font-medium px-0 h-auto focus-visible:ring-0 placeholder:text-muted-foreground/40 min-w-0 flex-1"
					placeholder="Workspace name (optional)"
					value={workspaceName}
					onChange={(e) =>
						updateDraft({
							workspaceName: e.target.value,
							workspaceNameEdited: true,
						})
					}
					onBlur={() => {
						if (!workspaceName.trim()) {
							updateDraft({ workspaceName: "", workspaceNameEdited: false });
						}
					}}
				/>
				<div className="shrink min-w-0 ml-auto max-w-[50%]">
					<Input
						className={cn(
							"border-none bg-transparent text-xs font-mono text-muted-foreground/60 px-0 h-auto focus-visible:ring-0 placeholder:text-muted-foreground/30 focus:text-muted-foreground text-right placeholder:text-right overflow-hidden text-ellipsis",
							isGeneratingBranchName &&
								!branchNameEdited &&
								"animate-pulse placeholder:animate-pulse",
						)}
						placeholder="branch name"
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
				</div>
			</div>

			<PromptInput
				onSubmit={handlePromptSubmit}
				multiple
				maxFiles={5}
				maxFileSize={10 * 1024 * 1024}
				className="[&>[data-slot=input-group]]:rounded-[13px] [&>[data-slot=input-group]]:border-[0.5px] [&>[data-slot=input-group]]:shadow-none [&>[data-slot=input-group]]:bg-foreground/[0.02]"
			>
				{(linkedPR ||
					linkedIssues.length > 0 ||
					attachments.files.length > 0) && (
					<div className="flex flex-wrap items-start gap-2 px-3 pt-3 self-stretch">
						<AnimatePresence initial={false}>
							{linkedPR && (
								<motion.div
									key="linked-pr"
									initial={{ opacity: 0, scale: 0.8 }}
									animate={{ opacity: 1, scale: 1 }}
									exit={{ opacity: 0, scale: 0.8 }}
									transition={{ duration: 0.15 }}
								>
									<LinkedPRPill
										prNumber={linkedPR.prNumber}
										title={linkedPR.title}
										state={linkedPR.state}
										onRemove={removeLinkedPR}
									/>
								</motion.div>
							)}
							{linkedIssues.map((issue) => (
								<motion.div
									key={issue.slug}
									initial={{ opacity: 0, scale: 0.8 }}
									animate={{ opacity: 1, scale: 1 }}
									exit={{ opacity: 0, scale: 0.8 }}
									transition={{ duration: 0.15 }}
								>
									<LinkedIssuePill
										slug={issue.slug}
										title={issue.title}
										onRemove={() => removeLinkedIssue(issue.slug)}
									/>
								</motion.div>
							))}
						</AnimatePresence>
						<PromptInputAttachments>
							{(file) => <PromptInputAttachment data={file} />}
						</PromptInputAttachments>
					</div>
				)}
				<PromptInputTextarea
					autoFocus
					placeholder="What do you want to do?"
					className="min-h-10"
					value={prompt}
					onChange={(e) => updateDraft({ prompt: e.target.value })}
					onKeyDown={(e) => {
						if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
							e.preventDefault();
							void handleCreate();
						}
					}}
				/>
				<PromptInputFooter>
					<PromptInputTools className="gap-1.5">
						<AgentSelect<WorkspaceCreateAgent>
							agents={enabledAgentPresets}
							value={selectedAgent}
							placeholder="No agent"
							onValueChange={setSelectedAgent}
							onBeforeConfigureAgents={closeModal}
							triggerClassName={`${PILL_BUTTON_CLASS} px-1.5 gap-1 text-foreground w-auto max-w-[160px]`}
							iconClassName="size-3 object-contain"
							allowNone
							noneLabel="No agent"
							noneValue="none"
						/>
					</PromptInputTools>
					<div className="flex items-center gap-2">
						<PlusMenu
							ref={plusMenuRef}
							onOpenIssueLink={() =>
								requestAnimationFrame(() => setIssueLinkOpen(true))
							}
							onOpenPRLink={() =>
								requestAnimationFrame(() => setPRLinkOpen(true))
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
						<PromptInputSubmit
							className="size-[22px] rounded-full border border-transparent bg-foreground/10 shadow-none p-[5px] hover:bg-foreground/20"
							disabled={createWorkspace.isPending || createFromPr.isPending}
							onClick={(e) => {
								e.preventDefault();
								void handleCreate();
							}}
						>
							{createWorkspace.isPending || createFromPr.isPending ? (
								<Loader2Icon className="size-3.5 animate-spin text-muted-foreground" />
							) : (
								<ArrowUpIcon className="size-3.5 text-muted-foreground" />
							)}
						</PromptInputSubmit>
					</div>
				</PromptInputFooter>
			</PromptInput>

			<div className="flex items-center justify-between gap-2">
				<div className="flex items-center gap-2 min-w-0 flex-1">
					<ProjectPickerPill
						selectedProject={selectedProject}
						recentProjects={recentProjects}
						onSelectProject={onSelectProject}
						onImportRepo={onImportRepo}
						onNewProject={onNewProject}
					/>
					<AnimatePresence mode="wait" initial={false}>
						{linkedPR ? (
							<motion.span
								key="linked-pr-label"
								initial={{ opacity: 0, x: -8, filter: "blur(4px)" }}
								animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
								exit={{ opacity: 0, x: 8, filter: "blur(4px)" }}
								transition={{ duration: 0.2, ease: "easeOut" }}
								className="flex items-center gap-1 text-xs text-muted-foreground"
							>
								<LuGitPullRequest className="size-3 shrink-0" />
								based off PR #{linkedPR.prNumber}
							</motion.span>
						) : (
							<motion.div
								key="branch-picker"
								className="min-w-0"
								initial={{ opacity: 0, x: -8, filter: "blur(4px)" }}
								animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
								exit={{ opacity: 0, x: 8, filter: "blur(4px)" }}
								transition={{ duration: 0.2, ease: "easeOut" }}
							>
								<BaseBranchPickerInline
									effectiveBaseBranch={effectiveBaseBranch}
									defaultBranch={branchData?.defaultBranch}
									isBranchesLoading={isBranchesLoading}
									isBranchesError={isBranchesError}
									branches={branchData?.branches ?? []}
									worktreeBranches={worktreeBranches}
									onSelectBaseBranch={handleBaseBranchSelect}
								/>
							</motion.div>
						)}
					</AnimatePresence>
				</div>
				<span className="text-[11px] text-muted-foreground/50">
					{modKey}+↵ to create
				</span>
			</div>
		</div>
	);
}
