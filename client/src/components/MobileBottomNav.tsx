import { MessageCircle, Phone, Search, Settings, Users } from "lucide-react";

export type AppSection = "chats" | "calls" | "contacts" | "groups" | "settings";

export function MobileBottomNav({
  section,
  onSelect,
}: {
  section: AppSection;
  onSelect: (section: AppSection) => void;
}) {
  const items: Array<{ key: AppSection; label: string; Icon: typeof MessageCircle }> = [
    { key: "chats", label: "Chats", Icon: MessageCircle },
    { key: "calls", label: "Calls", Icon: Phone },
    { key: "contacts", label: "People", Icon: Search },
    { key: "groups", label: "Groups", Icon: Users },
    { key: "settings", label: "Settings", Icon: Settings },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="bottom-nav md:hidden grid grid-cols-5 border-t border-ink-black/10 dark:border-white/10 glass-sidebar px-space-1 sm:px-space-2 py-space-1 shrink-0"
    >
      {items.map(({ key, label, Icon }) => {
        const active = section === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            aria-current={active ? "page" : undefined}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-input text-caption-sm transition-colors duration-snappy ${
              active
                ? "text-light-primary dark:text-dark-primary font-semibold"
                : "text-light-text-tertiary dark:text-dark-text-tertiary"
            }`}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
