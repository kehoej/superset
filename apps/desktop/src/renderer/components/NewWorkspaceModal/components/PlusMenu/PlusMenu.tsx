import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { PaperclipIcon, PlusIcon } from "lucide-react";
import { type ReactNode, forwardRef } from "react";
import { LuGitPullRequest } from "react-icons/lu";
import { SiLinear } from "react-icons/si";
import { usePromptInputAttachments } from "@superset/ui/ai-elements/prompt-input";

interface PlusMenuProps {
	onOpenIssueLink: () => void;
	onOpenPRLink: () => void;
	trigger: ReactNode;
}

export const PlusMenu = forwardRef<HTMLDivElement, PlusMenuProps>(
	function PlusMenu({ onOpenIssueLink, onOpenPRLink, trigger }, ref) {
		const attachments = usePromptInputAttachments();

		return (
			<div ref={ref}>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
					<DropdownMenuContent side="top" align="end" className="w-52">
						<DropdownMenuItem
							onSelect={() => attachments.openFileDialog()}
						>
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
	},
);
