import { ChevronLeft, MessageCircle, Search, Users } from "lucide-react";

export function WelcomePane({
  onSearch,
  onOpenSidebar,
  onCreateGroup,
}: {
  onSearch: () => void;
  onOpenSidebar: () => void;
  onCreateGroup: () => void;
}) {
  return (
    <section
      aria-label="Welcome"
      className="glass-conversation flex-1 flex flex-col items-center justify-center p-space-6 text-center relative"
    >
      <button
        type="button"
        aria-label="Open chats"
        onClick={onOpenSidebar}
        className="md:hidden absolute top-space-4 left-space-4 w-10 h-10 rounded-pill inline-flex items-center justify-center glass-card text-light-on-surface dark:text-dark-on-surface"
      >
        <ChevronLeft className="w-5 h-5" aria-hidden="true" />
      </button>

      <div className="glass-card rounded-window p-space-6 sm:p-space-8 max-w-[420px] flex flex-col items-center gap-space-4">
        <div className="w-16 h-16 rounded-bubble bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary flex items-center justify-center">
          <MessageCircle className="w-7 h-7" aria-hidden="true" />
        </div>
        <div>
          <p className="font-mono text-caption-sm uppercase tracking-widest text-light-text-tertiary dark:text-dark-text-tertiary">
            Your private space
          </p>
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface mt-space-1">
            Start a conversation
          </h2>
          <p className="text-secondary-md text-light-text-secondary dark:text-dark-text-secondary mt-space-2">
            Search for someone in your network or start a new group chat.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-space-2 pt-space-1">
          <button
            type="button"
            onClick={onSearch}
            className="min-h-[44px] px-space-4 py-space-2 rounded-input bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold text-secondary-md inline-flex items-center gap-space-2 transition-transform duration-snappy active:scale-[0.97]"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>Find someone</span>
          </button>
          <button
            type="button"
            onClick={onCreateGroup}
            className="min-h-[44px] px-space-4 py-space-2 rounded-input glass-card text-light-on-surface dark:text-dark-on-surface font-medium text-secondary-md inline-flex items-center gap-space-2 hover:bg-black/5 dark:hover:bg-white/10 transition-transform duration-snappy active:scale-[0.97]"
          >
            <Users className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <span>Create group</span>
          </button>
        </div>
      </div>
    </section>
  );
}
