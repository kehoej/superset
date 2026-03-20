import type { AgentLaunchRequest } from "@superset/shared/agent-launch";
import { toast } from "@superset/ui/sonner";
import { useCallback } from "react";
import type { useProviderAttachments } from "@superset/ui/ai-elements/prompt-input";
import { useSetPendingWorkspace } from "renderer/stores/new-workspace-modal";
import { convertBlobUrlToDataUrl } from "../useWorkspaceCreate";
import { useNewWorkspaceModalDraft } from "../../NewWorkspaceModalDraftContext";
import type { useWorkspaceAgentPreferences } from "../useWorkspaceCreate";

type Attachments = ReturnType<typeof useProviderAttachments>;
type BuildLaunchRequest = ReturnType<
	typeof useWorkspaceAgentPreferences
>["buildLaunchRequest"];

interface ConvertedFiles {
	data: string;
	mediaType: string;
	filename?: string;
}

export async function convertAttachments(
	files: Attachments["files"],
): Promise<ConvertedFiles[] | undefined> {
	if (files.length === 0) return undefined;
	return Promise.all(
		files.map(async (file) => ({
			data: await convertBlobUrlToDataUrl(file.url),
			mediaType: file.mediaType,
			filename: file.filename,
		})),
	);
}

export function prepareLaunchRequest(
	buildLaunchRequest: BuildLaunchRequest,
	trimmedPrompt: string,
	convertedFiles: ConvertedFiles[] | undefined,
	firstIssueSlug: string | undefined,
): AgentLaunchRequest | null {
	return buildLaunchRequest(trimmedPrompt, convertedFiles, firstIssueSlug);
}

interface SubmitWorkspaceFromPRParams {
	projectId: string;
	linkedPR: { prNumber: number; url: string };
	workspaceName?: string;
	worktreePath?: string;
	launchRequest: AgentLaunchRequest | null;
}

interface SubmitWorkspaceCreateParams {
	projectId: string;
	workspaceName?: string;
	prompt?: string;
	branchName?: string;
	baseBranch?: string;
	useExistingBranch?: boolean;
	worktreePath?: string;
	launchRequest: AgentLaunchRequest | null;
	resolveInitialCommands: (serverCommands: string[] | null) => string[] | null;
	loadingMessage?: string;
}

export function useWorkspaceSubmit() {
	const { createWorkspace, createFromPr, runAsyncAction } =
		useNewWorkspaceModalDraft();
	const setPendingWorkspace = useSetPendingWorkspace();

	const submitFromPR = useCallback(
		(params: SubmitWorkspaceFromPRParams) => {
			void runAsyncAction(
				createFromPr.mutateAsyncWithSetup(
					{
						projectId: params.projectId,
						prUrl: params.linkedPR.url,
						name: params.workspaceName,
						worktreePath: params.worktreePath,
					},
					params.launchRequest ?? undefined,
				),
				{
					loading: `Creating workspace from PR #${params.linkedPR.prNumber}...`,
					success: "Workspace created from PR",
					error: (err) =>
						err instanceof Error
							? err.message
							: "Failed to create workspace from PR",
				},
			).finally(() => {
				setPendingWorkspace(null);
			});
		},
		[createFromPr, runAsyncAction, setPendingWorkspace],
	);

	const submitCreate = useCallback(
		(params: SubmitWorkspaceCreateParams) => {
			void runAsyncAction(
				createWorkspace.mutateAsyncWithPendingSetup(
					{
						projectId: params.projectId,
						name: params.workspaceName,
						prompt: params.prompt,
						branchName: params.branchName,
						baseBranch: params.baseBranch,
						useExistingBranch: params.useExistingBranch,
						worktreePath: params.worktreePath,
					},
					{
						agentLaunchRequest: params.launchRequest ?? undefined,
						resolveInitialCommands: params.resolveInitialCommands,
					},
				),
				{
					loading: params.loadingMessage ?? "Creating workspace...",
					success: "Workspace created",
					error: (err) =>
						err instanceof Error
							? err.message
							: "Failed to create workspace",
				},
			).finally(() => {
				setPendingWorkspace(null);
			});
		},
		[createWorkspace, runAsyncAction, setPendingWorkspace],
	);

	return {
		submitFromPR,
		submitCreate,
		isPending: createWorkspace.isPending || createFromPr.isPending,
		setPendingWorkspace,
	};
}
