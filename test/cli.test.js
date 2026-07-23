import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'cli.mjs')

const APP_FIXTURE = `import { useState } from "react"
import Header from "@/components/header"
import { Toaster } from "@/components/ui/sonner"

export default function App() {
    const [count, setCount] = useState(0)
    return (
        <div className="min-h-screen">
            <Header />
            <main>{count}</main>
            <Toaster />
        </div>
    )
}
`

function makeProject() {
  const dir = mkdtempSync(join(tmpdir(), 'svv-cli-'))
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'App.tsx'), APP_FIXTURE)
  return dir
}

function runCli(cwd, ...args) {
  return execFileSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf-8' })
}

test('init inserts import and <SiteVigil /> with the given site id', () => {
  const dir = makeProject()
  const out = runCli(dir, 'init', '--site-id=test-site')

  assert.match(out, /Done! Added <SiteVigil \/>/)

  const app = readFileSync(join(dir, 'src', 'App.tsx'), 'utf-8')
  assert.match(app, /import { SiteVigil } from "site-vigil-visitors\/react"/)
  assert.match(app, /<SiteVigil siteId="test-site" endpoint="https:\/\/t\.site-vigil\.com" \/>/)
})

test('init matches the file quote style', () => {
  const dir = makeProject()
  writeFileSync(
    join(dir, 'src', 'App.tsx'),
    APP_FIXTURE.replaceAll('"', "'").replace("'min-h-screen'", '"min-h-screen"')
  )
  runCli(dir, 'init', '--site-id=quoted')

  const app = readFileSync(join(dir, 'src', 'App.tsx'), 'utf-8')
  assert.match(app, /import { SiteVigil } from 'site-vigil-visitors\/react'/)
})

test('init is idempotent', () => {
  const dir = makeProject()
  runCli(dir, 'init', '--site-id=test-site')
  const once = readFileSync(join(dir, 'src', 'App.tsx'), 'utf-8')

  const out = runCli(dir, 'init', '--site-id=test-site')
  assert.match(out, /already present/)

  const twice = readFileSync(join(dir, 'src', 'App.tsx'), 'utf-8')
  assert.equal(once, twice)
})

test('init finds a nested root file (e.g. TanStack Start __root.tsx) via recursive scan', () => {
  const dir = mkdtempSync(join(tmpdir(), 'svv-cli-'))
  mkdirSync(join(dir, 'src', 'routes'), { recursive: true })
  const rootFixture = `import { Outlet } from "@tanstack/react-router"

function RootComponent() {
  return (
    <div className="app-shell">
      <Outlet />
    </div>
  )
}
`
  writeFileSync(join(dir, 'src', 'routes', '__root.tsx'), rootFixture)
  // A file-based router's routes/index.tsx is a page, not the app root — it
  // must not shadow __root.tsx during the recursive scan.
  writeFileSync(
    join(dir, 'src', 'routes', 'index.tsx'),
    `export default function HomePage() {
  return <div className="home">Welcome</div>
}
`
  )

  const out = runCli(dir, 'init', '--site-id=nested-site')
  assert.match(out, /Done! Added <SiteVigil \/>/)

  const file = readFileSync(join(dir, 'src', 'routes', '__root.tsx'), 'utf-8')
  assert.match(file, /import { SiteVigil } from "site-vigil-visitors\/react"/)
  assert.match(file, /<SiteVigil siteId="nested-site" endpoint="https:\/\/t\.site-vigil\.com" \/>/)

  const page = readFileSync(join(dir, 'src', 'routes', 'index.tsx'), 'utf-8')
  assert.doesNotMatch(page, /SiteVigil/)
})

test('init uses --entry to target a path outside the auto-detected candidates', () => {
  const dir = mkdtempSync(join(tmpdir(), 'svv-cli-'))
  mkdirSync(join(dir, 'app'), { recursive: true })
  const entryFixture = `import { Outlet } from "some-router"

export default function EntryClient() {
  return (
    <div className="root">
      <Outlet />
    </div>
  )
}
`
  writeFileSync(join(dir, 'app', 'entry-client.tsx'), entryFixture)

  const out = runCli(dir, 'init', '--site-id=custom-entry', '--entry=app/entry-client.tsx')
  assert.match(out, /Done! Added <SiteVigil \/>/)

  const file = readFileSync(join(dir, 'app', 'entry-client.tsx'), 'utf-8')
  assert.match(file, /<SiteVigil siteId="custom-entry" endpoint="https:\/\/t\.site-vigil\.com" \/>/)
})

test('remove strips everything init added, restoring the original file', () => {
  const dir = makeProject()
  runCli(dir, 'init', '--site-id=test-site')
  const out = runCli(dir, 'remove')

  assert.match(out, /Removed tracking code from:/)
  assert.match(out, /npm uninstall site-vigil-visitors/)

  const app = readFileSync(join(dir, 'src', 'App.tsx'), 'utf-8')
  assert.equal(app, APP_FIXTURE)
})

test('remove handles multi-line <SiteVigil> and single-quote imports in any src file', () => {
  const dir = makeProject()
  mkdirSync(join(dir, 'src', 'components'), { recursive: true })
  writeFileSync(
    join(dir, 'src', 'components', 'tracking-client.tsx'),
    `import { SiteVigil } from 'site-vigil-visitors/react'

export default function TrackingClient() {
  return (
    <SiteVigil
      siteId="next-app"
      endpoint="https://t.site-vigil.com"
    />
  )
}
`
  )

  runCli(dir, 'remove')

  const file = readFileSync(join(dir, 'src', 'components', 'tracking-client.tsx'), 'utf-8')
  assert.ok(!file.includes('site-vigil'), 'import should be stripped')
  assert.ok(!file.includes('<SiteVigil'), 'JSX should be stripped')
})

test('remove also strips the legacy <Tracking> component from pre-0.3.0 installs', () => {
  const dir = makeProject()
  writeFileSync(
    join(dir, 'src', 'App.tsx'),
    APP_FIXTURE.replace(
      'import { Toaster } from "@/components/ui/sonner"',
      'import { Toaster } from "@/components/ui/sonner"\nimport { Tracking } from "site-vigil-visitors/react"'
    ).replace(
      '            <Toaster />',
      '            <Toaster />\n            <Tracking siteId="legacy-site" endpoint="https://t.site-vigil.com" />'
    )
  )

  runCli(dir, 'remove')

  const app = readFileSync(join(dir, 'src', 'App.tsx'), 'utf-8')
  assert.equal(app, APP_FIXTURE)
})

test('remove warns about files needing manual review', () => {
  const dir = makeProject()
  writeFileSync(
    join(dir, 'src', 'analytics.ts'),
    `import { createTracker } from 'site-vigil-visitors'

const tracker = createTracker({ siteId: 'x', endpoint: 'https://t.site-vigil.com' })
tracker.start()
`
  )

  const out = runCli(dir, 'remove')
  assert.match(out, /need manual review/)
  assert.match(out, /analytics\.ts/)
})

test('remove reports cleanly when there is nothing to do', () => {
  const dir = makeProject()
  const out = runCli(dir, 'remove')
  assert.match(out, /No tracking code found/)
})

test('unknown command exits with usage', () => {
  const dir = makeProject()
  try {
    runCli(dir, 'bogus')
    assert.fail('expected non-zero exit')
  } catch (err) {
    assert.equal(err.status, 1)
    assert.match(String(err.stderr), /Unknown command/)
  }
})
