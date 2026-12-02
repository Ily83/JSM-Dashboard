import { ConfigEditor } from './ConfigEditor';

/**
 * Desktop app only: the configuration file's settings on a page of their own,
 * so the connection can be corrected while signed out.
 */
export function SetupPage() {
  return (
    <div className="h-dvh overflow-y-auto">
      <main className="mx-auto grid max-w-2xl gap-3 p-4">
        <h1 className="px-1 pt-2 text-title font-semibold tracking-tight">Jira Operations – Alert Center</h1>
        <section aria-labelledby="setup-title" className="card">
          <h2 id="setup-title" className="px-4 pt-3.5 text-section font-semibold">Configuration file</h2>
          <div className="p-4 pt-3">
            <ConfigEditor standalone />
          </div>
        </section>
      </main>
    </div>
  );
}
