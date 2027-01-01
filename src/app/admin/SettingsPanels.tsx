'use client';

export function SettingsPanels({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div
      role='group'
      aria-label={label}
      className='flex flex-wrap gap-1 rounded-xl border border-apex-line p-1'
    >
      {Object.entries(options).map(([key, title]) => (
        <button
          key={key}
          type='button'
          aria-pressed={value === key}
          data-admin-tab-trigger={key}
          onClick={() => onChange(key)}
          className={`min-h-11 flex-auto rounded-lg px-3 text-sm font-medium transition-colors ${
            value === key
              ? 'bg-apex-selected text-apex-text'
              : 'text-apex-muted hover:bg-apex-soft hover:text-apex-text'
          }`}
        >
          {title}
        </button>
      ))}
    </div>
  );
}
