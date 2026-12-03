import { afterEach, describe, expect, it, vi } from 'vitest'
import { BacklogError, createBacklogPullRequest } from './backlog.js'

const item = { title: 'Better dashboard', description: 'Show plants\n# Not a heading', author: 'Test User' }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('createBacklogPullRequest', () => {
  it('creates a branch, Markdown file and PR against the default branch', async () => {
    vi.stubEnv('GITHUB_BACKLOG_TOKEN', 'test-token')
    vi.stubEnv('GITHUB_BACKLOG_REPOSITORY', 'owner/repo')
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-03T00:00:00Z'))
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ default_branch: 'release/main' }))
      .mockResolvedValueOnce(Response.json({ object: { sha: 'base-sha' } }))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ html_url: 'https://github.com/Owner/Repo/pull/7' }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await createBacklogPullRequest(item)).toBe('https://github.com/Owner/Repo/pull/7')
    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect(fetchMock.mock.calls[1][0]).toContain('/git/ref/heads/release/main')
    const branchRequest = JSON.parse(fetchMock.mock.calls[2][1].body)
    expect(branchRequest.ref).toMatch(/^refs\/heads\/backlog\/discord-/)
    expect(branchRequest.sha).toBe('base-sha')
    expect(fetchMock.mock.calls[3][0]).toMatch(/\/contents\/backlog\/2026-12-03-.*\.md$/)
    const fileRequest = JSON.parse(fetchMock.mock.calls[3][1].body)
    const markdown = Buffer.from(fileRequest.content, 'base64').toString('utf8')
    expect(markdown).toContain('# Better dashboard')
    expect(markdown).toContain('**Author:** Test User')
    expect(markdown).toContain('> Show plants\n> # Not a heading')
    expect(markdown).toContain('## Risk assessment')
    expect(markdown).toContain('## Acceptance criteria')
    expect(fileRequest.branch).toBe(branchRequest.ref.slice('refs/heads/'.length))
    const pullRequest = JSON.parse(fetchMock.mock.calls[4][1].body)
    expect(pullRequest).toMatchObject({ head: fileRequest.branch, base: 'release/main' })
  })

  it('rejects missing configuration without calling GitHub', async () => {
    vi.stubEnv('GITHUB_BACKLOG_TOKEN', '')
    vi.stubEnv('GITHUB_BACKLOG_REPOSITORY', '')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(createBacklogPullRequest(item)).rejects.toThrow('not configured')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports a recovery branch when PR creation fails', async () => {
    vi.stubEnv('GITHUB_BACKLOG_TOKEN', 'test-token')
    vi.stubEnv('GITHUB_BACKLOG_REPOSITORY', 'owner/repo')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ default_branch: 'main' }))
      .mockResolvedValueOnce(Response.json({ object: { sha: 'base-sha' } }))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)
    const error = await createBacklogPullRequest(item).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(BacklogError)
    if (!(error instanceof BacklogError)) throw new Error('Expected BacklogError')
    expect(error.branchUrl).toMatch(/^https:\/\/github\.com\/owner\/repo\/tree\/backlog\/discord-/)
  })
})
