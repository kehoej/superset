import {
	PromptInputAttachment,
	PromptInputAttachments,
} from "@superset/ui/ai-elements/prompt-input";
import { AnimatePresence, motion } from "framer-motion";
import { LinkedIssuePill } from "renderer/components/Chat/ChatInterface/components/ChatInputFooter/components/LinkedIssuePill";
import type { LinkedIssue, LinkedPR } from "../../NewWorkspaceModalDraftContext";
import { LinkedPRPill } from "../PromptGroup/components/LinkedPRPill";

interface LinkedResourcePillsProps {
	linkedPR: LinkedPR | null;
	linkedIssues: LinkedIssue[];
	hasAttachments: boolean;
	onRemovePR: () => void;
	onRemoveIssue: (slug: string) => void;
	className?: string;
}

const pillAnimation = {
	initial: { opacity: 0, scale: 0.8 },
	animate: { opacity: 1, scale: 1 },
	exit: { opacity: 0, scale: 0.8 },
	transition: { duration: 0.15 },
} as const;

export function LinkedResourcePills({
	linkedPR,
	linkedIssues,
	hasAttachments,
	onRemovePR,
	onRemoveIssue,
	className = "flex flex-wrap items-start gap-2 px-3 pt-2 self-stretch",
}: LinkedResourcePillsProps) {
	if (!linkedPR && linkedIssues.length === 0 && !hasAttachments) {
		return null;
	}

	return (
		<div className={className}>
			<AnimatePresence initial={false}>
				{linkedPR && (
					<motion.div key="linked-pr" {...pillAnimation}>
						<LinkedPRPill
							prNumber={linkedPR.prNumber}
							title={linkedPR.title}
							state={linkedPR.state}
							onRemove={onRemovePR}
						/>
					</motion.div>
				)}
				{linkedIssues.map((issue) => (
					<motion.div key={issue.slug} {...pillAnimation}>
						<LinkedIssuePill
							slug={issue.slug}
							title={issue.title}
							onRemove={() => onRemoveIssue(issue.slug)}
						/>
					</motion.div>
				))}
			</AnimatePresence>
			<PromptInputAttachments>
				{(file) => <PromptInputAttachment data={file} />}
			</PromptInputAttachments>
		</div>
	);
}
