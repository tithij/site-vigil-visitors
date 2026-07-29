#!/usr/bin/env node
import { createInterface } from 'node:readline'
import { readFile, writeFile, access, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'

const ENDPOINT = 'https://t.site-vigil.com'
const PACKAGE = 'site-vigil-visitors'

// Ordered by priority: earlier entries win when multiple candidates are found.
// Checked directly under src/ only (fast path) — includes the legacy CRA
// "src/index.tsx" convention, which is too generic to search for recursively
// (file-based routers commonly have an unrelated routes/index.tsx page).
const TOP_LEVEL_BASENAMES = [
  'App.tsx',
  'App.jsx',
  'main.tsx',
  'main.jsx',
  'index.tsx',
  'index.jsx',
]

// Searched anywhere under src/ when nothing matches at the top level. These
// names are distinctive enough (unlike bare "index.tsx") to trust wherever
// they're found.
const RECURSIVE_BASENAMES = [
  'App.tsx',
  'App.jsx',
  'main.tsx',
  'main.jsx',
  '__root.tsx',
  '__root.jsx',
  'root.tsx',
  'root.jsx',
  '_app.tsx',
  '_app.jsx',
  'layout.tsx',
  'layout.jsx',
]

const SOURCE_EXTENSIONS = ['.tsx', '.jsx', '.ts', '.js']
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.next', '.output'])

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

async function walk(dir, visit) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      await walk(full, visit)
    } else {
      visit(entry, full)
    }
  }
}

async function findRootFileRecursive(cwd) {
  const matches = []
  await walk(join(cwd, 'src'), (entry, full) => {
    const priority = RECURSIVE_BASENAMES.indexOf(entry.name)
    if (priority === -1) return
    const depth = relative(cwd, full).split(/[\\/]/).length
    matches.push({ path: full, rel: relative(cwd, full), priority, depth })
  })
  if (!matches.length) return null
  matches.sort((a, b) => a.priority - b.priority || a.depth - b.depth || a.rel.localeCompare(b.rel))
  return { path: matches[0].path, rel: matches[0].rel }
}

async function promptText(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise(resolve => {
    rl.question(question, answer => {
      rl.close()
      resolve(answer.trim())
    })
  })
}

async function findAppFile(cwd) {
  // Fast path: check top-level src/ directly first (cheap, covers the common case).
  for (const basename of TOP_LEVEL_BASENAMES) {
    const candidate = join('src', basename)
    try {
      await access(join(cwd, candidate))
      return { path: join(cwd, candidate), rel: candidate }
    } catch {}
  }

  const recursive = await findRootFileRecursive(cwd)
  if (recursive) return recursive

  const entryArg = process.argv.find(a => a.startsWith('--entry='))
  const entry = entryArg
    ? entryArg.slice('--entry='.length).trim()
    : await promptText(
        "Could not auto-detect your app's root file. Enter its path relative to your project root (or press Enter to skip): "
      )

  if (entry) {
    try {
      await access(join(cwd, entry))
      return { path: join(cwd, entry), rel: entry }
    } catch {
      console.log(`Warning: ${entry} does not exist. Falling back to manual instructions.\n`)
    }
  }

  return null
}

async function collectSourceFiles(dir, results = []) {
  await walk(dir, (entry, full) => {
    if (SOURCE_EXTENSIONS.some(ext => entry.name.endsWith(ext))) results.push(full)
  })
  return results
}

// ---------------------------------------------------------------------------
// init
// ---------------------------------------------------------------------------

async function promptSiteId() {
  const arg = process.argv.find(a => a.startsWith('--site-id='))
  if (arg) return arg.slice('--site-id='.length).trim()

  return promptText('Enter your site ID (e.g. my-website): ')
}

function detectQuote(content) {
  const double = (content.match(/from "/g) || []).length
  const single = (content.match(/from '/g) || []).length
  return double > single ? '"' : "'"
}

function patchImports(content) {
  if (new RegExp(`from ["']${PACKAGE}/react["']`).test(content)) return content
  const matches = [...content.matchAll(/^import .+$/gm)]
  if (!matches.length) return content
  const q = detectQuote(content)
  const last = matches.at(-1)
  const pos = last.index + last[0].length
  return (
    content.slice(0, pos) +
    `\nimport { SiteVigil } from ${q}${PACKAGE}/react${q}` +
    content.slice(pos)
  )
}

function hasComponent(content) {
  // <Tracking> is the pre-0.3.0 component name
  return /<(?:SiteVigil|Tracking)[\s/>]/.test(content)
}

function patchJsx(content, siteId) {
  if (hasComponent(content)) return content

  // Insert <Tracking /> as the last child of the file's final JSX closing tag —
  // in a typical app entry file that is the root element of the main return.
  const closers = [...content.matchAll(/^([ \t]*)<\/(?:[A-Za-z][\w.]*)?>[ \t]*\r?$/gm)]
  if (!closers.length) return null

  const last = closers.at(-1)
  const closeIndent = last[1]

  // Indent like the preceding sibling line when it sits deeper than the
  // closing tag, otherwise one level further in than the closing tag.
  const prevLine = content.slice(0, last.index).split('\n').filter(l => l.trim()).at(-1) ?? ''
  const prevIndent = prevLine.match(/^[ \t]*/)[0]
  const indent = prevIndent.length > closeIndent.length ? prevIndent : closeIndent + '    '

  const trackingLine = `${indent}<SiteVigil siteId="${siteId}" endpoint="${ENDPOINT}" />\n`
  return content.slice(0, last.index) + trackingLine + content.slice(last.index)
}

function printManual(siteId) {
  console.log(`Add this import to your app entry file:

  import { SiteVigil } from '${PACKAGE}/react'

Then add the component inside your JSX tree:

  <SiteVigil
    siteId="${siteId}"
    endpoint="${ENDPOINT}"
  />
`)
}

async function init() {
  console.log(`${PACKAGE} init\n`)

  const siteId = await promptSiteId()
  if (!siteId) {
    console.error('Error: site ID is required.')
    process.exit(1)
  }

  // siteId gets written verbatim into a JSX attribute below (`siteId="..."`).
  // Reject anything that could break out of that attribute (quotes, angle
  // brackets, newlines, etc.) instead of writing malformed/injected code
  // into the user's source file.
  if (!/^[A-Za-z0-9_.:-]+$/.test(siteId)) {
    console.error(
      'Error: site ID may only contain letters, numbers, "-", "_", ".", and ":".'
    )
    process.exit(1)
  }

  const found = await findAppFile(process.cwd())
  if (!found) {
    console.log("Could not find your app's root file. Add manually:\n")
    printManual(siteId)
    return
  }

  console.log(`Found: ${found.rel}`)

  let content = await readFile(found.path, 'utf-8')

  if (hasComponent(content)) {
    console.log(`\n<SiteVigil /> is already present in ${found.rel}. Nothing to do.`)
    return
  }

  content = patchImports(content)
  const patched = patchJsx(content, siteId)

  if (!patched) {
    console.log('Could not automatically patch JSX. Add manually:\n')
    printManual(siteId)
    return
  }

  await writeFile(found.path, patched, 'utf-8')

  console.log(`
Done! Added <SiteVigil /> to ${found.rel}.

To verify:
  1. Start your dev server
  2. Open DevTools -> Network, filter for "t.site-vigil.com"
  3. Reload - you should see a POST with status 200
  4. Check your dashboard at https://app.site-vigil.com - a visit for "${siteId}" should be recorded
`)
}

// ---------------------------------------------------------------------------
// remove
// ---------------------------------------------------------------------------

function stripTracking(content) {
  let result = content

  // import lines referencing the package (any specifier, either quote style)
  result = result.replace(
    new RegExp(`^[ \\t]*import\\s[^\\n]*["']${PACKAGE}(?:/[^"']*)?["'][^\\n]*\\r?\\n?`, 'gm'),
    ''
  )

  // <Tracking> is the pre-0.3.0 component name; keep stripping it so remove
  // also cleans up sites integrated with older versions.
  const NAMES = /SiteVigil|Tracking/

  // <SiteVigil ... /> on its own line(s), self-closing (possibly multi-line)
  result = result.replace(
    new RegExp(`^[ \\t]*<(?:${NAMES.source})\\b[\\s\\S]*?/>[ \\t]*\\r?\\n?`, 'gm'), '')

  // <SiteVigil>...</SiteVigil> with children, on its own line(s)
  result = result.replace(
    new RegExp(`^[ \\t]*<(${NAMES.source})\\b[\\s\\S]*?</\\1>[ \\t]*\\r?\\n?`, 'gm'), '')

  // any inline occurrences that were not at the start of a line
  result = result.replace(new RegExp(`<(?:${NAMES.source})\\b[\\s\\S]*?/>`, 'g'), '')
  result = result.replace(new RegExp(`<(${NAMES.source})\\b[\\s\\S]*?</\\1>`, 'g'), '')

  return result
}

async function remove() {
  console.log(`${PACKAGE} remove\n`)

  const cwd = process.cwd()
  const files = await collectSourceFiles(join(cwd, 'src'))

  if (!files.length) {
    console.log('No source files found under src/. Nothing to do.')
    return
  }

  const changed = []
  const needsReview = []

  for (const file of files) {
    const content = await readFile(file, 'utf-8')
    if (!content.includes(PACKAGE) && !hasComponent(content)) continue

    const stripped = stripTracking(content)
    if (stripped !== content) {
      await writeFile(file, stripped, 'utf-8')
      changed.push(relative(cwd, file))
    }

    if (/site-vigil|createTracker|<(?:SiteVigil|Tracking)\b/.test(stripped)) {
      needsReview.push(relative(cwd, file))
    }
  }

  if (changed.length) {
    console.log('Removed tracking code from:')
    for (const rel of changed) console.log(`  - ${rel}`)
  } else {
    console.log('No tracking code found in src/.')
  }

  if (needsReview.length) {
    console.log('\nWarning: these files still reference the package and need manual review:')
    for (const rel of needsReview) console.log(`  - ${rel}`)
  }

  console.log(`
Now remove the package itself:

  npm uninstall ${PACKAGE}
`)
}

// ---------------------------------------------------------------------------
// entry point
// ---------------------------------------------------------------------------

function printUsage() {
  console.log(`Usage: npx ${PACKAGE} <command>

Commands:
  init      Add the <SiteVigil /> snippet to your app (prompts for a site ID,
            or pass --site-id=my-site). If your app's root file can't be
            auto-detected, pass --entry=path/to/file or you'll be prompted
            for one.
  remove    Strip all tracking code from src/ (run BEFORE npm uninstall)
`)
}

const command = process.argv[2] && !process.argv[2].startsWith('--')
  ? process.argv[2]
  : 'init'

const run = { init, remove, uninstall: remove }[command]

if (!run) {
  console.error(`Unknown command: ${command}\n`)
  printUsage()
  process.exit(1)
}

run().catch(err => {
  console.error(err.message)
  process.exit(1)
})
