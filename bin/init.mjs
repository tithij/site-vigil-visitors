#!/usr/bin/env node
import { createInterface } from 'node:readline'
import { readFile, writeFile, access } from 'node:fs/promises'
import { join } from 'node:path'

const ENDPOINT = 'https://visit-tracker.tithij.workers.dev'

const CANDIDATES = [
  'src/App.tsx',
  'src/App.jsx',
  'src/main.tsx',
  'src/main.jsx',
]

async function findAppFile(cwd) {
  for (const candidate of CANDIDATES) {
    try {
      await access(join(cwd, candidate))
      return { path: join(cwd, candidate), rel: candidate }
    } catch {}
  }
  return null
}

async function promptSiteId() {
  const arg = process.argv.find(a => a.startsWith('--site-id='))
  if (arg) return arg.slice('--site-id='.length).trim()

  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise(resolve => {
    rl.question('Enter your site ID (e.g. my-website): ', answer => {
      rl.close()
      resolve(answer.trim())
    })
  })
}

function patchImports(content) {
  if (content.includes("from 'site-vigil-visitors/react'")) return content
  const matches = [...content.matchAll(/^import .+$/gm)]
  if (!matches.length) return content
  const last = matches.at(-1)
  const pos = last.index + last[0].length
  return (
    content.slice(0, pos) +
    "\nimport { Tracking } from 'site-vigil-visitors/react'" +
    content.slice(pos)
  )
}

function patchJsx(content, siteId) {
  if (content.includes('<Tracking ')) return content

  // Match the first non-self-closing JSX opening tag (capital-letter component) and
  // insert <Tracking /> as its first child, matching the sibling's indentation.
  const firstParentTag = /^([ \t]+<[A-Z][^\n]*[^/]>)([ \t]*\n)([ \t]+<)/m
  const m = content.match(firstParentTag)
  if (!m) return null

  const indent = m[3].match(/^([ \t]+)/)[1]
  const trackingLine = `${indent}<Tracking siteId="${siteId}" endpoint="${ENDPOINT}" />\n`
  return content.replace(firstParentTag, `$1$2${trackingLine}$3`)
}

function printManual(siteId) {
  console.log(`Add this import to your app entry file:

  import { Tracking } from 'site-vigil-visitors/react'

Then add the component inside your JSX tree:

  <Tracking
    siteId="${siteId}"
    endpoint="${ENDPOINT}"
  />
`)
}

async function main() {
  console.log('site-vigil-visitors init\n')

  const siteId = await promptSiteId()
  if (!siteId) {
    console.error('Error: site ID is required.')
    process.exit(1)
  }

  const found = await findAppFile(process.cwd())
  if (!found) {
    console.log('Could not find src/App.tsx or src/main.tsx. Add manually:\n')
    printManual(siteId)
    return
  }

  console.log(`Found: ${found.rel}`)

  let content = await readFile(found.path, 'utf-8')
  content = patchImports(content)
  const patched = patchJsx(content, siteId)

  if (!patched) {
    console.log('Could not automatically patch JSX. Add manually:\n')
    printManual(siteId)
    return
  }

  await writeFile(found.path, patched, 'utf-8')

  console.log(`
Done! Added <Tracking /> to ${found.rel}.

To verify:
  1. Start your dev server
  2. Open DevTools → Network, filter for "visit-tracker"
  3. Reload — you should see a POST with status 200

Note: make sure "${siteId}" is registered in your Supabase websites table (tracking_id column).
`)
}

main().catch(err => {
  console.error(err.message)
  process.exit(1)
})
