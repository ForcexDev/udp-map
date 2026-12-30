#!/usr/bin/env node
/**
 * Incrementa automáticamente el patch en `package.json` (y `package-lock.json`
 * + encabezado superior de `docs/CHANGELOG.md`) cuando un commit modifica
 * código/assets sin haber cambiado manualmente la versión respecto a `HEAD`.
 *
 * Uso:
 *   node scripts/bump_patch_version.mjs          # sube patch siempre
 *   node scripts/bump_patch_version.mjs --hook   # modo pre-commit (solo si no cambió y hay cambios relevantes)
 */

import { execSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const PKG_PATH = path.join(ROOT, 'package.json')
const LOCK_PATH = path.join(ROOT, 'package-lock.json')
const CHANGELOG_PATH = path.join(ROOT, 'docs/CHANGELOG.md')

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/

function bumpPatch(version) {
  const match = SEMVER.exec(version)
  if (!match) throw new Error(`package.json: versión no SemVer ("${version}")`)
  const [, major, minor, patch, prerelease] = match
  const next = `${major}.${minor}.${Number(patch) + 1}`
  return prerelease ? `${next}-${prerelease}` : next
}

function git(cmd) {
  try {
    return execSync(`git ${cmd}`, { cwd: ROOT, stdio: ['pipe', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return null
  }
}

function todayIso() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const isHook = process.argv.includes('--hook')
const currentPkgRaw = readFileSync(PKG_PATH, 'utf8')
const currentPkg = JSON.parse(currentPkgRaw)
const currentVersion = currentPkg.version

if (isHook) {
  const staged = (git('diff --cached --name-only') ?? '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)

  if (staged.length === 0) process.exit(0)

  const touchesApp = staged.some(
    (file) =>
      file.startsWith('src/') ||
      file.startsWith('public/') ||
      file.startsWith('supabase/') ||
      file === 'index.html' ||
      file === 'vite.config.ts' ||
      file === 'package.json',
  )
  if (!touchesApp) process.exit(0)

  const headPkgRaw = git('show HEAD:package.json')
  if (headPkgRaw) {
    const headVersion = JSON.parse(headPkgRaw).version
    if (headVersion !== currentVersion) {
      // Ya se actualizó la versión manualmente en este commit.
      process.exit(0)
    }
  }
}

const nextVersion = bumpPatch(currentVersion)

// 1. Actualizar package.json preservando formato
const updatedPkgRaw = currentPkgRaw.replace(
  /("version"\s*:\s*)"[^"]+"/,
  `$1"${nextVersion}"`,
)
writeFileSync(PKG_PATH, updatedPkgRaw, 'utf8')

// 2. Actualizar package-lock.json si existe
if (existsSync(LOCK_PATH)) {
  const lock = JSON.parse(readFileSync(LOCK_PATH, 'utf8'))
  lock.version = nextVersion
  if (lock.packages?.['']) lock.packages[''].version = nextVersion
  writeFileSync(LOCK_PATH, `${JSON.stringify(lock, null, 2)}\n`, 'utf8')
}

// 3. Sincronizar el encabezado superior de docs/CHANGELOG.md si coincidía con la versión anterior
if (existsSync(CHANGELOG_PATH)) {
  const changelog = readFileSync(CHANGELOG_PATH, 'utf8')
  const escaped = currentVersion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const headerRe = new RegExp(`^##\\s+${escaped}(?:\\s+—\\s+[^\\r\\n]+)?`, 'm')
  if (headerRe.test(changelog)) {
    const updatedChangelog = changelog.replace(headerRe, `## ${nextVersion} — ${todayIso()}`)
    writeFileSync(CHANGELOG_PATH, updatedChangelog, 'utf8')
  }
}

if (isHook) {
  execSync('git add package.json package-lock.json docs/CHANGELOG.md', {
    cwd: ROOT,
    stdio: 'inherit',
  })
}

console.log(`[version] ${currentVersion} → ${nextVersion}`)
