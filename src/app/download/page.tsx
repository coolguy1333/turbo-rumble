import { promises as fs } from "fs";
import path from "path";
import SiteHeader from "@/components/SiteHeader";
import PageHeader from "@/components/PageHeader";
import { Icon } from "@/components/Icons";

export const dynamic = "force-dynamic";

async function size(name: string) {
  try {
    const st = await fs.stat(path.join(process.cwd(), "public", "downloads", name));
    return st.size > 1024 * 1024 ? `${(st.size / 1024 / 1024).toFixed(1)} MB` : `${Math.round(st.size / 1024)} KB`;
  } catch {
    return null;
  }
}

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-[4px] border border-ink-700 bg-ink-950 p-3.5 text-[0.82rem] leading-relaxed text-bone">
      <code>{children}</code>
    </pre>
  );
}

export const metadata = { title: "Get the code — Turbo Rumble" };

export default async function DownloadPage() {
  const [standalone, full] = await Promise.all([size("turbo-rumble-standalone.zip"), size("turbo-rumble-full-project.zip")]);
  return (
    <div>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <PageHeader eyebrow="Export" title="Get the code">
          Two packages: a drop-in folder for any static host such as GitHub Pages, and the complete project with multiplayer.
        </PageHeader>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <section className="panel flex min-w-0 flex-col p-6">
            <p className="label text-flag">Recommended for GitHub Pages</p>
            <h2 className="display mt-1.5 text-4xl">Standalone game</h2>
            <p className="mt-3 text-[0.95rem] text-mute">
              Single player with all three tracks, four cars and bots. It is plain HTML, CSS and JavaScript — no server, no
              database, no build step. Lap records are stored in the browser. Works offline once loaded.
            </p>
            {standalone ? (
              <a href="/downloads/turbo-rumble-standalone.zip" download className="btn btn-primary mt-5 w-full whitespace-normal px-4 py-3 text-center leading-tight sm:w-auto sm:self-start sm:px-7">
                <Icon name="download" className="h-4 w-4" />
                Download standalone · {standalone}
              </a>
            ) : (
              <p className="mt-5 text-sm text-dim">The package has not been generated yet.</p>
            )}
            <a href="/turbo-rumble/index.html" className="mt-3 inline-block text-sm font-semibold text-flag hover:underline">
              Try the standalone build here →
            </a>
            <h3 className="label mt-7">Put it on GitHub Pages</h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-mute">
              <li>Unzip and copy the <code className="text-bone">turbo-rumble</code> folder into your website repository.</li>
              <li>Commit and push. In the repo go to Settings → Pages and publish the branch.</li>
              <li>Open <code className="break-all text-bone">https://YOUR-NAME.github.io/YOUR-REPO/turbo-rumble/</code>.</li>
            </ol>
            <h3 className="label mt-6">Or embed it in an existing page</h3>
            <div className="mt-2">
              <Code>{`<iframe src="turbo-rumble/index.html"
  title="Turbo Rumble"
  style="width:100%;height:80vh;border:0"
  allow="fullscreen; gamepad"></iframe>`}</Code>
            </div>
          </section>

          <section className="panel flex min-w-0 flex-col p-6">
            <p className="label">Everything</p>
            <h2 className="display mt-1.5 text-4xl">Full project</h2>
            <p className="mt-3 text-[0.95rem] text-mute">
              The Next.js source for this entire site: menus, online rooms, the leaderboard API and PostgreSQL schema. This one
              needs a Node host and a database (Vercel, Railway, Render, Fly.io, a VPS…).
            </p>
            {full ? (
              <a href="/downloads/turbo-rumble-full-project.zip" download className="btn btn-ghost mt-5 w-full whitespace-normal px-4 py-3 text-center leading-tight sm:w-auto sm:self-start sm:px-7">
                <Icon name="download" className="h-4 w-4" />
                Download full project · {full}
              </a>
            ) : (
              <p className="mt-5 text-sm text-dim">The package has not been generated yet.</p>
            )}
            <h3 className="label mt-7">Run it</h3>
            <div className="mt-2">
              <Code>{`npm install
cp .env.example .env
# edit .env: set DATABASE_URL to your PostgreSQL
# and put the same URL in drizzle.config.json
npx drizzle-kit push
npm run dev
# open http://localhost:3000`}</Code>
            </div>
            <h3 className="label mt-6">Where things live</h3>
            <ul className="mt-2 space-y-1 text-sm text-mute">
              <li><code className="break-words">src/lib/game/</code> — physics, AI, tracks, cars, renderer (no framework code)</li>
              <li><code className="text-bone">src/app/api/</code> — rooms, live sync and leaderboard routes</li>
              <li><code className="text-bone">standalone/</code> — the static build: <code className="text-bone">node standalone/build.mjs</code></li>
            </ul>
          </section>
        </div>

        <section className="panel mt-5 p-6">
          <h2 className="display text-3xl">Chromebook notes</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-mute">
            The game targets a 1366×768 screen. Track artwork is pre-rendered once and the canvas resolution adapts
            automatically if frames drop. If it still stutters on an older device open the in-game menu and set Graphics to
            Low. Press F for fullscreen. Nothing needs to be installed.
          </p>
        </section>
      </main>
    </div>
  );
}
