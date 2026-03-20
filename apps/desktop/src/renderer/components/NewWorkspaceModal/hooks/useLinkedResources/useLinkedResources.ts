import { useCallback } from "react";
import type {
	LinkedIssue,
	LinkedPR,
	NewWorkspaceModalDraft,
} from "../../NewWorkspaceModalDraftContext";

export function useLinkedResources(
	linkedIssues: LinkedIssue[],
	linkedPR: LinkedPR | null,
	updateDraft: (patch: Partial<NewWorkspaceModalDraft>) => void,
) {
	const addLinkedIssue = useCallback(
		(slug: string, title: string) => {
			if (linkedIssues.some((issue) => issue.slug === slug)) return;
			updateDraft({ linkedIssues: [...linkedIssues, { slug, title }] });
		},
		[linkedIssues, updateDraft],
	);

	const removeLinkedIssue = useCallback(
		(slug: string) => {
			updateDraft({
				linkedIssues: linkedIssues.filter((issue) => issue.slug !== slug),
			});
		},
		[linkedIssues, updateDraft],
	);

	const setLinkedPR = useCallback(
		(pr: LinkedPR) => {
			updateDraft({ linkedPR: pr });
		},
		[updateDraft],
	);

	const removeLinkedPR = useCallback(() => {
		updateDraft({ linkedPR: null });
	}, [updateDraft]);

	return { addLinkedIssue, removeLinkedIssue, setLinkedPR, removeLinkedPR };
}
