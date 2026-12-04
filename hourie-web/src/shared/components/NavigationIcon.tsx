type NavigationIconProps = {
  name: 'dashboard' | 'generators' | 'sites' | 'people' | 'settings' | 'insurance' | 'bonds' | 'documents' | 'subcontracts' | 'transfers' | 'maintenance' | 'breakdowns'
}

export function NavigationIcon({ name }: NavigationIconProps) {
  if (name === 'dashboard') return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="4" rx="1" /><rect x="14" y="11" width="7" height="10" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /></svg>
  if (name === 'insurance') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 20 6v5c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10V6l8-3Z" /><path d="M8.5 12 11 14.5l4.5-5" /></svg>
  if (name === 'bonds') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h10l4 4v14H5Z" /><path d="M15 3v5h4M8 12h8M8 16h5" /><path d="m9 7 1.5 1.5L13 6" /></svg>
  if (name === 'subcontracts') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l1 2h3v15H5V6h3Z" /><path d="M9 4v3h6V4M8.5 12l2 2 4-4M8 17h8" /></svg>
  if (name === 'transfers') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13M14 4l4 4-4 4M20 16H7M10 12l-4 4 4 4" /></svg>
  if (name === 'maintenance') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 0 0 5.2-5.2L15 12l-3-3Z" /></svg>
  if (name === 'breakdowns') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 22 20H2L12 3ZM12 10v4M12 17v.5" /></svg>
  if (name === 'documents') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h10l4 4v14H5Z" /><path d="M15 3v5h4M8 12h8M8 16h8" /></svg>
  if (name === 'generators') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M7 9h4M7 13h3M15 10v4M18 10v4M8 19v2M16 19v2" />
      </svg>
    )
  }

  if (name === 'sites') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 21h18M5 21V8l7-4v17M12 10h7v11M8 9h1M8 13h1M8 17h1M15 13h1M15 17h1" />
      </svg>
    )
  }

  if (name === 'settings') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19 13.5v-3l-2-.7a7 7 0 0 0-.7-1.7l.9-1.9-2.1-2.1-1.9.9a7 7 0 0 0-1.7-.7L10.5 2h-3l-.7 2a7 7 0 0 0-1.7.7l-1.9-.9-2.1 2.1.9 1.9a7 7 0 0 0-.7 1.7L0 10.5v3l2 .7a7 7 0 0 0 .7 1.7l-.9 1.9 2.1 2.1 1.9-.9a7 7 0 0 0 1.7.7l.7 2h3l.7-2a7 7 0 0 0 1.7-.7l1.9.9 2.1-2.1-.9-1.9a7 7 0 0 0 .7-1.7Z" /></svg>

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 20v-2.5A4.5 4.5 0 0 1 8 13h2a4.5 4.5 0 0 1 4.5 4.5V20M15 5.5a3 3 0 0 1 0 5.5M16.5 13.5a4 4 0 0 1 4 4V20" />
    </svg>
  )
}
