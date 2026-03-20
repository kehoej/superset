import type { AgentLaunchRequest } from "@superset/shared/agent-launch";
import { useCallback, useMemo } from "react";
import { useAgentLaunchPreferences } from "renderer/hooks/useAgentLaunchPreferences";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { buildPromptAgentLaunchRequest } from "shared/utils/agent-launch-request";
import {
	type AgentDefinitionId,
	getEnabledAgentConfigs,
	indexResolvedAgentConfigs,
} from "shared/utils/agent-settings";

export type WorkspaceCreateAgent = AgentDefinitionId | "none";

const AGENT_STORAGE_KEY = "lastSelectedWorkspaceCreateAgent";

type ConvertedFile = {
	data: string;
	mediaType: string;
	filename?: string;
};

export function useWorkspaceAgentPreferences() {
	const agentPresetsQuery = electronTrpc.settings.getAgentPresets.useQuery();
	const agentPresets = agentPresetsQuery.data ?? [];
	const enabledAgentPresets = useMemo(
		() => getEnabledAgentConfigs(agentPresets),
		[agentPresets],
	);
	const agentConfigsById = useMemo(
		() => indexResolvedAgentConfigs(agentPresets),
		[agentPresets],
	);
	const selectableAgentIds = useMemo(
		() => enabledAgentPresets.map((preset) => preset.id),
		[enabledAgentPresets],
	);
	const { selectedAgent, setSelectedAgent } =
		useAgentLaunchPreferences<WorkspaceCreateAgent>({
			agentStorageKey: AGENT_STORAGE_KEY,
			defaultAgent: "claude",
			fallbackAgent: "none",
			validAgents: ["none", ...selectableAgentIds],
			agentsReady: agentPresetsQuery.isFetched,
		});

	const buildLaunchRequest = useCallback(
		(
			prompt: string,
			files?: ConvertedFile[],
			taskSlug?: string,
		): AgentLaunchRequest | null => {
			return buildPromptAgentLaunchRequest({
				workspaceId: "pending-workspace",
				source: "new-workspace",
				selectedAgent,
				prompt,
				initialFiles: files,
				taskSlug: taskSlug || undefined,
				configsById: agentConfigsById,
			});
		},
		[agentConfigsById, selectedAgent],
	);

	return {
		enabledAgentPresets,
		selectedAgent,
		setSelectedAgent,
		buildLaunchRequest,
		agentPresetsReady: agentPresetsQuery.isFetched,
	};
}

export async function convertBlobUrlToDataUrl(url: string): Promise<string> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`Failed to fetch attachment: ${response.statusText}`);
	}
	const blob = await response.blob();
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onloadend = () => resolve(reader.result as string);
		reader.onerror = () => reject(new Error("Failed to read attachment data"));
		reader.onabort = () => reject(new Error("Attachment read was aborted"));
		reader.readAsDataURL(blob);
	});
}
