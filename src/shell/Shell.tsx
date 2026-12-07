import type { ReactNode } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBuilding, faUser } from '@fortawesome/free-solid-svg-icons'

// The page is embedded in an iframe inside Guardian CMS, which supplies its own side menu,
// so the shell is only the content pane and the status bar.

function StatusBar() {
  return (
    <footer className="flex h-[41px] shrink-0 items-center justify-between bg-status px-4 text-[14px] text-white">
      <span className="flex items-center gap-2">
        <FontAwesomeIcon icon={faUser} className="h-[14px] w-[14px] text-[#9a9a9a]" />
        Radical Admin - (Super User) - System Admin (Operator)
      </span>
      <span className="flex items-center gap-2">
        <FontAwesomeIcon icon={faBuilding} className="h-[14px] w-[14px] text-[#9a9a9a]" />
        <span>Guardian CMS – RBW Systems</span>
        <span className="text-[11px] text-[#b5b5b5]">Version 6.4.1.555 #v6.4.1.552</span>
      </span>
    </footer>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-w-0 flex-col bg-white">
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto bg-page">{children}</main>
      <StatusBar />
    </div>
  )
}
